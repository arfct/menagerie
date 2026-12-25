import { resolve as resolveType } from "@menagerie/spec/catalog";
import { Hono, type Context } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { roleAtLeast, type Role } from "../access/roleFor";
import { activityFor, record } from "../activity/log";
import { getPerson, getPersonByHandle, serializePerson } from "../auth/people";
import { requireScope, type Viewer } from "../auth/viewer";
import { nowIso, ulid } from "../db/ids";
import { canSeeEntity } from "../entities/access";
import { resolveHint } from "../resolvers";
import type { Hint } from "../resolvers/types";
import { bodyText, bytesFromInput } from "../entities/routes";
import { callerPicture, previewOf, schedulePreview } from "../entities/preview";
import { savePeople } from "../entities/recast-people";
import { getEntity, identityWarning, InvalidEntity, putEntity, readBytes } from "../entities/store";
import { carryStatements } from "../entities/carry";
import { LIST_MEDIA_TYPE } from "../entities/types";
import { creditFrom } from "./credit";
import { clientName, entitiesById, peopleById, serializeItems, serializeSummary, summarize, type ItemRank } from "./serialize";
import { heartCounts, noReactions } from "../hearts/store";
import { threadsFor } from "../comments/routes";
import { allScores, everyone } from "../ranking";
import { collectItems, exportCsv, exportGeoJson, exportJson, exportKml, exportMarkdown, FORMATS, latestSeq, type Format } from "../exports/formats";
import { cardSvg, coverSvg, rasterize } from "../exports/og";
import {
  addMembers, applyPreset, collectionBySlug, collectionRole, createCollection, followedCollections, getCollection,
  appendToSection, memberById, memberCount, memberOf, members, moveMember, moveSectionMembers, parseBody, removeMembers, replaceEntity, sectionMemberIds, savedFor, sectionColumn, sectionsOf, setFollow, setSlug, updateCollectionBody, updateMember, updateMembers, orderMembers,
  normalizeSource, normalizeTags, metadataProblem, mergePatch, metadataOf, type Metadata, placeable, placeableMembers, visibleThroughCollection, decodeCursor, encodeCursor, type ItemSource, type CollectionBody, type CollectionKind, type CollectionRow, type ItemSort, type MemberCursor, type RelationRow, type MemberRow, type RankSort, isRankSort, rankCursor, } from "./store";
import { schedulePage } from "../entities/page";
import { trashCollection, trashItems } from "../trash/store";
import { bodyProblems } from "../vocab";
import { contactInput } from "../vocab/convert";
import { fetchAndHash, previewSource } from "../entities/preview";
import { pictureOfItem, usableLink } from "./picture";

// /api/collections and the collection parts of /api/me. Every write records
// activity; every read passes collectionRole (roleFor).

export const collections = new Hono<ApiEnv>();

const PAGE = 100;

/**
 * A page of a collection in a rank order (plans/54). Rank isn't a column, so
 * the order is computed over every member: things the ranking placed first,
 * by its order (a person's) or by score (everyone's, then by how many ranked
 * it, then the owner's order), then the rest in hand order. The cursor is the
 * offset into that order.
 */
async function rankPage(c: Ctx, row: CollectionRow, role: Role, asked: RankSort, offset: number, tag: string | null) {
  const viewer = c.var.viewer;
  const ranker = (c.var.validated.query as { ranker?: string } | undefined)?.ranker ?? c.req.query("ranker");
  const [all, rows, granted] = await Promise.all([
    allScores(c.env, row.id),
    members(c.env, row, { limit: 5000, tag, sort: "position" }),
    c.env.DB.prepare("SELECT 1 AS x FROM access_grant WHERE resource_kind = 'entity' AND resource_id = ? LIMIT 1").bind(row.id).first(),
  ]);
  // Everyone's rank (plans/62 decision 7b) is for a shared collection, and for those who can rank in it; anyone else gets the owner's.
  const sort: RankSort = asked === "rank_everyone" && !(granted && viewer && roleAtLeast(role, "comment")) ? "rank_owner" : asked;
  let who: string | "everyone";
  if (ranker) who = ((await getPerson(c.env, ranker)) ?? (await getPersonByHandle(c.env, ranker.replace(/^@/, "").toLowerCase())))?.id ?? "";
  else if (sort === "rank_everyone") who = "everyone";
  else if (sort === "rank_mine") who = viewer?.personId ?? "";
  else who = row.owner_id;
  const together = everyone(all);
  const owner = all.get(row.owner_id);
  const mine = viewer ? all.get(viewer.personId) : undefined;
  const hand = new Map(rows.map((r, i) => [r.id, i]));
  const one = who === "everyone" ? null : all.get(who);
  const placed = rows.filter((r) => (one ? one.has(r.to_id!) : who === "everyone" && together.has(r.to_id!)));
  const rest = rows.filter((r) => !placed.includes(r));
  if (one) placed.sort((a, b) => one.get(a.to_id!)!.index - one.get(b.to_id!)!.index);
  else {
    const at = (r: MemberRow) => together.get(r.to_id!)!;
    placed.sort((a, b) => at(b).score - at(a).score || at(b).count - at(a).count || (owner?.get(a.to_id!)?.index ?? 1e9) - (owner?.get(b.to_id!)?.index ?? 1e9) || hand.get(a.id)! - hand.get(b.id)!);
  }
  const ordered = [...placed, ...rest];
  const page = ordered.slice(offset, offset + PAGE);
  const round = (n: number | undefined) => (n === undefined ? null : Math.round(n * 10) / 10);
  const scores = new Map<string, ItemRank>(
    page.map((r) => {
      const id = r.to_id!;
      const shared = together.get(id);
      return [id, { score: round(one ? one.get(id)?.score : who === "everyone" ? shared?.score : undefined), my_score: round(mine?.get(id)?.score), ranked_by: one ? (one.has(id) ? 1 : 0) : (shared?.count ?? 0) }];
    }),
  );
  const people = await peopleById(c.env, [...all.keys()]);
  return {
    rows: page,
    scores,
    sort,
    // The cursor names the order asked for, so the next page asks the same way.
    next: offset + PAGE < ordered.length ? rankCursor(asked, offset + PAGE) : null,
    rankers: [...all.keys()].map((id) => people.get(id)).filter(Boolean).map((p) => serializePerson(p!)),
  };
}

type Ctx = Context<ApiEnv>;

async function load(c: Ctx, needed: Role): Promise<{ row: CollectionRow; role: Role } | Response> {
  const row = await getCollection(c.env, c.var.validated.params.id!);
  if (!row) return c.json({ error: "not_found" }, 404);
  const token = (c.var.validated.query as { token?: string }).token ?? c.req.query("token") ?? null;
  const role = await collectionRole(c.env, c.var.viewer, row, token);
  if (!role) return c.json({ error: "not_found" }, 404);
  if (!roleAtLeast(role, needed)) return c.json({ error: "forbidden", message: `Needs ${needed}` }, 403);
  return { row, role };
}

/** The order a read asks for, else the collection's saved one, else hand order. */
export function itemSortFor(c: Ctx, row: CollectionRow): ItemSort {
  return (c.var.validated.query as { sort?: ItemSort } | undefined)?.sort ?? parseBody(row).default_sort ?? "position";
}

/** Whether a cursor resumes the order asked for: a keyed cursor names its order, and a position cursor is hand order's. */
export function cursorFits(after: MemberCursor | undefined, sort: ItemSort): boolean {
  return !after || ("sort" in after ? after.sort === sort : sort === "position");
}

/**
 * What a collection is missing, over all its things, not one page: those
 * with no picture, no web address, and no note, counted and the first 100
 * named. One read answers "is it done?" (plans/06).
 */
async function coverageOf(c: Ctx, collectionId: string) {
  const missing = {
    picture: "e.preview_src IS NULL AND e.preview_key IS NULL AND e.media_type NOT LIKE 'image/%'",
    link: `e.media_type <> 'text/uri-list' AND NOT EXISTS (SELECT 1 FROM entity_alias a WHERE a.entity_id = e.id AND a.uri LIKE 'http%') AND (e.body IS NULL OR NOT json_valid(e.body) OR json_type(e.body, '$.url') IS NULL)`,
    note: "coalesce(json_extract(r.attrs, '$.note'), '') = ''",
  };
  const from = "FROM relation r JOIN entity e ON e.id = r.to_id WHERE r.kind = 'member' AND r.from_id = ?";
  const res = await c.env.DB.batch(
    Object.values(missing).flatMap((cond) => [
      c.env.DB.prepare(`SELECT count(*) AS n ${from} AND ${cond}`).bind(collectionId),
      c.env.DB.prepare(`SELECT r.id ${from} AND ${cond} ORDER BY r.position IS NULL, r.position, r.id LIMIT 100`).bind(collectionId),
    ]),
  );
  const out: Record<string, { count: number; item_ids: string[] }> = {};
  Object.keys(missing).forEach((k, i) => {
    const count = ((res[i * 2]?.results ?? [])[0] as { n?: number } | undefined)?.n ?? 0;
    out[`without_${k}`] = { count, item_ids: ((res[i * 2 + 1]?.results ?? []) as { id: string }[]).map((r) => r.id) };
  });
  return out;
}

async function fullCollection(c: Ctx, row: CollectionRow, role: Role, after?: MemberCursor) {
  const tag = (c.var.validated.query as { tag?: string } | undefined)?.tag ?? null;
  const sort = itemSortFor(c, row);
  if (isRankSort(sort)) {
    const offset = after && "sort" in after && after.sort === sort ? Number(after.value) || 0 : 0;
    const [summary, ranked, coverage, reactions] = await Promise.all([serializeSummary(c.env, row, role), rankPage(c, row, role, sort, offset, tag), after ? undefined : coverageOf(c, row.id), collectionReactions(c, row)]);
    const items = await serializeItems(c.env, c.var.viewer, ranked.rows, ranked.scores);
    return { ...summary, items, next: ranked.next, sort: ranked.sort, rankers: ranked.rankers, reactions, ...(coverage ? { coverage } : {}) };
  }
  // The summary's batch runs alongside the items' two rounds, and the coverage with them on a first page.
  const [summary, rows, coverage, reactions] = await Promise.all([
    serializeSummary(c.env, row, role),
    members(c.env, row, { after, limit: PAGE, tag, sort }),
    after ? undefined : coverageOf(c, row.id),
    collectionReactions(c, row),
  ]);
  const items = await serializeItems(c.env, c.var.viewer, rows);
  const next = rows.length === PAGE ? encodeCursor(rows[rows.length - 1]!, sort) : null;
  return { ...summary, items, next, sort, reactions, ...(coverage ? { coverage } : {}) };
}

/** Hearts on the collection itself (plans/61), alongside the summary's batch. */
async function collectionReactions(c: Ctx, row: CollectionRow) {
  return (await heartCounts(c.env, c.var.viewer, [row.id])).get(row.id) ?? noReactions();
}

/**
 * What an item carries to another collection when moved or duplicated: its
 * entity, note, tags, source, and its own picture or chosen link (plans/65). Who added it and through what agent are the
 * mover's, since they added it there (plans/37).
 */
const carried = (m: { to_id: string | null; attrs: string | null }) => {
  const a = JSON.parse(m.attrs ?? "{}") as { note?: string; tags?: string[]; source?: ItemSource; image?: string; link?: string; metadata?: Metadata };
  return { entityId: m.to_id!, note: a.note ?? null, tags: a.tags ?? null, source: a.source ?? null, image: a.image ?? null, link: a.link ?? null, metadata: a.metadata ?? null };
};

type SentSource = { name?: string | null; url?: string | null; person?: string | null } | null;

/**
 * The source a request sent: undefined when it sent none, its person's
 * handle turned into the person, or a 400 naming what is wrong: a link that
 * is not http or https, or a handle that names no one.
 */
async function sentSource(env: ApiEnv["Bindings"], body: object, at = "source"): Promise<{ source?: ItemSource | null } | Response> {
  if (!("source" in body)) return {};
  const sent = (body as { source?: SentSource }).source;
  let personId: string | null = null;
  if (sent?.person?.trim()) {
    const person = await getPersonByHandle(env, sent.person.trim().replace(/^@/, "").toLowerCase());
    if (!person) return Response.json({ error: "invalid", message: `${at}.person names no one on Menagerie` }, { status: 400 });
    personId = person.id;
  }
  const source = normalizeSource(sent ? { name: sent.name, url: sent.url, person_id: personId } : null);
  if (source === "invalid") return Response.json({ error: "invalid", message: `${at}.url must be an http or https link` }, { status: 400 });
  return { source };
}

const parseCursor = decodeCursor;

type CollectionSort = "added" | "updated" | "name";

/**
 * How a list of collections is ordered, and where a page of it resumes:
 * newest first, most recently changed first, or by name. The cursor is
 * the last row's id for `added`, as it always was, and the last row's
 * sort value and id, encoded, for the other two.
 */
const SORTS: Record<CollectionSort, { order: (e: string) => string; after: (e: string) => string; cursor: (r: CollectionRow) => string; parse: (c: string) => unknown[] | null; compare: (a: CollectionRow, b: CollectionRow) => number }> = {
  added: {
    order: (e) => `${e}id DESC`,
    after: (e) => `${e}id < ?`,
    cursor: (r) => r.id,
    parse: (c) => [c],
    compare: (a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0),
  },
  updated: {
    order: (e) => `${e}updated_at DESC, ${e}id DESC`,
    after: (e) => `(${e}updated_at < ? OR (${e}updated_at = ? AND ${e}id < ?))`,
    cursor: (r) => keyCursor(r.updated_at, r.id),
    parse: (c) => keyOf(c, (v, id) => [v, v, id]),
    compare: (a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : SORTS.added.compare(a, b)),
  },
  name: {
    order: (e) => `${e}title COLLATE NOCASE, ${e}id`,
    after: (e) => `(${e}title COLLATE NOCASE > ? OR (${e}title COLLATE NOCASE = ? AND ${e}id > ?))`,
    cursor: (r) => keyCursor(r.title ?? "", r.id),
    parse: (c) => keyOf(c, (v, id) => [v, v, id]),
    compare: (a, b) => (a.title ?? "").localeCompare(b.title ?? "", undefined, { sensitivity: "base" }) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  },
};

function keyCursor(value: string, id: string): string {
  const bytes = new TextEncoder().encode(JSON.stringify([value, id]));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function keyOf(cursor: string, binds: (value: string, id: string) => unknown[]): unknown[] | null {
  try {
    const bin = atob(cursor.replace(/-/g, "+").replace(/_/g, "/"));
    const [value, id] = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)))) as [unknown, unknown];
    return typeof value === "string" && typeof id === "string" ? binds(value, id) : null;
  } catch {
    return null;
  }
}

collections.get("/", validated("listCollections"), async (c) => {
  const { owner, kind, followed, shared, cursor, sort: sortKey } = c.var.validated.query as { owner?: string; kind?: CollectionKind; followed?: boolean; shared?: boolean; cursor?: string; sort?: CollectionSort };
  const sort = SORTS[sortKey ?? "added"];
  const viewer = c.var.viewer;
  let rows: CollectionRow[] = [];
  if (shared) {
    // Lists others own that the viewer holds a named grant on, directly or through a group (plans/09, Library).
    if (!viewer) return c.json({ error: "unauthenticated" }, 401);
    const res = await c.env.DB.prepare(
      `SELECT DISTINCT e.* FROM access_grant g JOIN entity e ON e.id = g.resource_id
       WHERE g.resource_kind = 'entity' AND e.media_type = ? AND e.deleted_at IS NULL AND e.owner_id <> ?
         AND ((g.principal_kind = 'person' AND g.principal_id = ?)
           OR (g.principal_kind = 'group' AND g.principal_id IN (SELECT group_id FROM group_member WHERE person_id = ?)))
       ORDER BY ${sortKey ? sort.order("e.") : "e.updated_at DESC"} LIMIT ?`,
    )
      .bind(LIST_MEDIA_TYPE, viewer.personId, viewer.personId, viewer.personId, PAGE + 1)
      .all<CollectionRow>();
    rows = res.results;
  } else if (followed) {
    if (!viewer) return c.json({ error: "unauthenticated" }, 401);
    const ids = (await followedCollections(c.env, viewer)).slice(0, PAGE);
    if (ids.length) {
      const res = await c.env.DB.prepare(`SELECT * FROM entity WHERE deleted_at IS NULL AND media_type = ? AND id IN (${ids.map(() => "?").join(", ")})`).bind(LIST_MEDIA_TYPE, ...ids).all<CollectionRow>();
      const byId = new Map(res.results.map((r) => [r.id, r]));
      rows = ids.map((id) => byId.get(id)).filter((r): r is CollectionRow => Boolean(r));
      // Followed lists keep the order they were followed in unless a sort is asked for.
      if (sortKey) rows.sort(sort.compare);
    }
  } else {
    let ownerId: string;
    if (owner) {
      const p = await getPersonByHandle(c.env, owner);
      if (!p) return c.json({ error: "not_found" }, 404);
      ownerId = p.id;
    } else {
      if (!viewer) return c.json({ error: "unauthenticated" }, 401);
      ownerId = viewer.personId;
    }
    const conds = ["media_type = ?", "owner_id = ?", "deleted_at IS NULL", "subtype <> 'saved'"];
    const binds: unknown[] = [LIST_MEDIA_TYPE, ownerId];
    if (kind) {
      conds.push("subtype = ?");
      binds.push(kind);
    }
    if (cursor) {
      const after = sort.parse(cursor);
      if (!after) return c.json({ error: "invalid", message: "That cursor doesn't belong to this sort" }, 400);
      conds.push(sort.after(""));
      binds.push(...after);
    }
    const res = await c.env.DB.prepare(`SELECT * FROM entity WHERE ${conds.join(" AND ")} ORDER BY ${sort.order("")} LIMIT ?`).bind(...binds, PAGE + 1).all<CollectionRow>();
    rows = res.results;
  }
  // Roles in parallel (the owner's are free), then every summary in one batch.
  const page = rows.slice(0, PAGE);
  const roles = await Promise.all(page.map((row) => collectionRole(c.env, viewer, row)));
  const visible = page.map((row, i) => ({ row, role: roles[i] })).filter((x): x is { row: CollectionRow; role: Role } => Boolean(x.role));
  const items = await summarize(c.env, visible.map((x) => x.row), visible.map((x) => x.role));
  return c.json({ items, next: rows.length > PAGE ? sort.cursor(rows[PAGE - 1]!) : null });
});

interface CreateInput extends CollectionBody {
  kind?: CollectionKind;
  visibility?: "private" | "link" | "friends" | "public";
}

collections.post("/", validated("createCollection"), requireScope("write:collections"), async (c) => {
  const input = c.var.validated.body as CreateInput;
  const viewer = c.var.viewer!;
  // A ranked collection is a list that opens sorted by rank (plans/54).
  const kind = input.kind === "ranked" ? "list" : (input.kind ?? "list");
  if (kind === "saved") return c.json({ error: "invalid", message: "Saved is implicit; use /me/saved" }, 400);
  const { kind: _k, visibility: asked, ...body } = input;
  if (input.kind === "ranked" && !body.default_sort) body.default_sort = "rank_owner";
  // Unsaid, a new collection is seen by whom its maker chose in Settings (plans/48): only them, or their Friends.
  const visibility = asked ?? (await c.env.DB.prepare("SELECT default_visibility FROM person WHERE id = ?").bind(viewer.personId).first<{ default_visibility: "private" | "friends" }>())?.default_visibility ?? "private";
  const row = await createCollection(c.env, viewer, kind, body);
  await record(c.env, { resourceKind: "entity", resourceId: row.id, viewer, verb: "created", attrs: { title: body.title, kind } });
  if (visibility && visibility !== "private") {
    await applyPreset(c.env, viewer, row.id, visibility);
    if (visibility === "public") await record(c.env, { resourceKind: "entity", resourceId: row.id, viewer, verb: "granted", attrs: { principal_kind: "public", role: "view" } });
  }
  return c.json(await fullCollection(c, row, "admin"), 201);
});

collections.get("/:id", validated("getCollection"), async (c) => {
  const r = await load(c, "view");
  if (r instanceof Response) return r;
  const after = parseCursor((c.var.validated.query as { cursor?: string }).cursor);
  if (!cursorFits(after, itemSortFor(c, r.row))) return c.json({ error: "invalid", message: "That cursor doesn't belong to this sort" }, 400);
  return c.json(await fullCollection(c, r.row, r.role, after));
});

collections.patch("/:id", validated("updateCollection"), requireScope("write:collections"), async (c) => {
  const r = await load(c, "admin");
  if (r instanceof Response) return r;
  const { slug, remove_section, kind, ...patch } = c.var.validated.body as Partial<CollectionBody> & { remove_section?: { id: string; things: "move" | "remove"; to?: string | null }; kind?: "ranked" };
  const before = parseBody(r.row);
  let row = r.row;
  // Older clients' "make ranked" (plans/54): the same as opening sorted by the owner's rank.
  if (kind === "ranked" && !patch.default_sort) patch.default_sort = "rank_owner";

  if (remove_section) {
    // Removing a section that holds things needs to be told where they go (plans/30).
    const list = sectionsOf(before);
    const gone = list.find((sec) => sec.id === remove_section.id);
    if (!gone || list.indexOf(gone) === 0) return c.json({ error: "invalid", message: "Not a section that can be removed" }, 400);
    const from = sectionColumn(before, gone.id);
    const to = sectionColumn(before, remove_section.to ?? null);
    if (remove_section.things === "move") await moveSectionMembers(c.env, row.id, from, to);
    else await trashItems(c.env, c.var.viewer!, row, await sectionMemberIds(c.env, row.id, from));
    patch.sections = (patch.sections ?? list).filter((sec) => sec.id !== gone.id);
  }
  if (patch.sections) {
    // Dropping a section by leaving it out is fine only when it is empty; otherwise remove_section says where its things go.
    const keep = new Set(patch.sections.map((sec) => sec.id));
    for (const sec of sectionsOf(before).slice(1)) {
      if (keep.has(sec.id) || sec.id === remove_section?.id) continue;
      if (await memberCount(c.env, row.id, sectionColumn(before, sec.id))) return c.json({ error: "invalid", message: `Section ${sec.id} still holds things; use remove_section` }, 400);
    }
  }
  // The cover is one of the collection's own things (plans/51).
  if (patch.cover_entity_id && !(await memberOf(c.env, row.id, patch.cover_entity_id))) return c.json({ error: "invalid", message: "The cover must be a thing in this collection" }, 400);
  if (slug) {
    try {
      row = await setSlug(c.env, row, slug);
    } catch (err) {
      if ((err as Error).message === "slug_taken") return c.json({ error: "conflict", message: "Another of your lists has that address" }, 409);
      throw err;
    }
  }
  row = Object.keys(patch).length ? await updateCollectionBody(c.env, row, patch) : row;
  const onlyCover = Object.keys(patch).length === 1 && "cover_entity_id" in patch && !slug;
  if (onlyCover) await record(c.env, { resourceKind: "entity", resourceId: row.id, viewer: c.var.viewer!, verb: "changed_cover", attrs: { cover_entity_id: patch.cover_entity_id ?? null } });
  else await record(c.env, { resourceKind: "entity", resourceId: row.id, viewer: c.var.viewer!, verb: "renamed", attrs: { from: before.title, to: parseBody(row).title, fields: Object.keys(patch) } });
  return c.json(await fullCollection(c, row, r.role));
});

collections.delete("/:id", validated("deleteCollection"), requireScope("write:collections"), async (c) => {
  const r = await load(c, "admin");
  if (r instanceof Response) return r;
  if (r.row.subtype === "saved") return c.json({ error: "invalid", message: "Saved cannot be deleted" }, 400);
  await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer: c.var.viewer!, verb: "deleted", attrs: { title: parseBody(r.row).title } });
  await trashCollection(c.env, c.var.viewer!, r.row);
  return c.body(null, 204);
});

interface ItemInput {
  entity_id?: string;
  resolve?: { type: string; subtype?: string; hint: Hint };
  entity?: { media_type: string; subtype?: string; body?: string; bytes_base64?: string; title?: string; aliases?: string[]; image?: string };
  note?: string;
  tags?: string[];
  metadata?: Metadata;
  status?: "been" | "want" | "recommend" | "own";
}

/** Confidence at or above which add_items stores a resolver's candidate without asking. */
export const AUTO_ADD_CONFIDENCE = 0.9;

/** Turns one ItemInput into an entity id, or a list of candidates when it cannot be settled. */
export async function settleItem(env: ApiEnv["Bindings"], viewer: Viewer, input: ItemInput, ctx?: Pick<ExecutionContext, "waitUntil">, targetOwnerId: string = viewer.personId): Promise<{ entityId: string } | { candidates: unknown[] }> {
  const present = [input.entity_id, input.resolve, input.entity].filter((x) => x !== undefined).length;
  if (present !== 1) return { candidates: [] };
  if (input.entity_id) {
    const row = await getEntity(env, input.entity_id);
    if (!row || !(await canSeeEntity(viewer, row, (v, id) => visibleThroughCollection(env, v, id)))) return { candidates: [] };
    // Someone else's own thing goes in as the viewer's copy, and a profile not at all (plans/62, 1.4).
    const placed = (await placeable(env, viewer, targetOwnerId, [row.id])).get(row.id) ?? null;
    if (!placed) return { candidates: [] };
    // Adding a thing again brings it up to its canonical page, when one was read since (plans/38).
    if (placed === row.id) schedulePage(env, ctx, row);
    return { entityId: placed };
  }
  if (input.entity) {
    // A former media type is stored as the vocabulary's body (plans/43, 5).
    const entity = contactInput(input.entity);
    const bytes = bytesFromInput(entity);
    if (!bytes) return { candidates: [] };
    try {
      const result = await putEntity(env, { mediaType: entity.media_type, subtype: entity.subtype ?? null, bytes, title: entity.title ?? null, aliases: entity.aliases ?? [], ownerId: viewer.personId });
      schedulePreview(env, ctx, result.entity, callerPicture(result, entity.image));
      await savePeople(env, ctx, result.entity, viewer.personId);
      schedulePage(env, ctx, result.entity, result.created ? (entity.aliases ?? []) : undefined);
      return { entityId: result.entity.id };
    } catch (err) {
      // Bytes that don't fit their type come back unresolved, like a hint nothing matched.
      if (err instanceof InvalidEntity) return { candidates: [] };
      throw err;
    }
  }
  const { type, subtype, hint } = input.resolve!;
  const candidates = await resolveHint(env, viewer, { type, subtype: subtype ?? null, hint }, { memberCheck: (v, id) => visibleThroughCollection(env, v, id), limit: 5 });
  const best = candidates[0];
  if (!best) return { candidates: [] };
  const runnerUp = candidates[1];
  const clear = best.confidence >= AUTO_ADD_CONFIDENCE && (!runnerUp || runnerUp.confidence < best.confidence - 0.1 || runnerUp.entity_id === best.entity_id);
  if (!clear) return { candidates };
  if (best.entity_id) return { entityId: best.entity_id };
  if (best.entity_input) {
    const bytes = new TextEncoder().encode(best.entity_input.body);
    try {
      const result = await putEntity(env, { mediaType: best.entity_input.media_type, subtype: best.entity_input.subtype ?? null, bytes, title: best.entity_input.title ?? null, aliases: best.entity_input.aliases ?? [], ownerId: viewer.personId, serverAliases: true });
      // The resolver chose this picture itself, so it ranks as the place's site's, below its canonical page (plans/38).
      schedulePreview(env, ctx, result.entity, best.entity_input.image, "site");
      await savePeople(env, ctx, result.entity, viewer.personId);
      schedulePage(env, ctx, result.entity, result.created ? (best.entity_input.aliases ?? []) : undefined);
      return { entityId: result.entity.id };
    } catch (err) {
      // A candidate the store refuses (a resolver's alias outside its type's identifiers) comes back as a choice, not a failure.
      if (err instanceof InvalidEntity) return { candidates };
      throw err;
    }
  }
  return { candidates };
}

collections.post("/:id/items", validated("addItems"), requireScope("write:collections"), async (c) => {
  const r = await load(c, "edit");
  if (r instanceof Response) return r;
  const { items, after, section } = c.var.validated.body as { items: ItemInput[]; after?: string | null; section?: string | null };
  if (section && !sectionsOf(parseBody(r.row)).some((sec) => sec.id === section)) return c.json({ error: "invalid", message: "No such section" }, 400);
  const viewer = c.var.viewer!;
  const settled: { entityId: string; note?: string | null; tags?: string[] | null; metadata?: Metadata | null; source?: ItemSource | null; image?: string | null; status?: ItemInput["status"] }[] = [];
  // Each item's metadata within its size (plans/72), checked before anything is stored.
  for (const [index, item] of items.entries()) {
    const problem = metadataProblem(item.metadata);
    if (problem) return c.json({ error: "invalid", message: `items[${index}].${problem}` }, 400);
  }
  // Each item's own picture (plans/38), checked like any picture source before anything is stored.
  const images: (string | null)[] = [];
  for (const [index, item] of items.entries()) {
    const raw = (item as { image?: string | null }).image;
    const image = raw ? previewSource(raw) : null;
    if (raw && !image) return c.json({ error: "invalid", message: `items[${index}].image must be an http or https image link on a public host` }, 400);
    images.push(image?.src ?? null);
  }
  // Every source is checked before anything is stored, so a bad one costs nothing.
  const sources: { source?: ItemSource | null }[] = [];
  for (const [index, item] of items.entries()) {
    const s = await sentSource(c.env, item, `items[${index}].source`);
    if (s instanceof Response) return s;
    sources.push(s);
  }
  const unresolved: { index: number; candidates: unknown[] }[] = [];
  // Each input's thing, by its place in the list, so every input can be accounted for.
  const entityAt = new Map<number, string>();
  for (const [index, item] of items.entries()) {
    const s = await settleItem(c.env, viewer, item, c.executionCtx, r.row.owner_id);
    if ("entityId" in s) {
      // A thing saved from someone's item credits them, unless the input names its own source (plans/37).
      const from = (item as { from_item_id?: string }).from_item_id;
      const source = "source" in sources[index]! ? (sources[index]!.source ?? null) : from ? await creditFrom(c.env, viewer, from, s.entityId) : null;
      settled.push({ entityId: s.entityId, note: item.note ?? null, tags: item.tags ?? null, metadata: item.metadata ?? null, source, image: images[index] ?? null, status: item.status });
      entityAt.set(index, s.entityId);
    } else unresolved.push({ index, candidates: s.candidates });
  }
  if (after && !(await memberById(c.env, r.row.id, after))) return c.json({ error: "invalid", message: "after is not an item of this collection" }, 400);
  const { added, skipped, existing } = await addMembers(c.env, viewer, r.row.id, settled, after === undefined ? undefined : after, { section: sectionColumn(parseBody(r.row), section) });
  if (r.row.subtype === "saved") {
    // A status given with the add is the mark it stands for (plans/25).
    const { applyMarks } = await import("../marks/apply");
    const MARK = { been: "done", want: "want", own: "own", recommend: "like" } as const;
    for (const s of settled) if (s.status) await applyMarks(c.env, viewer, s.entityId, { [MARK[s.status]]: true });
  }
  if (added.length) {
    await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "added", attrs: { count: added.length, entity_ids: added.map((a) => a.to_id) } });
  }
  // What happened to each input (plans/06): added, already here, the same thing as an earlier input, or unresolved.
  const addedItem = new Map(added.map((a) => [a.to_id!, a.id]));
  const firstAt = new Map<string, number>();
  // Where an input's own body misses its type's schema (plans/43), and what would make it better, as create_entity says: added anyway, reported per input.
  const problemsAt = (index: number) => {
    const e = items[index]!.entity;
    if (!e) return {};
    const written = contactInput(e);
    const bytes = bytesFromInput(written);
    const problems = bytes ? bodyProblems(written.media_type, written.subtype ?? null, bodyText(written, bytes)) : [];
    const warning = identityWarning(written.media_type, written.subtype ?? null, written.aliases ?? []);
    return { ...(problems.length ? { problems } : {}), ...(warning ? { warnings: [warning] } : {}) };
  };
  const results = items.map((_, index) => {
    const entityId = entityAt.get(index);
    if (!entityId) return { index, status: "unresolved" as const };
    const earlier = firstAt.get(entityId);
    if (earlier !== undefined) return { index, status: "duplicate" as const, entity_id: entityId, item_id: addedItem.get(entityId) ?? existing.get(entityId) ?? null, same_as: earlier, ...problemsAt(index) };
    firstAt.set(entityId, index);
    if (existing.has(entityId)) return { index, status: "already" as const, entity_id: entityId, item_id: existing.get(entityId)!, ...problemsAt(index) };
    return { index, status: "added" as const, entity_id: entityId, item_id: addedItem.get(entityId) ?? null, ...problemsAt(index) };
  });
  return c.json({ added: await serializeItems(c.env, viewer, added), skipped, unresolved, results });
});

/**
 * The link an admin chose for an item's picture (plans/65): one of the
 * thing's links, recognized or not, with a picture not known to be dead.
 * A picture never hashed is fetched and hashed now, once, so the item paints
 * its blur (plans/64). Null clears the choice.
 */
export async function chooseLink(env: ApiEnv["Bindings"], ctx: Pick<ExecutionContext, "waitUntil">, entityId: string, url: string | null, fetcher: typeof fetch = fetch): Promise<string | null | Response> {
  if (url === null) return null;
  const a = await env.DB.prepare("SELECT url, image_src, image_hash FROM entity_anchor WHERE entity_id = ? AND url = ?").bind(entityId, url).first<{ url: string; image_src: string | null; image_hash: string | null }>();
  if (!a) return Response.json({ error: "invalid", message: "link must be one of the thing's links, as list_anchors gives it" }, { status: 400 });
  if (!usableLink(a)) return Response.json({ error: "invalid", message: a.image_src ? "That link's picture doesn't load" : "That link has no picture" }, { status: 400 });
  if (a.image_hash == null && env.PREVIEW_FETCH !== "0") {
    const hashing = fetchAndHash(a.image_src!, fetcher).then(async (hashed) => {
      const hash = hashed ? (hashed.hash ?? "~") : "";
      await env.DB.prepare("UPDATE entity_anchor SET image_hash = ? WHERE entity_id = ? AND url = ? AND image_src IS ? AND image_hash IS NULL").bind(hash, entityId, a.url, a.image_src).run();
    });
    // The answer waits a moment for the blur; a slow picture finishes after it.
    ctx.waitUntil(hashing.catch(() => undefined));
    await Promise.race([hashing.catch(() => undefined), new Promise((r) => setTimeout(r, 1500))]);
  }
  return a.url;
}

collections.patch("/:id/items/:item_id", validated("updateItem"), requireScope("write:collections"), async (c) => {
  const r = await load(c, "edit");
  if (r instanceof Response) return r;
  const item = await memberById(c.env, r.row.id, c.var.validated.params.item_id!);
  if (!item) return c.json({ error: "not_found" }, 404);
  const body = c.var.validated.body as { note?: string | null; tags?: string[]; metadata?: Metadata | null; merge_metadata?: Metadata; section?: string | null; source?: ItemSource | null; image?: string | null; cover?: boolean; link?: string | null };
  // Metadata whole or as a merge patch (plans/72), checked at its size after the merge.
  if ("metadata" in body && "merge_metadata" in body) return c.json({ error: "invalid", message: "Send metadata to replace it, or merge_metadata to change it, not both" }, 400);
  const metadata = "merge_metadata" in body ? (mergePatch(metadataOf(item), body.merge_metadata) as Metadata) : "metadata" in body ? (body.metadata ?? null) : undefined;
  const metadataIssue = metadataProblem(metadata);
  if (metadataIssue) return c.json({ error: "invalid", message: metadataIssue }, 400);
  // The cover is the collection's picture, so choosing it takes what changing the title takes (plans/51).
  if ("cover" in body && !roleAtLeast(r.role, "admin")) return c.json({ error: "forbidden", message: "Needs admin to choose the cover" }, 403);
  // So is the link whose picture stands for an item here (plans/65).
  if ("link" in body && !roleAtLeast(r.role, "admin")) return c.json({ error: "forbidden", message: "Needs admin to choose the item's picture" }, 403);
  if ("link" in body && "image" in body) return c.json({ error: "invalid", message: "Send image or link, not both" }, 400);
  const link = "link" in body ? await chooseLink(c.env, c.executionCtx, item.to_id!, body.link ?? null) : undefined;
  if (link instanceof Response) return link;
  const source = await sentSource(c.env, body);
  if (source instanceof Response) return source;
  // The item's own picture, in place of the thing's shared one (plans/38); null puts the shared one back.
  const image = "image" in body ? (body.image ? previewSource(body.image) : null) : undefined;
  if (body.image && !image) return c.json({ error: "invalid", message: "image must be an http or https image link on a public host" }, 400);
  // Only the fields sent change: tagging an item keeps its note, and the other way around.
  let updated = await updateMember(c.env, item, { note: "note" in body ? (body.note ?? null) : undefined, tags: "tags" in body ? body.tags : undefined, metadata, ...source, ...(image !== undefined ? { image: image?.src ?? null } : {}), ...(link !== undefined ? { link } : {}) });
  const viewer = c.var.viewer!;
  if ("section" in body) {
    // To the end of that section (plans/30).
    if (body.section && !sectionsOf(parseBody(r.row)).some((sec) => sec.id === body.section)) return c.json({ error: "invalid", message: "No such section" }, 400);
    const col = sectionColumn(parseBody(r.row), body.section);
    if (col !== item.section) {
      updated = (await appendToSection(c.env, r.row.id, [item.id], col))[0] ?? updated;
      await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "reordered", targetKind: "entity", targetId: item.to_id!, attrs: { section: body.section ?? null } });
    }
  }
  if ("cover" in body) {
    const current = parseBody(r.row).cover_entity_id ?? null;
    const next = body.cover ? item.to_id! : current === item.to_id ? null : current;
    if (next !== current) {
      await updateCollectionBody(c.env, r.row, { cover_entity_id: next });
      // Its own verb, so the activity log doesn't call a new picture a rename (plans/51).
      await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "changed_cover", targetKind: next ? "entity" : undefined, targetId: next ?? undefined, attrs: { cover_entity_id: next } });
    }
  }
  if ("note" in body) await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "noted", targetKind: "entity", targetId: item.to_id! });
  if ("tags" in body) await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "tagged", targetKind: "entity", targetId: item.to_id!, attrs: { tags: normalizeTags(body.tags) } });
  if (metadata !== undefined) await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "described", targetKind: "entity", targetId: item.to_id!, attrs: { names: Object.keys(metadata ?? {}) } });
  // The rest of an item's own fields, so exports, webhooks, and GET /me/changes see them change.
  const fields = (["source", "image", "link"] as const).filter((k) => k in body);
  if (fields.length) await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "changed", targetKind: "entity", targetId: item.to_id!, attrs: { fields } });
  return c.json((await serializeItems(c.env, c.var.viewer, [updated]))[0]);
});

collections.put("/:id/items/:item_id/entity", validated("replaceItemEntity"), requireScope("write:collections"), async (c) => {
  const r = await load(c, "edit");
  if (r instanceof Response) return r;
  const item = await memberById(c.env, r.row.id, c.var.validated.params.item_id!);
  if (!item) return c.json({ error: "not_found" }, 404);
  const { entity: sent } = c.var.validated.body as { entity: Parameters<typeof bytesFromInput>[0] };
  const entity = contactInput(sent);
  const bytes = bytesFromInput(entity);
  if (!bytes) return c.json({ error: "invalid", message: "Exactly one of body or bytes_base64" }, 400);
  const viewer = c.var.viewer!;
  let stored;
  try {
    stored = await putEntity(c.env, { mediaType: entity.media_type, subtype: entity.subtype ?? null, bytes, title: entity.title ?? null, aliases: entity.aliases ?? [], ownerId: viewer.personId });
  } catch (err) {
    if (err instanceof InvalidEntity) return c.json({ error: "invalid", message: err.message }, 400);
    throw err;
  }
  if (stored.created) schedulePreview(c.env, c.executionCtx, stored.entity);
  await savePeople(c.env, c.executionCtx, stored.entity, viewer.personId);
  // The same bytes and aliases are the same thing: say so, rather than answer as if it had changed.
  if (stored.entity.id === item.to_id) return c.json({ ...(await serializeItems(c.env, viewer, [item]))[0], unchanged: true });
  const already = await memberOf(c.env, r.row.id, stored.entity.id);
  if (already) return c.json({ error: "conflict", message: "This collection already holds that thing" }, 409);
  // The editor's marks, the item's hearts, the links, and an own thing's aliases come along (#229).
  const old = await getEntity(c.env, item.to_id!);
  const updated = await replaceEntity(c.env, item, stored.entity.id, old ? carryStatements(c.env, viewer.personId, old, stored.entity) : []);
  // The cover follows the item to its new thing (plans/51).
  if (parseBody(r.row).cover_entity_id === item.to_id) await updateCollectionBody(c.env, r.row, { cover_entity_id: stored.entity.id });
  await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "changed", targetKind: "entity", targetId: stored.entity.id, attrs: { was: item.to_id } });
  return c.json((await serializeItems(c.env, viewer, [updated]))[0]);
});

collections.post("/:id/items/move", validated("moveItems"), requireScope("write:collections"), async (c) => {
  const r = await load(c, "edit");
  if (r instanceof Response) return r;
  const { item_ids, to, section, after } = c.var.validated.body as { item_ids: string[]; to: string; section?: string | null; after?: string | null };
  const viewer = c.var.viewer!;
  const target = await getCollection(c.env, to);
  if (!target) return c.json({ error: "not_found", message: "No such target collection" }, 404);
  if (target.id === r.row.id) {
    const body = parseBody(r.row);
    if (section && !sectionsOf(body).some((sec) => sec.id === section)) return c.json({ error: "invalid", message: "No such section" }, 400);
    if (after !== undefined) {
      // To a place (plans/52): after an item, or at the start of `section`, each moved one after the one before it.
      if (after === null && section === undefined) return c.json({ error: "invalid", message: "after: null needs a section" }, 400);
      const moved: RelationRow[] = [];
      try {
        let anchor = after;
        for (const id of item_ids) {
          if (id === anchor) continue;
          const row = await moveMember(c.env, r.row.id, id, anchor, anchor === null ? sectionColumn(body, section ?? null) : undefined);
          moved.push(row);
          anchor = row.id;
        }
      } catch (err) {
        if ((err as Error).message === "item_not_found" || (err as Error).message === "anchor_not_found") return c.json({ error: "not_found", message: "An item or the anchor isn't in this collection" }, 404);
        throw err;
      }
      await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "reordered", attrs: { count: moved.length, section: section ?? null } });
      return c.json({ moved: await serializeItems(c.env, viewer, moved), skipped: [] });
    }
    // Within the collection: to the end of a section, in the order given (plans/30).
    if (section === undefined) return c.json({ error: "invalid", message: "Moving within a collection needs a section or after" }, 400);
    const moved = await appendToSection(c.env, r.row.id, item_ids, sectionColumn(body, section));
    if (moved.length === 0) return c.json({ error: "not_found", message: "None of those items is in this collection" }, 404);
    await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "reordered", attrs: { count: moved.length, section: section ?? null } });
    return c.json({ moved: await serializeItems(c.env, viewer, moved), skipped: [] });
  }
  const targetRole = await collectionRole(c.env, viewer, target);
  if (!roleAtLeast(targetRole, "edit")) return c.json({ error: "forbidden", message: "Needs edit on the target" }, 403);
  const rows = [];
  for (const id of item_ids) {
    const item = await memberById(c.env, r.row.id, id);
    if (item) rows.push(item);
  }
  if (rows.length === 0) return c.json({ error: "not_found", message: "None of those items is in this collection" }, 404);
  if (section && !sectionsOf(parseBody(target)).some((sec) => sec.id === section)) return c.json({ error: "invalid", message: "No such section in the target" }, 400);
  let placed;
  try {
    placed = await addMembers(c.env, viewer, target.id, await placeableMembers(c.env, viewer, target.owner_id, rows.map(carried)), after, { section: sectionColumn(parseBody(target), section) });
  } catch (err) {
    if ((err as Error).message === "anchor_not_found") return c.json({ error: "not_found", message: "The anchor isn't in the target" }, 404);
    throw err;
  }
  const { added, skipped } = placed;
  await removeMembers(c.env, r.row.id, rows.map((m) => m.id));
  await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "removed", attrs: { count: rows.length, moved_to: target.id } });
  if (added.length) await record(c.env, { resourceKind: "entity", resourceId: target.id, viewer, verb: "added", attrs: { count: added.length, entity_ids: added.map((a) => a.to_id), moved_from: r.row.id } });
  return c.json({ moved: await serializeItems(c.env, viewer, added), skipped });
});

// Copying (plans/52): the things go to the target too and stay here. What
// the items carry (note, tags, source, picture) goes with them when the
// viewer could change it here; from a collection they only see, the copy
// credits whoever added it, as a save from someone's list does (plans/37).
collections.post("/:id/items/copy", validated("copyItems"), requireScope("write:collections"), async (c) => {
  const r = await load(c, "view");
  if (r instanceof Response) return r;
  const { item_ids, to, section, after } = c.var.validated.body as { item_ids: string[]; to: string; section?: string | null; after?: string | null };
  const viewer = c.var.viewer!;
  const target = await getCollection(c.env, to);
  if (!target) return c.json({ error: "not_found", message: "No such target collection" }, 404);
  if (target.id === r.row.id) return c.json({ error: "invalid", message: "A collection holds a thing once; move it instead" }, 400);
  if (!roleAtLeast(await collectionRole(c.env, viewer, target), "edit")) return c.json({ error: "forbidden", message: "Needs edit on the target" }, 403);
  if (section && !sectionsOf(parseBody(target)).some((sec) => sec.id === section)) return c.json({ error: "invalid", message: "No such section in the target" }, 400);
  const rows = [];
  for (const id of item_ids) {
    const item = await memberById(c.env, r.row.id, id);
    if (item) rows.push(item);
  }
  if (rows.length === 0) return c.json({ error: "not_found", message: "None of those items is in this collection" }, 404);
  const curator = roleAtLeast(r.role, "edit");
  const inputs = curator ? rows.map(carried) : await Promise.all(rows.map(async (m) => ({ entityId: m.to_id!, source: carried(m).source ?? (await creditFrom(c.env, viewer, m.id, m.to_id!)) })));
  let placed;
  try {
    placed = await addMembers(c.env, viewer, target.id, await placeableMembers(c.env, viewer, target.owner_id, inputs), after, { section: sectionColumn(parseBody(target), section) });
  } catch (err) {
    if ((err as Error).message === "anchor_not_found") return c.json({ error: "not_found", message: "The anchor isn't in the target" }, 404);
    throw err;
  }
  if (placed.added.length) await record(c.env, { resourceKind: "entity", resourceId: target.id, viewer, verb: "added", attrs: { count: placed.added.length, entity_ids: placed.added.map((a) => a.to_id), copied_from: r.row.id } });
  return c.json({ copied: await serializeItems(c.env, viewer, placed.added), skipped: placed.skipped });
});

collections.post("/:id/items/remove", validated("removeItems"), requireScope("write:collections"), async (c) => {
  const r = await load(c, "edit");
  if (r instanceof Response) return r;
  const { item_ids } = c.var.validated.body as { item_ids: string[] };
  const removed = await trashItems(c.env, c.var.viewer!, r.row, item_ids);
  if (removed) await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer: c.var.viewer!, verb: "removed", attrs: { count: removed } });
  return c.json({ removed });
});

// The bulk form of update_item (plans/06, bulk tools): one change to many items, one activity row per kind of change.
collections.post("/:id/items/update", validated("updateItems"), requireScope("write:collections"), async (c) => {
  const r = await load(c, "edit");
  if (r instanceof Response) return r;
  const body = c.var.validated.body as { item_ids: string[]; note?: string | null; tags?: string[]; add_tags?: string[]; remove_tags?: string[]; metadata?: Metadata | null; merge_metadata?: Metadata; source?: ItemSource | null };
  const source = await sentSource(c.env, body);
  if (source instanceof Response) return source;
  const adjusting = "add_tags" in body || "remove_tags" in body;
  if ("tags" in body && adjusting) return c.json({ error: "invalid", message: "Send tags to replace them, or add_tags and remove_tags to change them, not both" }, 400);
  if ("metadata" in body && "merge_metadata" in body) return c.json({ error: "invalid", message: "Send metadata to replace it, or merge_metadata to change it, not both" }, 400);
  const describing = "metadata" in body || "merge_metadata" in body;
  if (!("note" in body) && !("tags" in body) && !("source" in body) && !adjusting && !describing) return c.json({ error: "invalid", message: "Nothing to change: send note, tags, add_tags, remove_tags, metadata, merge_metadata, or source" }, 400);
  const { updated, skipped, problem } = await updateMembers(c.env, r.row.id, body.item_ids, {
    note: "note" in body ? (body.note ?? null) : undefined,
    tags: "tags" in body ? body.tags : undefined,
    add: body.add_tags,
    remove: body.remove_tags,
    metadata: "metadata" in body ? (body.metadata ?? null) : undefined,
    mergeMetadata: body.merge_metadata,
    ...source,
  });
  if (problem) return c.json({ error: "invalid", message: problem }, 400);
  const viewer = c.var.viewer!;
  if (updated && "note" in body) await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "noted", attrs: { count: updated } });
  if (updated && ("tags" in body || adjusting)) await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "tagged", attrs: { count: updated, ...("tags" in body ? { tags: normalizeTags(body.tags) } : { added: normalizeTags(body.add_tags), removed: normalizeTags(body.remove_tags) }) } });
  if (updated && describing) await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "described", attrs: { count: updated, names: Object.keys(body.metadata ?? body.merge_metadata ?? {}) } });
  if (updated && "source" in body) await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "changed", attrs: { count: updated, fields: ["source"] } });
  return c.json({ updated, skipped });
});

collections.delete("/:id/items/:item_id", validated("removeItem"), requireScope("write:collections"), async (c) => {
  const r = await load(c, "edit");
  if (r instanceof Response) return r;
  const item = await memberById(c.env, r.row.id, c.var.validated.params.item_id!);
  if (!item) return c.json({ error: "not_found" }, 404);
  await trashItems(c.env, c.var.viewer!, r.row, [item.id]);
  await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer: c.var.viewer!, verb: "removed", targetKind: "entity", targetId: item.to_id! });
  return c.body(null, 204);
});

collections.post("/:id/reorder", validated("reorder"), requireScope("write:collections"), async (c) => {
  const r = await load(c, "edit");
  if (r instanceof Response) return r;
  const { item_id, after, section } = c.var.validated.body as { item_id: string; after: string | null; section?: string | null };
  try {
    // First in a section when `after` is null and `section` names one; otherwise the anchor's section (plans/30).
    const body = parseBody(r.row);
    if (section && !sectionsOf(body).some((sec) => sec.id === section)) return c.json({ error: "invalid", message: "No such section" }, 400);
    const moved = await moveMember(c.env, r.row.id, item_id, after, section === undefined ? undefined : sectionColumn(body, section));
    await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer: c.var.viewer!, verb: "reordered", targetKind: "entity", targetId: moved.to_id! });
    return c.json((await serializeItems(c.env, c.var.viewer, [moved]))[0]);
  } catch (err) {
    if ((err as Error).message === "item_not_found" || (err as Error).message === "anchor_not_found") return c.json({ error: "not_found" }, 404);
    throw err;
  }
});

// The bulk form of reorder: the items first, in the order given (plans/30).
collections.post("/:id/order", validated("setOrder"), requireScope("write:collections"), async (c) => {
  const r = await load(c, "edit");
  if (r instanceof Response) return r;
  const { item_ids, section } = c.var.validated.body as { item_ids: string[]; section?: string | null };
  const body = parseBody(r.row);
  if (section && !sectionsOf(body).some((sec) => sec.id === section)) return c.json({ error: "invalid", message: "No such section" }, 400);
  const { ordered, skipped } = await orderMembers(c.env, r.row.id, item_ids, section === undefined ? undefined : sectionColumn(body, section));
  if (ordered) await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer: c.var.viewer!, verb: "reordered", attrs: { count: ordered } });
  return c.json({ ordered, skipped });
});

collections.post("/:id/duplicate", validated("duplicateCollection"), requireScope("write:collections"), async (c) => {
  const r = await load(c, "view");
  if (r instanceof Response) return r;
  const viewer = c.var.viewer!;
  const { title } = (c.var.validated.body ?? {}) as { title?: string };
  const body = parseBody(r.row);
  const copy = await createCollection(c.env, viewer, r.row.subtype === "saved" ? "list" : r.row.subtype, { ...body, title: title ?? body.title });
  const source = await members(c.env, r.row, { limit: 10_000 });
  await addMembers(c.env, viewer, copy.id, await placeableMembers(c.env, viewer, viewer.personId, source.map(carried)));
  const now = nowIso();
  await c.env.DB.prepare(
    "INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, visibility, created_at, updated_at) VALUES (?, 'derived_from', ?, ?, 'entity', ?, 'inherit', ?, ?)",
  )
    .bind(ulid(), copy.id, r.row.id, viewer.personId, now, now)
    .run();
  await record(c.env, { resourceKind: "entity", resourceId: copy.id, viewer, verb: "duplicated", targetKind: "entity", targetId: r.row.id });
  return c.json(await fullCollection(c, copy, "admin"), 201);
});

collections.put("/:id/follow", validated("followCollection"), requireScope("write:collections"), async (c) => {
  const r = await load(c, "view");
  if (r instanceof Response) return r;
  if (r.row.owner_id === c.var.viewer!.personId) return c.json({ error: "invalid", message: "You own this collection" }, 400);
  if (await setFollow(c.env, c.var.viewer!, r.row.id, true)) {
    await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer: c.var.viewer!, verb: "followed" });
  }
  return c.body(null, 204);
});

collections.delete("/:id/follow", validated("unfollowCollection"), requireScope("write:collections"), async (c) => {
  const row = await getCollection(c.env, c.var.validated.params.id!);
  if (!row) return c.json({ error: "not_found" }, 404);
  await setFollow(c.env, c.var.viewer!, row.id, false);
  return c.body(null, 204);
});

collections.get("/:id/export", validated("exportCollection"), async (c) => {
  const r = await load(c, "view");
  if (r instanceof Response) return r;
  const { format } = c.var.validated.query as { format: Format };
  const seq = await latestSeq(c.env, r.row.id);
  const rows = await members(c.env, r.row, { limit: 10_000 });
  if (format === "link") {
    const items = await collectItems(c.env, r.row, rows);
    const json = exportJson(r.row, items, c.env.PUBLIC_ORIGIN);
    const { encodeLink } = await import("@menagerie/renderers/link");
    const fragment = await encodeLink({ title: parseBody(r.row).title, mediaType: LIST_MEDIA_TYPE, subtype: r.row.subtype, bytes: new TextEncoder().encode(json) });
    return c.json({ url: `${c.env.RENDER_ORIGIN}/#${fragment}` });
  }
  const spec = FORMATS[format];
  const key = `export/${r.row.id}/${format}/${seq}`;
  const cached = await c.env.BYTES.get(key);
  const filename = `${parseBody(r.row).title.replace(/[^\w.-]+/g, "_") || r.row.id}.${spec.ext}`;
  const headers = { "Content-Type": spec.contentType, "Content-Disposition": `attachment; filename="${filename}"`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=60" };
  if (cached) return new Response(cached.body, { headers });
  const items = await collectItems(c.env, r.row, rows);
  const text = format === "json" ? exportJson(r.row, items, c.env.PUBLIC_ORIGIN) : format === "geojson" ? exportGeoJson(r.row, items) : format === "kml" ? exportKml(r.row, items) : format === "markdown" ? exportMarkdown(r.row, items, c.env.PUBLIC_ORIGIN) : exportCsv(r.row, items, c.env.PUBLIC_ORIGIN);
  c.executionCtx.waitUntil(c.env.BYTES.put(key, text, { httpMetadata: { contentType: spec.contentType } }));
  return new Response(text, { headers });
});

collections.get("/:id/og.png", validated("collectionOgImage"), async (c) => {
  const r = await load(c, "view");
  if (r instanceof Response) return r;
  const body = parseBody(r.row);
  const coverItem = body.cover_entity_id ? await memberOf(c.env, r.row.id, body.cover_entity_id) : null;
  if (coverItem) {
    const cover = await getEntity(c.env, body.cover_entity_id!);
    // The item's own picture (plans/38) or its chosen link's (plans/65), or a fetched cover, is referenced at its source (plans/29); crawlers follow the redirect.
    const own = await pictureOfItem(c.env, coverItem);
    if (own) return c.redirect(own.image, 302);
    if (cover?.preview_src) return c.redirect(previewOf(c.env, cover).preview_url!, 302);
    if (cover?.preview_key) {
      const obj = await c.env.BYTES.get(cover.preview_key);
      // A drawn cover (plans/13) has a clear background, which social sites
      // would fill with black; it goes on the card's paper. An upload is served as it is.
      if (obj && obj.httpMetadata?.contentType === "image/png") {
        const out = await rasterize(coverSvg(await obj.arrayBuffer()));
        return new Response(out.body, { headers: { "Content-Type": out.contentType, "Cache-Control": "public, max-age=86400" } });
      }
      if (obj) return new Response(obj.body, { headers: { "Content-Type": obj.httpMetadata?.contentType ?? "image/png", "Cache-Control": "public, max-age=86400" } });
    }
    // An uploaded picture is its own preview; served from here, since a crawler that may see the collection may not reach the thing's own address.
    if (cover && cover.media_type.startsWith("image/") && cover.media_type !== "image/svg+xml") {
      const bytes = await readBytes(c.env, cover);
      if (bytes) return new Response(bytes as BodyInit, { headers: { "Content-Type": cover.media_type, "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" } });
    }
  }
  const rows = await members(c.env, r.row, { limit: 5 });
  const titles = [];
  for (const m of rows) {
    const e = await getEntity(c.env, m.to_id!);
    if (e?.title) titles.push(e.title);
  }
  const owner = await getPerson(c.env, r.row.owner_id);
  const count = await memberCount(c.env, r.row.id);
  const words = body.item_type ? resolveType({ media_type: body.item_type, subtype: body.item_subtype ?? null }) : null;
  const noun = words ? (count === 1 ? words.label : words.plural).toLowerCase() : count === 1 ? "thing" : "things";
  const svg = cardSvg({ title: body.title, subtitle: `${count} ${noun}${owner ? ` · @${owner.handle}` : ""}`, lines: titles, footer: new URL(c.env.PUBLIC_ORIGIN).host });
  const out = await rasterize(svg);
  return new Response(out.body, { headers: { "Content-Type": out.contentType, "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" } });
});

// The threads on the collection and its items (plans/22), read by whoever may view it.
collections.get("/:id/comments", validated("listComments"), async (c) => {
  const r = await load(c, "view");
  if (r instanceof Response) return r;
  const { item_id } = c.var.validated.query as { item_id?: string };
  return c.json(await threadsFor(c.env, c.var.viewer, r.row.id, item_id ?? null));
});

collections.get("/:id/activity", validated("collectionActivity"), async (c) => {
  const r = await load(c, "view");
  if (r instanceof Response) return r;
  const { cursor } = c.var.validated.query as { cursor?: string };
  const { limit } = c.var.validated.query as { limit?: number };
  const size = Math.min(50, limit ?? 50);
  const [rows, summary] = await Promise.all([activityFor(c.env, r.row.id, { before: cursor ? Number(cursor) : undefined, limit: size }), serializeSummary(c.env, r.row, r.role)]);
  // Actors and targets in one statement each, not one per entry.
  const [actors, targets, vias] = await Promise.all([
    peopleById(c.env, rows.map((a) => a.actor_id)),
    entitiesById(c.env, rows.filter((a) => a.target_kind === "entity" && a.target_id).map((a) => a.target_id!)),
    Promise.all(rows.map((a) => clientName(c.env, a.via_client_id))),
  ]);
  const items = [];
  for (const [i, a] of rows.entries()) {
    const actor = actors.get(a.actor_id);
    const t = a.target_kind === "entity" && a.target_id ? targets.get(a.target_id) : null;
    const target = t && !t.deleted_at ? t : null;
    items.push({
      seq: a.seq,
      collection: summary,
      actor: actor ? serializePerson(actor) : null,
      via: vias[i] ?? null,
      verb: a.verb,
      target: target ? { id: target.id, media_type: target.media_type, subtype: target.subtype, content_hash: target.content_hash, size: target.size, title: target.title, created_at: target.created_at } : null,
      attrs: a.attrs ? JSON.parse(a.attrs) : {},
      at: a.at,
    });
  }
  return c.json({ items, next: rows.length === size ? String(rows[rows.length - 1]!.seq) : null });
});

// ---------------------------------------------------------------- /people/{handle}/collections/{slug}

export const bySlug = new Hono<ApiEnv>();

bySlug.get("/:handle/collections/:slug", validated("getCollectionBySlug"), async (c) => {
  const { handle, slug } = c.var.validated.params as { handle: string; slug: string };
  const owner = await getPersonByHandle(c.env, handle);
  if (!owner) return c.json({ error: "not_found" }, 404);
  const row = await collectionBySlug(c.env, owner.id, slug);
  if (!row) return c.json({ error: "not_found" }, 404);
  const token = (c.var.validated.query as { token?: string }).token ?? c.req.query("token") ?? null;
  const role = await collectionRole(c.env, c.var.viewer, row, token);
  if (!role) return c.json({ error: "not_found" }, 404);
  const after = parseCursor((c.var.validated.query as { cursor?: string }).cursor);
  if (!cursorFits(after, itemSortFor(c, row))) return c.json({ error: "invalid", message: "That cursor doesn't belong to this sort" }, 400);
  return c.json(await fullCollection(c, row, role, after));
});

// ---------------------------------------------------------------- /me/saved

export const saved = new Hono<ApiEnv>();

saved.get("/", validated("getSaved"), requireScope("read"), async (c) => {
  const viewer = c.var.viewer!;
  const row = await savedFor(c.env, viewer);
  const { type, status, mark, cursor, limit } = c.var.validated.query as { type?: string; status?: string; mark?: "want" | "done" | "own" | "like"; cursor?: string; limit?: number };
  const { tag } = c.var.validated.query as { tag?: string };
  const sort = itemSortFor(c, row);
  const after = parseCursor(cursor);
  if (!cursorFits(after, sort)) return c.json({ error: "invalid", message: "That cursor doesn't belong to this sort" }, 400);
  let rows = limit === 0 ? [] : await members(c.env, row, { after, limit: Math.min(PAGE, limit ?? PAGE), tag, sort });
  if (type) {
    // A media type, or the chips' key media_type;Subtype (plans/15).
    const [mediaType, subtype] = type.split(";");
    const found = await entitiesById(c.env, rows.map((m) => m.to_id!));
    rows = rows.filter((m) => {
      const e = found.get(m.to_id!);
      return e && !e.deleted_at && e.media_type === mediaType && (!subtype || e.subtype === subtype);
    });
  }
  const [all, summary] = await Promise.all([serializeItems(c.env, viewer, rows), serializeSummary(c.env, row, "admin")]);
  // The filters narrow the page; a short page still continues by its cursor.
  const items = all.filter((i) => (!status || i.status === status) && (!mark || Boolean(i.marks?.[mark])));
  const next = rows.length === PAGE ? encodeCursor(rows[rows.length - 1]!, sort) : null;
  return c.json({ ...summary, items, next, sort });
});
