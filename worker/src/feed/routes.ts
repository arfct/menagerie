import { Hono } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { TOLD, type ActivityRow } from "../activity/log";
import { getPerson, serializePerson } from "../auth/people";
import { requireScope, type Viewer } from "../auth/viewer";
import { collectionRole, getCollection, type CollectionRow } from "../collections/store";
import { clientName, entitiesById, peopleById, summarize } from "../collections/serialize";
import { visibleThroughCollection } from "../collections/store";
import { nowIso, ulid } from "../db/ids";
import { previewOf } from "../entities/preview";
import { LIST_MEDIA_TYPE } from "../entities/types";
import { NEEDS_ATTENTION, type HeartBatch } from "../social/notify";

// Feed and notifications (plans/03, Sharing, activity, notifications): the
// feed is a reverse-chronological read of activity by your friends
// (plans/26), filtered by roleFor; notifications are rows written alongside
// activity. No algorithm.

export const feed = new Hono<ApiEnv>();
export const notifications = new Hono<ApiEnv>();

const PAGE = 50;

type Role = NonNullable<Awaited<ReturnType<typeof collectionRole>>>;

/**
 * Activity entries in a fixed number of rounds however many there are
 * (plans/17): the collections, then their roles in parallel, then the
 * summaries, people, and targets together. `keep` filters on the
 * collection and role before anything else loads.
 */
export async function serializeActivities(env: ApiEnv["Bindings"], viewer: Viewer | null, rows: ActivityRow[], keep?: (a: ActivityRow, row: CollectionRow | null, role: Role | null) => boolean, max = Infinity) {
  const collections = await entitiesById(env, [...new Set(rows.map((a) => a.resource_id))]);
  const live = [...collections.values()].filter((r) => !r.deleted_at) as CollectionRow[];
  const roles = new Map<string, Role | null>();
  await Promise.all(live.map(async (r) => roles.set(r.id, await collectionRole(env, viewer, r))));
  const kept = rows.filter((a) => {
    const row = (collections.get(a.resource_id) as CollectionRow | undefined) ?? null;
    const live = row && !row.deleted_at ? row : null;
    return keep ? keep(a, live, live ? roles.get(live.id) ?? null : null) : true;
  }).slice(0, max);
  const summarized = live.filter((r) => r.subtype !== "saved" && roles.get(r.id) && kept.some((a) => a.resource_id === r.id));
  // A bulk add names its things in attrs; the first few come along as pictures (plans/24, Friends).
  const SHOWN = 6;
  const addedIds = (a: ActivityRow): string[] => {
    if (!a.attrs) return [];
    const ids = (JSON.parse(a.attrs) as { entity_ids?: unknown }).entity_ids;
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string").slice(0, SHOWN) : [];
  };
  const [summaries, people, targets, vias] = await Promise.all([
    summarize(env, summarized, summarized.map((r) => roles.get(r.id)!)),
    peopleById(env, kept.flatMap((a) => [a.actor_id, ...(a.target_kind === "person" && a.target_id ? [a.target_id] : [])])),
    entitiesById(env, [...kept.filter((a) => a.target_kind === "entity" && a.target_id).map((a) => a.target_id!), ...kept.flatMap(addedIds)]),
    Promise.all(kept.map((a) => clientName(env, a.via_client_id))),
  ]);
  const summaryOf = new Map(summarized.map((r, i) => [r.id, summaries[i]]));
  const shapeOf = (id: string) => {
    const e = targets.get(id);
    if (!e || e.deleted_at) return null;
    return { id: e.id, media_type: e.media_type, subtype: e.subtype, content_hash: e.content_hash, size: e.size, title: e.title, created_at: e.created_at, ...previewOf(env, e) };
  };
  return kept.map((a, i) => {
    const actor = people.get(a.actor_id);
    let target: unknown = null;
    if (a.target_kind === "entity" && a.target_id) {
      target = shapeOf(a.target_id);
    } else if (a.target_kind === "person" && a.target_id) {
      const p = people.get(a.target_id);
      if (p) target = { person: serializePerson(p) };
    }
    return {
      seq: a.seq,
      collection: summaryOf.get(a.resource_id) ?? null,
      actor: actor ? serializePerson(actor) : null,
      via: vias[i] ?? null,
      verb: a.verb,
      target,
      targets: addedIds(a).map(shapeOf).filter(Boolean),
      attrs: a.attrs ? JSON.parse(a.attrs) : {},
      at: a.at,
    };
  });
}

feed.get("/", validated("feed"), requireScope("read"), async (c) => {
  const viewer = c.var.viewer!;
  // The feed is the people you added to Friends (plans/48); being added by someone puts nothing here.
  // Their marks show only when they added you back and share marks with friends (plans/25), in the same read.
  const friends = await c.env.DB.prepare(
    `SELECT e.to_id, p.marks_visibility, EXISTS (SELECT 1 FROM edge b WHERE b.kind = 'friend' AND b.from_id = e.to_id AND b.to_id = e.from_id) AS back
       FROM edge e JOIN person p ON p.id = e.to_id WHERE e.from_id = ? AND e.kind = 'friend' AND p.deleted_at IS NULL`,
  )
    .bind(viewer.personId)
    .all<{ to_id: string; marks_visibility: string; back: number }>();
  const people = friends.results.map((f) => f.to_id);
  const sharing = new Set(friends.results.filter((f) => f.back && f.marks_visibility === "friends").map((f) => f.to_id));
  if (people.length === 0) return c.json({ items: [], next: null });
  const { cursor } = c.var.validated.query as { cursor?: string };
  const before = cursor ? Number(cursor) : Number.MAX_SAFE_INTEGER;
  // Read a window of their activity, then keep what the viewer may see.
  const rows = await c.env.DB.prepare(
    `SELECT * FROM activity WHERE actor_id IN (${people.map(() => "?").join(", ")}) AND ${TOLD} AND seq < ? ORDER BY seq DESC LIMIT ?`,
  )
    .bind(...people, before, PAGE * 3)
    .all<ActivityRow>();
  // A one-way add is never told to anyone else (plans/48: no one learns who is in whose Friends); becoming friends is.
  const SOCIAL = ["followed", "befriended", "status", "marked"];
  // A mark is told only when its person shares marks with friends, it isn't private, and the thing is global or the viewer can reach it.
  const marked = rows.results.filter((a) => a.verb === "marked" && sharing.has(a.actor_id));
  const reachable = new Set<string>();
  const things = marked.length ? await entitiesById(c.env, [...new Set(marked.map((a) => a.target_id!).filter(Boolean))]) : new Map();
  await Promise.all([...things.values()].map(async (e) => {
    if (e.scope === "" || (await visibleThroughCollection(c.env, viewer, e.id))) reachable.add(e.id);
  }));
  const told = (a: ActivityRow) => a.verb !== "marked" || (sharing.has(a.actor_id) && !(a.attrs && (JSON.parse(a.attrs) as { private?: boolean }).private) && reachable.has(a.target_id ?? ""));
  const items = await serializeActivities(
    c.env,
    viewer,
    rows.results,
    (a, row, role) => told(a) && (row ? (row.subtype === "saved" ? row.owner_id === viewer.personId || SOCIAL.includes(a.verb) : Boolean(role)) : false),
    PAGE,
  );
  // A full page continues after its last entry; a short one after the window it read.
  const full = items.length >= PAGE;
  const last = full ? items[items.length - 1]!.seq : rows.results.length ? rows.results[rows.results.length - 1]!.seq : null;
  return c.json({ items, next: (full || rows.results.length === PAGE * 3) && last !== null ? String(last) : null });
});

notifications.get("/", validated("notifications"), requireScope("read"), async (c) => {
  const viewer = c.var.viewer!;
  const { unread, attention, cursor } = c.var.validated.query as { unread?: boolean; attention?: boolean; cursor?: string };
  const conds = ["n.person_id = ?"];
  const binds: unknown[] = [viewer.personId];
  if (unread) conds.push("n.read_at IS NULL");
  if (attention) conds.push(NEEDS_ATTENTION);
  if (cursor) {
    conds.push("n.id < ?");
    binds.push(cursor);
  }
  const rows = await c.env.DB.prepare(`SELECT a.*, n.id, n.read_at, n.created_at, n.attrs AS batch FROM notification n JOIN activity a ON a.seq = n.activity_seq WHERE ${conds.join(" AND ")} ORDER BY n.id DESC LIMIT ?`)
    .bind(...binds, PAGE)
    .all<ActivityRow & { id: string; read_at: string | null; created_at: string; batch: string | null }>();
  const activities = await serializeActivities(c.env, viewer, rows.results);
  // A heart notice carries the day's tally (plans/62 decision 7a).
  const hearts = (r: { batch: string | null }) => {
    if (!r.batch) return null;
    const b = JSON.parse(r.batch) as HeartBatch;
    return { people: b.people_count, hearts: b.hearts };
  };
  const items = rows.results.map((r, i) => ({ id: r.id, activity: activities[i]!, read: r.read_at !== null, created_at: r.created_at, hearts: hearts(r) }));
  return c.json({ items, next: rows.results.length === PAGE ? rows.results[rows.results.length - 1]!.id : null });
});

notifications.post("/", validated("markNotificationsRead"), requireScope("write:social"), async (c) => {
  const viewer = c.var.viewer!;
  const { ids } = (c.var.validated.body ?? {}) as { ids?: string[] };
  const now = nowIso();
  if (ids?.length) {
    await c.env.DB.prepare(`UPDATE notification SET read_at = ? WHERE person_id = ? AND read_at IS NULL AND id IN (${ids.map(() => "?").join(", ")})`).bind(now, viewer.personId, ...ids).run();
  } else {
    await c.env.DB.prepare("UPDATE notification SET read_at = ? WHERE person_id = ? AND read_at IS NULL").bind(now, viewer.personId).run();
  }
  return c.body(null, 204);
});

export const reports = new Hono<ApiEnv>();

reports.post("/", validated("report"), requireScope("write:social"), async (c) => {
  const viewer = c.var.viewer!;
  const { target_kind, target_id, reason } = c.var.validated.body as { target_kind: "person" | "collection" | "item"; target_id: string; reason: string };
  if (target_kind === "collection") {
    const row = await getCollection(c.env, target_id);
    if (!row || row.media_type !== LIST_MEDIA_TYPE) return c.json({ error: "not_found" }, 404);
  } else if (target_kind === "item") {
    // An item from its collection's menu (plans/10), reportable only by someone who can see the collection.
    const item = await c.env.DB.prepare("SELECT from_id FROM relation WHERE kind = 'member' AND id = ?").bind(target_id).first<{ from_id: string }>();
    const collection = item ? await getCollection(c.env, item.from_id) : null;
    if (!collection || !(await collectionRole(c.env, viewer, collection))) return c.json({ error: "not_found" }, 404);
  } else if (!(await getPerson(c.env, target_id))) return c.json({ error: "not_found" }, 404);
  const kind = target_kind === "collection" ? "entity" : target_kind === "item" ? "relation" : "person";
  await c.env.DB.prepare("INSERT INTO report (id, reporter_id, target_kind, target_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(ulid(), viewer.personId, kind, target_id, reason, nowIso()).run();
  return c.body(null, 202);
});
