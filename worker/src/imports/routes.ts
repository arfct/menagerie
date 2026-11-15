import { Hono } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { roleAtLeast } from "../access/roleFor";
import { record } from "../activity/log";
import { spend } from "../auth/ratelimit";
import { requireScope, type Viewer } from "../auth/viewer";
import { settleItem } from "../collections/routes";
import { addMembers, applyPreset, collectionRole, createCollection, getCollection, type CollectionRow } from "../collections/store";
import { LD_JSON } from "../entities/types";
import { mapsPageUrl } from "../resolvers/google";
import type { Candidate } from "../resolvers/types";
import { fetchMapsList, listPageUrl, placeHint, type ListPlace } from "./google-list";

// /api/imports: a Google Maps shared list from its link, into a collection
// (issue #107). Each place settles as add_items settles a place; the import
// adds them in the list's order with its notes, and the list as the source.

export const imports = new Hono<ApiEnv>();

/** Time spent settling places before the rest are left for a second call. A proposal. */
export const RESOLVE_BUDGET_MS = 25_000;
/** Places settled at once. */
const CONCURRENCY = 4;

type Settled = { entityId: string } | { candidates: unknown[] } | { notReached: true };

imports.post("/google-maps-list", validated("importGoogleMapsList"), requireScope("write:collections"), async (c) => {
  const { url, collection_id, title } = c.var.validated.body as { url: string; collection_id?: string; title?: string };
  const viewer = c.var.viewer!;
  // The target is checked before Google is asked, so a refusal costs nothing.
  let target: CollectionRow | null = null;
  if (collection_id) {
    target = await getCollection(c.env, collection_id);
    const role = target ? await collectionRole(c.env, viewer, target) : null;
    if (!target || !role) return c.json({ error: "not_found", message: "No such collection" }, 404);
    if (!roleAtLeast(role, "edit")) return c.json({ error: "forbidden", message: "Needs edit" }, 403);
    if (target.subtype === "saved") return c.json({ error: "invalid", message: "Import into a collection, not Saved" }, 400);
  }
  const got = await fetchMapsList(c.env, url, fetch);
  if ("error" in got) {
    if (got.error === "not_a_list") return c.json({ error: "invalid", message: "That link is not a Google Maps list. Share the list from Google Maps and paste the link it gives (maps.app.goo.gl/…)." }, 400);
    if (got.error === "not_found") return c.json({ error: "not_found", message: "Google has no public list at that link. Its owner can share it by link from Google Maps, or export it with Google Takeout and import the CSV." }, 404);
    return c.json({ error: "unreachable", message: "Google did not answer for that list; try again later, or import the list's Takeout CSV." }, 502);
  }
  const { list, truncated } = got;
  // One write per place against a token's budget, as add_items counts its items; the call itself already cost one.
  if (viewer.clientId !== "session" && viewer.tokenId && list.places.length > 1) {
    const b = await spend(c.env, viewer.tokenId, list.places.length - 1);
    if (!b.allowed) return c.json({ error: "rate_limited", message: `This token cannot write ${list.places.length} more things this ${b.window}.`, limit: b.window, retry_after_seconds: Math.ceil((b.retryAfterMs ?? 3_600_000) / 1000) }, 429);
  }
  if (!target) {
    const visibility = (await c.env.DB.prepare("SELECT default_visibility FROM person WHERE id = ?").bind(viewer.personId).first<{ default_visibility: "private" | "friends" }>())?.default_visibility ?? "private";
    const name = (title ?? list.title).trim() || "Google Maps list";
    target = await createCollection(c.env, viewer, "list", { title: name.slice(0, 200), ...(list.description ? { description: list.description.slice(0, 5000) } : {}), default_view: "map" });
    await record(c.env, { resourceKind: "entity", resourceId: target.id, viewer, verb: "created", attrs: { title: name, kind: "list" } });
    if (visibility !== "private") await applyPreset(c.env, viewer, target.id, visibility);
  }
  const settled = await settleAll(c.env, viewer, list.places, c.executionCtx);
  const source = { name: list.title.slice(0, 200) || "Google Maps list", url: listPageUrl(list.id) };
  const members = list.places.flatMap((p, i) => {
    const s = settled[i]!;
    return "entityId" in s ? [{ entityId: s.entityId, note: p.note ? p.note.slice(0, 5000) : null, source }] : [];
  });
  const { added, existing } = await addMembers(c.env, viewer, target.id, members);
  if (added.length) await record(c.env, { resourceKind: "entity", resourceId: target.id, viewer, verb: "added", attrs: { count: added.length, entity_ids: added.map((a) => a.to_id) } });
  const addedItem = new Map(added.map((a) => [a.to_id!, a.id]));
  const firstAt = new Map<string, number>();
  const results = list.places.map((p, index) => {
    const base = { index, name: p.name, ...(p.address ? { address: p.address } : {}) };
    const s = settled[index]!;
    if ("notReached" in s) return { ...base, status: "not_reached" as const };
    if ("candidates" in s) return { ...base, status: "unresolved" as const, candidates: s.candidates };
    const earlier = firstAt.get(s.entityId);
    const itemId = addedItem.get(s.entityId) ?? existing.get(s.entityId) ?? null;
    if (earlier !== undefined) return { ...base, status: "duplicate" as const, entity_id: s.entityId, item_id: itemId, same_as: earlier };
    firstAt.set(s.entityId, index);
    return { ...base, status: existing.has(s.entityId) ? ("already" as const) : ("added" as const), entity_id: s.entityId, item_id: itemId };
  });
  return c.json({
    collection_id: target.id,
    list: { title: list.title, description: list.description, count: list.count, read: list.places.length, truncated, url: listPageUrl(list.id) },
    results,
  });
});

/** Every place settled, a few at a time, until the time budget runs out; those not started by then are not reached. */
async function settleAll(env: ApiEnv["Bindings"], viewer: Viewer, places: ListPlace[], ctx: Pick<ExecutionContext, "waitUntil">): Promise<Settled[]> {
  const out: Settled[] = places.map(() => ({ notReached: true }));
  const deadline = Date.now() + RESOLVE_BUDGET_MS;
  let next = 0;
  const worker = async () => {
    while (next < places.length && Date.now() < deadline) {
      const i = next++;
      out[i] = await settlePlace(env, viewer, places[i]!, ctx);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, places.length) }, worker));
  return out;
}

/**
 * One place, as add_items settles it. When that leaves a choice, the
 * candidate whose Maps page is the list's own place for that customer id is
 * that place (plans/38's rule for a link's id), and is stored; the rest stay
 * a choice, as plans/32 asks for same-name branches.
 */
export async function settlePlace(env: ApiEnv["Bindings"], viewer: Viewer, place: ListPlace, ctx?: Pick<ExecutionContext, "waitUntil">): Promise<{ entityId: string } | { candidates: unknown[] }> {
  const s = await settleItem(env, viewer, { resolve: { type: LD_JSON, subtype: "Place", hint: placeHint(place) } }, ctx);
  if ("entityId" in s || !place.cid) return s;
  const page = mapsPageUrl(place.cid);
  const proven = (s.candidates as Candidate[]).find((k) => k.page?.url === page || k.aliases?.includes(page));
  if (proven?.entity_id) return settleItem(env, viewer, { entity_id: proven.entity_id }, ctx);
  if (proven?.entity_input) {
    const e = proven.entity_input;
    const r = await settleItem(env, viewer, { entity: { media_type: e.media_type, ...(e.subtype ? { subtype: e.subtype } : {}), body: e.body, ...(e.title ? { title: e.title } : {}), aliases: e.aliases ?? [], ...(e.image ? { image: e.image } : {}) } }, ctx);
    if ("entityId" in r) return r;
  }
  return s;
}
