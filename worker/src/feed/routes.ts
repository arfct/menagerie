import { Hono } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import type { ActivityRow } from "../activity/log";
import { getPerson, serializePerson } from "../auth/people";
import { requireScope, type Viewer } from "../auth/viewer";
import { collectionRole, getCollection, type CollectionRow } from "../collections/store";
import { serializeSummary, clientName } from "../collections/serialize";
import { getEntity } from "../entities/store";
import { followingOf, friendsOf } from "../social/edges";
import { nowIso, ulid } from "../db/ids";
import { LIST_MEDIA_TYPE } from "../entities/types";

// Feed and notifications (plans/03, Sharing, activity, notifications): the
// feed is a reverse-chronological read of activity by people you follow or
// are friends with, filtered by roleFor; notifications are rows written
// alongside activity. No algorithm.

export const feed = new Hono<ApiEnv>();
export const notifications = new Hono<ApiEnv>();

const PAGE = 50;

export async function serializeActivity(env: ApiEnv["Bindings"], viewer: Viewer | null, a: ActivityRow, collectionCache = new Map<string, unknown>()) {
  const actor = await getPerson(env, a.actor_id);
  let collection: unknown = null;
  if (!collectionCache.has(a.resource_id)) {
    const row = await getCollection(env, a.resource_id);
    let summary: unknown = null;
    if (row && row.subtype !== "saved") {
      const role = await collectionRole(env, viewer, row);
      summary = role ? await serializeSummary(env, row, role) : null;
    }
    collectionCache.set(a.resource_id, summary);
  }
  collection = collectionCache.get(a.resource_id);
  let target: unknown = null;
  if (a.target_kind === "entity" && a.target_id) {
    const e = await getEntity(env, a.target_id);
    if (e) target = { id: e.id, media_type: e.media_type, subtype: e.subtype, content_hash: e.content_hash, size: e.size, title: e.title, created_at: e.created_at };
  } else if (a.target_kind === "person" && a.target_id) {
    const p = await getPerson(env, a.target_id);
    if (p) target = { person: serializePerson(p) };
  }
  return {
    seq: a.seq,
    collection,
    actor: actor ? serializePerson(actor) : null,
    via: await clientName(env, a.via_client_id),
    verb: a.verb,
    target,
    attrs: a.attrs ? JSON.parse(a.attrs) : {},
    at: a.at,
  };
}

feed.get("/", validated("feed"), requireScope("read"), async (c) => {
  const viewer = c.var.viewer!;
  const people = [...new Set([...(await followingOf(c.env, viewer.personId)), ...(await friendsOf(c.env, viewer.personId))])];
  if (people.length === 0) return c.json({ items: [], next: null });
  const { cursor } = c.var.validated.query as { cursor?: string };
  const before = cursor ? Number(cursor) : Number.MAX_SAFE_INTEGER;
  // Read a window of their activity, then keep what the viewer may see.
  const rows = await c.env.DB.prepare(
    `SELECT * FROM activity WHERE actor_id IN (${people.map(() => "?").join(", ")}) AND seq < ? ORDER BY seq DESC LIMIT ?`,
  )
    .bind(...people, before, PAGE * 3)
    .all<ActivityRow>();
  const cache = new Map<string, unknown>();
  const visible = new Map<string, boolean>();
  const items = [];
  let last: number | null = null;
  for (const a of rows.results) {
    last = a.seq;
    if (!visible.has(a.resource_id)) {
      const row: CollectionRow | null = await getCollection(c.env, a.resource_id);
      const ok = row ? row.subtype === "saved" ? row.owner_id === viewer.personId || ["followed", "friend_requested", "befriended", "status"].includes(a.verb) : Boolean(await collectionRole(c.env, viewer, row)) : false;
      visible.set(a.resource_id, ok);
    }
    if (!visible.get(a.resource_id)) continue;
    items.push(await serializeActivity(c.env, viewer, a, cache));
    if (items.length >= PAGE) break;
  }
  return c.json({ items, next: rows.results.length === PAGE * 3 && last !== null ? String(last) : null });
});

notifications.get("/", validated("notifications"), requireScope("read"), async (c) => {
  const viewer = c.var.viewer!;
  const { unread, cursor } = c.var.validated.query as { unread?: boolean; cursor?: string };
  const conds = ["n.person_id = ?"];
  const binds: unknown[] = [viewer.personId];
  if (unread) conds.push("n.read_at IS NULL");
  if (cursor) {
    conds.push("n.id < ?");
    binds.push(cursor);
  }
  const rows = await c.env.DB.prepare(`SELECT n.id, n.read_at, n.created_at, a.* FROM notification n JOIN activity a ON a.seq = n.activity_seq WHERE ${conds.join(" AND ")} ORDER BY n.id DESC LIMIT ?`)
    .bind(...binds, PAGE)
    .all<ActivityRow & { id: string; read_at: string | null; created_at: string }>();
  const cache = new Map<string, unknown>();
  const items = [];
  for (const r of rows.results) {
    items.push({ id: r.id, activity: await serializeActivity(c.env, viewer, r, cache), read: r.read_at !== null, created_at: r.created_at });
  }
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
  const { target_kind, target_id, reason } = c.var.validated.body as { target_kind: "person" | "collection"; target_id: string; reason: string };
  if (target_kind === "collection") {
    const row = await getCollection(c.env, target_id);
    if (!row || row.media_type !== LIST_MEDIA_TYPE) return c.json({ error: "not_found" }, 404);
  } else if (!(await getPerson(c.env, target_id))) return c.json({ error: "not_found" }, 404);
  await c.env.DB.prepare("INSERT INTO report (id, reporter_id, target_kind, target_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(ulid(), viewer.personId, target_kind === "collection" ? "entity" : "person", target_id, reason, nowIso()).run();
  return c.body(null, 202);
});
