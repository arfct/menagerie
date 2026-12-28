import { Hono } from "hono";
import { callerPicture, hashStored, previewOf, schedulePreview } from "./preview";
import { peopleOf, savePeople } from "./recast-people";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { requireScope } from "../auth/viewer";
import { aliasScopes, canSeeEntity, visibleWhere } from "./access";
import { EntityTooLarge, InvalidEntity, getAliases, getEntity, identityWarning, putEntity, readBytes, searchEntities, type EntityRow } from "./store";
import { anchorSource, anchorsBehind, pictureBehind, pictureFromLinks, anchorsOf, canonicalAnchor, holdsEntity, looseAnchor, mayAnchor, putAnchor, readAnchor, serializeAnchor, syncAnchors, upgradeAnchor, type AnchorRow } from "./anchors";
import { isPublicRecord } from "./access";
import { judgeLink, readLinks, targetOf } from "./joins";
import { itemForLink, linkRef } from "../wikidata/things";
import type { LinkReport } from "../resolvers/types";
import { loadSources } from "./link-sources";
import { fetchSnapshot } from "../pages/snapshot";
import { bodyProblems } from "../vocab";
import { contactInput } from "../vocab/convert";
import { resolveHint } from "../resolvers";
import { previewPaste } from "../resolvers/preview";
import { limitPreview } from "../auth/ratelimit";
import type { Hint } from "../resolvers/types";
import { carriesBody, isJsonMediaType, typeFor } from "./types";
import registry from "@menagerie/renderers/renderers.json";
import { lookup } from "@menagerie/renderers/registry";
import { savedFor, setPrivateNote, visibleThroughCollection, type Status } from "../collections/store";
import { peopleById } from "../collections/serialize";
import { serializePerson } from "../auth/people";
import { applyMarks } from "../marks/apply";
import { friendsSharingMarks, marksFor, marksOnThing, NO_MARKS, statusOf, type MarkChange } from "../marks/store";
import { resolve as resolveType } from "@menagerie/spec/catalog";
import { creditFrom } from "../collections/credit";
import { shareLinks } from "../collections/share-links";
import { pageOf, schedulePage } from "./page";
import { getCredits } from "../credits/credits";
import { overridesQuery, setOverride } from "./override";

const viaCollection = (env: ApiEnv["Bindings"], linkTokens: string[] = []) => (viewer: Parameters<typeof visibleThroughCollection>[1], id: string) => visibleThroughCollection(env, viewer, id, { linkTokens });

/**
 * The link keys a request carries (plans/62, 2.4): every lk_{collection id}
 * cookie the page set when a link was opened (plans/10), and ?token=. Each
 * opens only the things of the collection it belongs to.
 */
export function linkTokensOf(req: { header(name: string): string | undefined; query(name: string): string | undefined }): string[] {
  const out: string[] = [];
  for (const part of (req.header("cookie") ?? "").split(/;\s*/)) {
    const m = /^lk_[0-9A-Z]{26}=(.+)$/.exec(part);
    if (!m) continue;
    try {
      out.push(decodeURIComponent(m[1]!));
    } catch {
      /* a cookie that is not percent-encoded opens nothing */
    }
  }
  const q = req.query("token");
  if (q) out.push(q);
  // A handful is plenty; a request stuffed with keys gets no further.
  return [...new Set(out)].slice(0, 50);
}

/**
 * Whether a small stored body rides along in the entity record: JSON, which
 * the catalog's describe() reads, and any type whose page renderer draws a
 * `many` view, which needs every item's bytes at once (plans/13, plans/42).
 */
function inlinesBody(row: Pick<EntityRow, "media_type" | "subtype">): boolean {
  if (carriesBody(row.media_type)) return true;
  const entry = lookup(registry, row.media_type, row.subtype);
  return entry.trust === "page" && entry.modes.includes("many");
}

// /entities: store, read, search, resolve, bytes. Collections, pages, exports,
// statuses, and notes mount in later steps.

export const entities = new Hono<ApiEnv>();

/** The aliases and the link preview they help work out (plans/38). */
async function withAliases(env: ApiEnv["Bindings"], row: EntityRow, given?: string[]) {
  const aliases = given ?? (await getAliases(env, row.id));
  return { aliases, page: pageOf(row, aliases) };
}

export async function serializeEntity(env: ApiEnv["Bindings"], row: EntityRow, aliases?: string[]) {
  return {
    id: row.id,
    media_type: row.media_type,
    subtype: row.subtype,
    content_hash: row.content_hash,
    size: row.size,
    title: row.title,
    ...previewOf(env, row),
    ...(await withAliases(env, row, aliases)),
    body: row.body !== null && inlinesBody(row) ? row.body : null,
    created_at: row.created_at,
  };
}

function decodeBase64(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

interface EntityInput {
  media_type: string;
  subtype?: string;
  body?: string;
  bytes_base64?: string;
  title?: string;
  aliases?: string[];
  image?: string;
  anchors?: string[];
}

/**
 * Adds links to a thing just stored (plans/69, decision 7), each judged as
 * hint.urls judges it against the thing: a link naming the thing's Wikidata
 * item, or one whose title names it on a join Wikidata can't make, is kept
 * in its source's canonical form; one no source recognizes is kept as given
 * when the person may add such a link (decision 6); anything else, and a
 * canonical link that already anchors another thing, is left off.
 */
async function anchorNew(env: ApiEnv["Bindings"], personId: string, row: EntityRow, urls: string[]): Promise<LinkReport[]> {
  const aliases = await getAliases(env, row.id);
  const kept = (await anchorsOf(env, row.id)).map((a) => a.url);
  const target = targetOf(row, aliases, kept);
  const out: LinkReport[] = [];
  for (const read of await readLinks(env, fetch, urls)) {
    const v = await judgeLink(env, fetch, read, target);
    let state = v.state;
    if (state === "unrecognized" && !(await mayAnchor(env, personId, row, false))) state = "conflict";
    if (v.src && v.src.canonical !== false && (state === "joined" || state === "unrecognized")) {
      const elsewhere = await env.DB.prepare("SELECT 1 AS x FROM entity_anchor WHERE url = ? AND entity_id <> ? AND canonical = 1 LIMIT 1").bind(v.src.url, row.id).first();
      if (elsewhere) state = "conflict";
    }
    if (v.src && (state === "joined" || state === "unrecognized")) await putAnchor(env, row.id, v.src, { addedBy: personId, titleChecked: v.title_checked });
    out.push({ url: v.url, state, item: v.item, site: v.site, title: v.title });
  }
  return out;
}

/**
 * The body as text, for checking it against its type's schema (plans/43):
 * what was sent as `body`, or `bytes_base64` decoded when the type is JSON.
 * Bytes of any other type are not read as text.
 */
export function bodyText(input: EntityInput, bytes: Uint8Array): string | undefined {
  if (input.body !== undefined) return input.body;
  return isJsonMediaType(input.media_type) ? new TextDecoder().decode(bytes) : undefined;
}

export function bytesFromInput(input: EntityInput): Uint8Array | null {
  if ((input.body === undefined) === (input.bytes_base64 === undefined)) return null;
  return input.body !== undefined ? new TextEncoder().encode(input.body) : decodeBase64(input.bytes_base64!);
}

entities.post("/", validated("createEntity"), requireScope("write:collections"), async (c) => {
  // A former media type is stored as the vocabulary's body (plans/43, 5).
  const input = contactInput(c.var.validated.body as EntityInput);
  const bytes = bytesFromInput(input);
  if (!bytes) return c.json({ error: "invalid", message: "Exactly one of body or bytes_base64" }, 400);
  if (isJsonMediaType(input.media_type)) {
    try {
      JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return c.json({ error: "invalid", message: "Body is not JSON" }, 400);
    }
  }
  try {
    const result = await putEntity(c.env, {
      mediaType: input.media_type,
      subtype: input.subtype ?? null,
      bytes,
      title: input.title ?? null,
      aliases: input.aliases ?? [],
      ownerId: c.var.viewer!.personId,
    });
    // Storing bytes someone else stored first: the same row, and it goes into
    // this person's Saved so it stays visible to them (plans/04, Saved). A
    // public record someone makes lands in their Saved too, unless a
    // collection of theirs holds it already (plans/69, decision 10).
    const viewerId = c.var.viewer!.personId;
    const standalone = isPublicRecord(result.entity) && !(await holdsEntity(c.env, viewerId, result.entity.id));
    if ((!result.created && result.entity.owner_id !== viewerId) || standalone) {
      const saved = await savedFor(c.env, c.var.viewer!);
      const { addMembers } = await import("../collections/store");
      await addMembers(c.env, c.var.viewer!, saved.id, [{ entityId: result.entity.id }]);
    }
    schedulePreview(c.env, c.executionCtx, result.entity, callerPicture(result, input.image));
    await savePeople(c.env, c.executionCtx, result.entity, c.var.viewer!.personId);
    schedulePage(c.env, c.executionCtx, result.entity, result.created ? (input.aliases ?? []) : undefined);
    // Links sent with it are added now, and their previews read behind the answer (plans/69).
    const links = input.anchors?.length ? await anchorNew(c.env, viewerId, result.entity, input.anchors) : null;
    if (links?.some((l) => l.state === "joined" || l.state === "unrecognized")) {
      const row = result.entity;
      c.executionCtx.waitUntil(
        (async () => {
          const fresh = (await getEntity(c.env, row.id)) ?? row;
          await syncAnchors(c.env, fresh, await getAliases(c.env, row.id));
        })().catch((err) => console.warn("anchors", row.id, (err as Error).message)),
      );
    }
    const body = await serializeEntity(c.env, result.entity);
    c.header("X-Alias-Conflicts", result.aliasConflicts.join(" "));
    // A shared record someone else defined keeps its own aliases; the ones sent are named here (#228).
    if (result.aliasesNotAdded.length) c.header("X-Aliases-Not-Added", result.aliasesNotAdded.join(" "));
    const warning = identityWarning(input.media_type, input.subtype ?? null, input.aliases ?? []);
    // Reported, not refused (plans/43): the thing is stored, and the answer says where it misses its type's schema.
    const problems = bodyProblems(input.media_type, input.subtype ?? null, bodyText(input, bytes));
    return c.json({ ...body, ...(warning ? { warnings: [warning] } : {}), ...(problems.length ? { problems } : {}), ...(links ? { links } : {}) }, result.created ? 201 : 200);
  } catch (err) {
    if (err instanceof EntityTooLarge) return c.json({ error: "too_large", message: err.message }, 413);
    if (err instanceof InvalidEntity) return c.json({ error: "invalid", message: err.message }, 400);
    throw err;
  }
});

entities.get("/search", validated("searchEntities"), async (c) => {
  const { q, type, cursor } = c.var.validated.query as { q: string; type?: string; cursor?: string };
  const limit = 50;
  const rows = await searchEntities(c.env, q, {
    mediaType: type,
    visible: visibleWhere(c.var.viewer),
    aliasScopes: aliasScopes(c.var.viewer),
    limit,
    after: cursor,
  });
  const items = await Promise.all(rows.map((r) => serializeEntity(c.env, r)));
  const next = rows.length === limit ? rows[rows.length - 1]!.id : null;
  return c.json({ items, next });
});

interface ResolveInput {
  type: string;
  subtype?: string;
  hint: Hint;
}

entities.post("/resolve", validated("resolveEntity"), async (c) => {
  const { type, subtype, hint } = c.var.validated.body as ResolveInput;
  const candidates = await resolveHint(c.env, c.var.viewer, { type, subtype: subtype ?? null, hint }, { memberCheck: viaCollection(c.env) });
  return c.json({ candidates });
});

/** The signed-out paste (#126): public, limited per address, reads no store, spends no paid lookup, writes nothing. */
entities.post("/preview", validated("previewEntity"), async (c) => {
  if (!c.var.viewer) {
    const limited = await limitPreview(c);
    if (limited) return limited;
  }
  const { text } = c.var.validated.body as { text: string };
  return c.json({ candidates: await previewPaste(c.env, text) });
});

entities.get("/:id", validated("getEntity"), async (c) => {
  const row = await getEntity(c.env, c.var.validated.params.id!);
  if (!row || !(await canSeeEntity(c.var.viewer, row, viaCollection(c.env, linkTokensOf(c.req))))) return c.json({ error: "not_found" }, 404);
  // The aliases, the anchors (plans/50), and the viewer's own title for a shared record (#228) in one trip; only this read carries the anchors, so the lists keep their budget.
  const viewerId = c.var.viewer?.personId ?? null;
  const [aliases, anchors, override] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT uri FROM entity_alias WHERE entity_id = ? ORDER BY created_at").bind(row.id),
    c.env.DB.prepare("SELECT * FROM entity_anchor WHERE entity_id = ? ORDER BY position, created_at").bind(row.id),
    ...overridesQuery(c.env, viewerId ?? "", [row.id]),
  ]);
  const title = (override?.results as { title: string }[] | undefined)?.[0]?.title;
  // The sources as this Worker last read them; within the read budget, the Links tab's own read (below) refreshes them.
  return c.json({
    ...(await serializeEntity(c.env, title ? { ...row, title } : row, (aliases!.results as { uri: string }[]).map((r) => r.uri))),
    anchors: (anchors!.results as AnchorRow[]).map((a) => serializeAnchor(a, viewerId)),
  });
});

/** GET /entities/{id}/people: the shared records a Recast's ids name, for its renderer (plans/60). */
entities.get("/:id/people", validated("getEntityPeople"), async (c) => {
  const row = await getEntity(c.env, c.var.validated.params.id!);
  if (!row || !(await canSeeEntity(c.var.viewer, row, viaCollection(c.env, linkTokensOf(c.req))))) return c.json({ error: "not_found" }, 404);
  return c.json({ people: await peopleOf(c.env, row) });
});

/** GET /entities/{id}/share-links: the addresses the viewer can send the thing at (plans/69). */
entities.get("/:id/share-links", validated("getShareLinks"), async (c) => {
  const row = await getEntity(c.env, c.var.validated.params.id!);
  const tokens = linkTokensOf(c.req);
  if (!row || !(await canSeeEntity(c.var.viewer, row, viaCollection(c.env, tokens)))) return c.json({ error: "not_found" }, 404);
  return c.json(await shareLinks(c.env, c.var.viewer, row, tokens));
});

/**
 * GET /entities/{id}/anchors: the thing's links and what each one's preview
 * says (plans/55), for the item dialog's Links tab, which the list's copy of
 * a thing doesn't carry. Links the thing's data names but that aren't kept or
 * read yet are read here, inside a short budget so the tab fills on its first
 * open; whatever is left goes on behind the answer, and `syncing` says so.
 */
entities.get("/:id/anchors", validated("listAnchors"), async (c) => {
  const row = await getEntity(c.env, c.var.validated.params.id!);
  if (!row || !(await canSeeEntity(c.var.viewer, row, viaCollection(c.env)))) return c.json({ error: "not_found" }, 404);
  const aliases = await getAliases(c.env, row.id);
  await loadSources(c.env);
  let kept = await anchorsOf(c.env, row.id);
  let syncing = false;
  if (anchorsBehind(row, aliases, kept) || pictureBehind(row, kept)) {
    const run = syncAnchors(c.env, row, aliases).catch((err) => console.warn("anchors", row.id, (err as Error).message));
    const done = await Promise.race([run.then(() => true), new Promise<false>((r) => setTimeout(() => r(false), ANCHOR_BUDGET_MS))]);
    if (!done) {
      syncing = true;
      c.executionCtx.waitUntil(run);
    }
    kept = await anchorsOf(c.env, row.id);
  }
  const viewerId = c.var.viewer?.personId ?? null;
  return c.json({ anchors: kept.map((a) => serializeAnchor(a, viewerId)), syncing });
});

/** How long the Links tab's first read waits on links being read for the first time. */
const ANCHOR_BUDGET_MS = 3000;

/**
 * POST /entities/{id}/anchors: anchors the thing to a link (plans/50), by
 * someone who holds it in a collection of theirs, or, for a public record,
 * by anyone signed in for a recognized link and by its owner, a holder, or
 * someone who marked it for any other (plans/69, decision 6). A link that
 * names a Wikidata item other than the thing's is refused. A link from a known source
 * that may anchor this type is kept in its canonical form; any other web link
 * is kept as given, marked not canonical, and upgraded when a source comes
 * to recognize it (plans/56). Its preview is read before the answer so the
 * card shows at once. A canonical link that anchors another thing is refused.
 */
entities.post("/:id/anchors", validated("addAnchor"), requireScope("write:collections"), async (c) => {
  const viewer = c.var.viewer!;
  const row = await getEntity(c.env, c.var.validated.params.id!);
  if (!row || !(await canSeeEntity(viewer, row, viaCollection(c.env)))) return c.json({ error: "not_found" }, 404);
  const { url } = c.var.validated.body as { url: string };
  await loadSources(c.env);
  const src = (await canonicalAnchor(url, row.subtype)) ?? looseAnchor(url);
  if (!src) return c.json({ error: "invalid", message: "Anchor a web link" }, 400);
  if (!(await mayAnchor(c.env, viewer.personId, row, src.canonical !== false))) {
    return c.json({ error: "forbidden", message: isPublicRecord(row) ? "Mark it or add it to a collection of yours to add a link no source recognizes" : "Add the thing to a collection of yours first" }, 403);
  }
  if (src.canonical !== false) {
    // A link naming another Wikidata item is another thing (plans/69, decision 2).
    const own = (await getAliases(c.env, row.id)).find((a) => a.startsWith("wikidata:"));
    const item = own ? await itemForLink(c.env, fetch, await linkRef(url, fetch)).catch(() => null) : null;
    if (own && item && `wikidata:${item}` !== own) return c.json({ error: "conflict", message: "That link is to another thing on Wikidata", item: `wikidata:${item}` }, 409);
    const elsewhere = await c.env.DB.prepare("SELECT entity_id FROM entity_anchor WHERE url = ? AND entity_id <> ? AND canonical = 1 LIMIT 1").bind(src.url, row.id).first<{ entity_id: string }>();
    if (elsewhere) return c.json({ error: "conflict", message: "That link already anchors another thing", entity_id: elsewhere.entity_id }, 409);
  }
  // An anchor is not identity (plans/50 over plans/56; #228): the link is kept and listed, and the identifier it names does not join the thing's aliases.
  await putAnchor(c.env, row.id, src, { addedBy: viewer.personId });
  let keptUrl = src.url;
  if (src.canonical === false) {
    // A share or short link often lands on a known source: where its page says it lives upgrades it now.
    const snap = await fetchSnapshot(c.env, src.url).catch(() => null);
    const upgraded = await upgradeAnchor(c.env, row, { url: src.url, canonical: 0 }, snap);
    if (upgraded) keptUrl = upgraded;
  }
  const kept = anchorSource(keptUrl, row.subtype) ?? src;
  await readAnchor(c.env, row.id, { ...kept, url: keptUrl }).catch(() => false);
  const all = await anchorsOf(c.env, row.id);
  const out = all.find((a) => a.url === keptUrl);
  if (!out) return c.json({ error: "conflict", message: "That link already anchors another thing" }, 409);
  // A blank thing takes the new link's picture behind the answer (plans/64).
  if (pictureBehind(row, all)) c.executionCtx.waitUntil(pictureFromLinks(c.env, row, all).catch((err) => console.warn("link picture", row.id, (err as Error).message)));
  return c.json(serializeAnchor(out, viewer.personId), 201);
});

/** DELETE /entities/{id}/anchors?url=: takes off a link the viewer added (plans/50); a thing's own anchors stay. */
entities.delete("/:id/anchors", validated("removeAnchor"), requireScope("write:collections"), async (c) => {
  const viewer = c.var.viewer!;
  const { url } = c.var.validated.query as { url: string };
  const res = await c.env.DB.prepare("DELETE FROM entity_anchor WHERE entity_id = ? AND url = ? AND added_by = ?").bind(c.var.validated.params.id!, url, viewer.personId).run();
  if (!res.meta.changes) return c.json({ error: "not_found", message: "No link you added has that address" }, 404);
  return c.body(null, 204);
});

// Who did what on a creative work (plans/58, decision 4): Wikidata's people by role, the article's cast with its characters first.
entities.get("/:id/credits", validated("getCredits"), requireScope("read"), async (c) => {
  const row = await getEntity(c.env, c.var.validated.params.id!);
  if (!row || !(await canSeeEntity(c.var.viewer, row, viaCollection(c.env)))) return c.json({ error: "not_found" }, 404);
  // The Person rows this read finds or makes are the system's, not the reader's, and capped per read (#228).
  return c.json(await getCredits(c.env, row));
});

entities.get("/:id/preview", validated("getEntityPreview"), async (c) => {
  const row = await getEntity(c.env, c.var.validated.params.id!);
  if (!row || !(await canSeeEntity(c.var.viewer, row, viaCollection(c.env, linkTokensOf(c.req))))) return c.json({ error: "not_found" }, 404);
  const headers = { "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=86400", "Cross-Origin-Resource-Policy": "same-origin" };
  if (row.preview_key) {
    const obj = await c.env.BYTES.get(row.preview_key);
    if (obj) return new Response(obj.body, { headers: { ...headers, "Content-Type": obj.httpMetadata?.contentType ?? "image/jpeg", ETag: obj.httpEtag } });
  }
  if (row.media_type.startsWith("image/")) {
    const bytes = await readBytes(c.env, row);
    if (bytes) return new Response(bytes as BodyInit, { headers: { ...headers, "Content-Type": row.media_type, ETag: `"${row.content_hash}"` } });
  }
  return c.json({ error: "not_found" }, 404);
});

const MAX_DRAWN_COVER_BYTES = 1024 * 1024;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

// A drawn cover (plans/12, plans/13): for types the browser draws in
// preview mode, the owner's browser renders a picture and stores it here,
// so crawlers and share cards have one. Replacing it is allowed, so a better
// renderer can redraw old covers.
entities.put("/:id/preview", validated("setEntityPreview"), requireScope("write:collections"), async (c) => {
  const row = await getEntity(c.env, c.var.validated.params.id!);
  if (!row || !(await canSeeEntity(c.var.viewer, row, viaCollection(c.env)))) return c.json({ error: "not_found" }, 404);
  if (row.owner_id !== c.var.viewer!.personId) return c.json({ error: "forbidden", message: "Only the owner draws the cover" }, 403);
  if (!lookup(registry, row.media_type, row.subtype).modes.includes("preview")) return c.json({ error: "invalid", message: "This type's preview comes from its bytes" }, 400);
  const { png_base64 } = c.var.validated.body as { png_base64: string };
  let png: Uint8Array;
  try {
    png = decodeBase64(png_base64);
  } catch {
    return c.json({ error: "invalid", message: "png_base64 is not base64" }, 400);
  }
  if (png.byteLength > MAX_DRAWN_COVER_BYTES) return c.json({ error: "too_large", message: `The cover is ${png.byteLength} bytes; the limit is ${MAX_DRAWN_COVER_BYTES}` }, 413);
  if (!PNG_SIGNATURE.every((b, i) => png[i] === b)) return c.json({ error: "invalid", message: "The cover must be a PNG" }, 400);
  const key = `preview/${row.id}/card`;
  await c.env.BYTES.put(key, png as BufferSource, { httpMetadata: { contentType: "image/png", cacheControl: "public, max-age=86400" } });
  await c.env.DB.prepare("UPDATE entity SET preview_key = ?, preview_origin = 'drawn' WHERE id = ?").bind(key, row.id).run();
  c.executionCtx.waitUntil(hashStored(c.env, row.id, png).catch((err) => console.warn("cover hash", row.id, (err as Error).message)));
  return c.body(null, 204);
});

entities.get("/:id/bytes", validated("getEntityBytes"), async (c) => {
  const row = await getEntity(c.env, c.var.validated.params.id!);
  if (!row || !(await canSeeEntity(c.var.viewer, row, viaCollection(c.env, linkTokensOf(c.req))))) return c.json({ error: "not_found" }, 404);
  const bytes = await readBytes(c.env, row);
  if (!bytes) return c.json({ error: "not_found" }, 404);
  const type = typeFor(row.media_type, row.subtype);
  return new Response(bytes as BodyInit, {
    headers: {
      "Content-Type": type.mediaType.startsWith("text/") ? `${type.mediaType}; charset=utf-8` : type.mediaType,
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `attachment; filename="${row.id}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=0, must-revalidate",
      ETag: `"${row.content_hash}"`,
    },
  });
});

entities.get("/:id/marks", validated("getMarks"), requireScope("read"), async (c) => {
  const row = await getEntity(c.env, c.var.validated.params.id!);
  const viewer = c.var.viewer!;
  if (!row || !(await canSeeEntity(viewer, row, viaCollection(c.env)))) return c.json({ error: "not_found" }, 404);
  // The thing is already visible to the viewer, so friends' marks on it reveal nothing new (plans/25, Privacy 1).
  const [mine, sharing] = await Promise.all([marksFor(c.env, viewer, [row.id]), friendsSharingMarks(c.env, viewer.personId)]);
  const theirs = await marksOnThing(c.env, viewer.personId, row.id, sharing);
  const people = await peopleById(c.env, [...theirs.keys()]);
  const friends = [...theirs].flatMap(([id, kinds]) => (people.get(id) ? [{ person: serializePerson(people.get(id)!), kinds }] : []));
  return c.json({ ...(mine.get(row.id) ?? NO_MARKS), friends });
});

entities.put("/:id/marks", validated("setMarks"), requireScope("write:collections"), async (c) => {
  const row = await getEntity(c.env, c.var.validated.params.id!);
  const viewer = c.var.viewer!;
  if (!row || !(await canSeeEntity(viewer, row, viaCollection(c.env)))) return c.json({ error: "not_found" }, 404);
  const { from_item_id: from, ...change } = c.var.validated.body as MarkChange & { from_item_id?: string };
  // A like is a heart, given on an item in a collection (plans/62 decision 6); privacy still covers it.
  if (change.like === true || (change as { item_id?: unknown }).item_id !== undefined) return c.json({ error: "invalid", message: "A like is a heart: give it on an item with heart (PUT /hearts)" }, 400);
  const credit = from ? await creditFrom(c.env, viewer, from, row.id) : null;
  const { marks } = await applyMarks(c.env, viewer, row.id, change, credit);
  return c.json({ ...marks, words: resolveType({ media_type: row.media_type, subtype: row.subtype }).marks });
});

// Kept for one release (plans/25): a status is the mark it stands for.
const STATUS_MARK = { been: "done", want: "want", own: "own", recommend: "like" } as const;

entities.get("/:id/status", validated("getStatus"), requireScope("read"), async (c) => {
  const row = await getEntity(c.env, c.var.validated.params.id!);
  const viewer = c.var.viewer!;
  if (!row || !(await canSeeEntity(viewer, row, viaCollection(c.env)))) return c.json({ error: "not_found" }, 404);
  return c.json({ status: statusOf((await marksFor(c.env, viewer, [row.id])).get(row.id)) });
});

entities.put("/:id/status", validated("setStatus"), requireScope("write:collections"), async (c) => {
  const row = await getEntity(c.env, c.var.validated.params.id!);
  const viewer = c.var.viewer!;
  if (!row || !(await canSeeEntity(viewer, row, viaCollection(c.env)))) return c.json({ error: "not_found" }, 404);
  const { status } = c.var.validated.body as { status: Status | null };
  await applyMarks(c.env, viewer, row.id, status ? { [STATUS_MARK[status]]: true } : { want: false, done: false, own: false, like: false });
  const saved = await savedFor(c.env, viewer);
  const { memberOf } = await import("../collections/store");
  const { serializeItems } = await import("../collections/serialize");
  const member = await memberOf(c.env, saved.id, row.id);
  if (!member) return c.json({ id: null, entity: await serializeEntity(c.env, row), position: 0, status: null, added_by: null, created_at: null });
  return c.json((await serializeItems(c.env, viewer, [member]))[0]);
});

/**
 * PUT /entities/{id}/override: the viewer's own title for a shared record
 * (#228), shown to them in place of the record's and to no one else; null
 * takes it back. A thing of the viewer's own is edited instead.
 */
entities.put("/:id/override", validated("setEntityOverride"), requireScope("write:collections"), async (c) => {
  const viewer = c.var.viewer!;
  const row = await getEntity(c.env, c.var.validated.params.id!);
  if (!row || !(await canSeeEntity(viewer, row, viaCollection(c.env)))) return c.json({ error: "not_found" }, 404);
  if (row.scope !== "") return c.json({ error: "invalid", message: "Only a shared record takes an override; edit a thing of your own instead" }, 400);
  const { title } = c.var.validated.body as { title: string | null };
  await setOverride(c.env, viewer.personId, row.id, title?.trim() || null);
  const shown = title?.trim() ? { ...row, title: title.trim() } : row;
  return c.json(await serializeEntity(c.env, shown));
});

entities.put("/:id/note", validated("annotate"), requireScope("write:collections"), async (c) => {
  const row = await getEntity(c.env, c.var.validated.params.id!);
  const viewer = c.var.viewer!;
  if (!row || !(await canSeeEntity(viewer, row, viaCollection(c.env)))) return c.json({ error: "not_found" }, 404);
  const { body } = c.var.validated.body as { body: string | null };
  await setPrivateNote(c.env, viewer, row.id, body);
  return c.body(null, 204);
});

entities.get("/:id/export", validated("exportEntity"), async (c) => {
  const row = await getEntity(c.env, c.var.validated.params.id!);
  if (!row || !(await canSeeEntity(c.var.viewer, row, viaCollection(c.env)))) return c.json({ error: "not_found" }, 404);
  const { format } = c.var.validated.query as { format: "link" | "json" | "native" | "text" };
  const bytes = await readBytes(c.env, row);
  if (!bytes) return c.json({ error: "not_found" }, 404);
  if (format === "link") {
    const { encodeLink } = await import("@menagerie/renderers/link");
    const fragment = await encodeLink({ title: row.title ?? row.id, mediaType: row.media_type, subtype: row.subtype, bytes });
    return c.json({ url: `${c.env.RENDER_ORIGIN}/#${fragment}` });
  }
  if (format === "json") {
    return c.json({ ...(await serializeEntity(c.env, row)), body: new TextDecoder().decode(bytes) });
  }
  if (format === "text") {
    // The type's own plain-text export, where its renderer has one (plans/59).
    const { textExport } = await import("@menagerie/renderers/text-export");
    const text = textExport(registry, row.media_type, row.subtype, new TextDecoder().decode(bytes));
    if (text === null) return c.json({ error: "invalid", message: "This type has no text export" }, 400);
    return new Response(text, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Disposition": `attachment; filename="${(row.title ?? row.id).replace(/[^\w.-]+/g, "_")}.txt"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  const type = typeFor(row.media_type, row.subtype);
  return new Response(bytes as BodyInit, {
    headers: {
      "Content-Type": type.mediaType.startsWith("text/") ? `${type.mediaType}; charset=utf-8` : type.mediaType,
      "Content-Disposition": `attachment; filename="${(row.title ?? row.id).replace(/[^\w.-]+/g, "_")}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
});
