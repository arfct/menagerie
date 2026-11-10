import { Hono, type Context } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { roleAtLeast, type Role } from "../access/roleFor";
import { record } from "../activity/log";
import { serializePerson } from "../auth/people";
import { requireScope, type Viewer } from "../auth/viewer";
import { clientName, peopleById } from "../collections/serialize";
import { collectionRole, getCollection, type CollectionRow, type RelationRow } from "../collections/store";
import { chunked } from "../db/d1";
import { nowIso, ulid } from "../db/ids";
import { getEntity } from "../entities/store";
import { friendsOf } from "../social/edges";
import { granteesOf, notify } from "../social/notify";
import { giveHeart, resolveHeart, takeHeart } from "../hearts/routes";
import { dropHeart, heartCounts, noReactions, putHeart } from "../hearts/store";
import { readEmoji } from "../hearts/emoji";

// Comments and likes (plans/22). A comment sits on an item in a collection
// or on the collection itself and needs the comment role there; a comment
// on a bare entity is visible to the author's friends. Threads are one
// level deep: a reply to a reply joins the same thread and records what it
// answered. Hearts are one per person per target (plans/61). Rate
// limit: 60 comments an hour per person.

export const comments = new Hono<ApiEnv>();
export const reactions = new Hono<ApiEnv>();

const COMMENTS_PER_HOUR = 60;
/** How long a comment's author may change it. */
const EDIT_WINDOW_MS = 15 * 60_000;

interface CommentAttrs { body: string; parent_id?: string; reply_to?: string; tombstoned?: boolean; edited_at?: string }

const attrsOf = (r: RelationRow) => JSON.parse(r.attrs ?? "{}") as CommentAttrs;
const viaOf = (viewer: Viewer) => (viewer.clientId === "session" || viewer.clientId === "personal" ? null : viewer.clientId);

/** Comments in a fixed number of trips however many there are: authors, and the hearts with the viewer's own in one statement (plans/61). */
export async function serializeComments(env: ApiEnv["Bindings"], viewer: Viewer | null, rows: RelationRow[]) {
  const ids = rows.map((r) => r.id);
  const [people, hearts, vias] = await Promise.all([
    peopleById(env, rows.filter((r) => !attrsOf(r).tombstoned).map((r) => r.author_id)),
    heartCounts(env, viewer, ids),
    Promise.all(rows.map((r) => clientName(env, r.via_client_id))),
  ]);
  return rows.map((r, i) => {
    const a = attrsOf(r);
    const author = a.tombstoned ? null : people.get(r.author_id);
    const reactions = hearts.get(r.id) ?? noReactions();
    return {
      id: r.id,
      author: a.tombstoned ? null : author ? serializePerson(author) : { id: r.author_id, handle: "deleted", display_name: "Deleted person" },
      via: vias[i] ?? null,
      body: a.tombstoned ? "" : a.body,
      parent_id: a.parent_id ?? null,
      reply_to: a.reply_to ?? null,
      deleted: Boolean(a.tombstoned),
      reactions,
      likes: reactions.total,
      liked: reactions.mine !== null,
      edited_at: a.edited_at ?? null,
      created_at: r.created_at,
    };
  });
}

export async function serializeComment(env: ApiEnv["Bindings"], viewer: Viewer | null, r: RelationRow) {
  return (await serializeComments(env, viewer, [r]))[0]!;
}

/** Comments on a target, oldest first. */
export async function commentsOn(env: ApiEnv["Bindings"], targetId: string, targetKind: "entity" | "relation"): Promise<RelationRow[]> {
  const rows = await env.DB.prepare("SELECT * FROM relation WHERE kind = 'comment' AND from_id = ? AND to_kind = ? ORDER BY created_at").bind(targetId, targetKind).all<RelationRow>();
  return rows.results;
}

async function recentComments(env: ApiEnv["Bindings"], personId: string): Promise<number> {
  const since = new Date(Date.now() - 3600_000).toISOString();
  const r = await env.DB.prepare("SELECT count(*) AS n FROM relation WHERE kind = 'comment' AND author_id = ? AND created_at > ?").bind(personId, since).first<{ n: number }>();
  return r?.n ?? 0;
}

/** The collection a comment sits on: directly, or through its item. */
async function collectionOfComment(env: ApiEnv["Bindings"], row: RelationRow): Promise<CollectionRow | null> {
  const collectionId = row.to_kind === "relation" ? (await env.DB.prepare("SELECT from_id FROM relation WHERE id = ?").bind(row.from_id).first<{ from_id: string }>())?.from_id : row.from_id;
  return collectionId ? getCollection(env, collectionId) : null;
}

comments.post("/", validated("comment"), requireScope("write:social"), async (c) => {
  const viewer = c.var.viewer!;
  const { target_kind, target_id, body, parent_id } = c.var.validated.body as { target_kind: "collection" | "item" | "entity"; target_id: string; body: string; parent_id?: string };
  if ((await recentComments(c.env, viewer.personId)) >= COMMENTS_PER_HOUR) return c.json({ error: "rate_limited" }, 429);

  let fromId = target_id;
  let toKind: "entity" | "relation" = "entity";
  let collectionId: string | null = null;
  let notifyIds: string[] = [];
  if (target_kind === "collection" || target_kind === "item") {
    let collection = target_kind === "collection" ? await getCollection(c.env, target_id) : null;
    if (target_kind === "item") {
      const item = await c.env.DB.prepare("SELECT * FROM relation WHERE kind = 'member' AND id = ?").bind(target_id).first<RelationRow>();
      if (!item) return c.json({ error: "not_found" }, 404);
      collection = await getCollection(c.env, item.from_id);
      toKind = "relation";
    }
    if (!collection) return c.json({ error: "not_found" }, 404);
    const role = await collectionRole(c.env, viewer, collection);
    if (!role) return c.json({ error: "not_found" }, 404);
    if (!roleAtLeast(role, "comment")) return c.json({ error: "forbidden", message: "Needs the comment role" }, 403);
    collectionId = collection.id;
    notifyIds = [collection.owner_id, ...(await granteesOf(c.env, collection.id))];
  } else {
    const entity = await getEntity(c.env, target_id);
    if (!entity) return c.json({ error: "not_found" }, 404);
    fromId = entity.id;
    notifyIds = await friendsOf(c.env, viewer.personId);
  }
  // A reply joins its thread one level deep: answering a reply keeps the thread's first comment as the parent and records what was answered.
  const attrs: CommentAttrs = { body };
  if (parent_id) {
    const parent = await c.env.DB.prepare("SELECT * FROM relation WHERE kind = 'comment' AND id = ? AND from_id = ?").bind(parent_id, fromId).first<RelationRow>();
    if (!parent) return c.json({ error: "not_found", message: "No such parent comment" }, 404);
    const parentAttrs = attrsOf(parent);
    attrs.parent_id = parentAttrs.parent_id ?? parent.id;
    if (parentAttrs.parent_id) attrs.reply_to = parent.id;
    notifyIds.push(parent.author_id);
  }
  const id = ulid();
  const now = nowIso();
  await c.env.DB.prepare(
    "INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, via_client_id, attrs, visibility, created_at, updated_at) VALUES (?, 'comment', ?, NULL, ?, ?, ?, ?, 'inherit', ?, ?)",
  )
    .bind(id, fromId, toKind, viewer.personId, viaOf(viewer), JSON.stringify(attrs), now, now)
    .run();
  const seq = await record(c.env, { resourceKind: "entity", resourceId: collectionId ?? fromId, viewer, verb: "commented", targetKind: toKind === "relation" ? "relation" : "entity", targetId: fromId, attrs: { comment_id: id, ...(attrs.parent_id ? { parent_id: attrs.parent_id } : {}) } });
  await notify(c.env, seq, notifyIds, viewer.personId);
  const row = (await c.env.DB.prepare("SELECT * FROM relation WHERE id = ?").bind(id).first<RelationRow>())!;
  return c.json(await serializeComment(c.env, viewer, row), 201);
});

comments.patch("/:id", validated("editComment"), requireScope("write:social"), async (c) => {
  const viewer = c.var.viewer!;
  const row = await c.env.DB.prepare("SELECT * FROM relation WHERE kind = 'comment' AND id = ?").bind(c.var.validated.params.id!).first<RelationRow>();
  if (!row) return c.json({ error: "not_found" }, 404);
  const a = attrsOf(row);
  if (row.author_id !== viewer.personId || a.tombstoned) return c.json({ error: "forbidden" }, 403);
  if (Date.now() - Date.parse(row.created_at) > EDIT_WINDOW_MS) return c.json({ error: "forbidden", message: "A comment can be changed for fifteen minutes after it is written" }, 403);
  const { body } = c.var.validated.body as { body: string };
  const now = nowIso();
  await c.env.DB.prepare("UPDATE relation SET attrs = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify({ ...a, body, edited_at: now }), now, row.id).run();
  const collection = await collectionOfComment(c.env, row);
  if (collection) await record(c.env, { resourceKind: "entity", resourceId: collection.id, viewer, verb: "edited_comment", targetKind: row.to_kind === "relation" ? "relation" : "entity", targetId: row.from_id, attrs: { comment_id: row.id } });
  const updated = (await c.env.DB.prepare("SELECT * FROM relation WHERE id = ?").bind(row.id).first<RelationRow>())!;
  return c.json(await serializeComment(c.env, viewer, updated));
});

comments.delete("/:id", validated("deleteComment"), requireScope("write:social"), async (c) => {
  const viewer = c.var.viewer!;
  const row = await c.env.DB.prepare("SELECT * FROM relation WHERE kind = 'comment' AND id = ?").bind(c.var.validated.params.id!).first<RelationRow>();
  if (!row) return c.json({ error: "not_found" }, 404);
  let allowed = row.author_id === viewer.personId;
  if (!allowed) {
    // Admins of the collection the comment sits on may remove it.
    const collection = await collectionOfComment(c.env, row);
    allowed = collection ? roleAtLeast(await collectionRole(c.env, viewer, collection), "admin") : false;
  }
  if (!allowed) return c.json({ error: "forbidden" }, 403);
  const replies = await c.env.DB.prepare("SELECT count(*) AS n FROM relation WHERE kind = 'comment' AND json_extract(attrs, '$.parent_id') = ?").bind(row.id).first<{ n: number }>();
  if ((replies?.n ?? 0) > 0) {
    // A tombstone holds the thread open; its likes go with its words.
    const a = attrsOf(row);
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE relation SET attrs = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify({ parent_id: a.parent_id, reply_to: a.reply_to, body: "", tombstoned: true }), nowIso(), row.id),
      c.env.DB.prepare("DELETE FROM relation WHERE kind = 'like' AND to_kind = 'relation' AND to_id = ?").bind(row.id),
    ]);
  } else {
    await c.env.DB.batch([c.env.DB.prepare("DELETE FROM relation WHERE kind = 'like' AND to_kind = 'relation' AND to_id = ?").bind(row.id), c.env.DB.prepare("DELETE FROM relation WHERE id = ?").bind(row.id)]);
  }
  return c.body(null, 204);
});

/** The item and its collection, when the viewer holds at least `needed` there. */
async function itemFor(c: Context<ApiEnv>, itemId: string, needed: Role): Promise<{ item: RelationRow; collection: CollectionRow } | Response> {
  const item = await c.env.DB.prepare("SELECT * FROM relation WHERE kind = 'member' AND id = ?").bind(itemId).first<RelationRow>();
  if (!item) return c.json({ error: "not_found" }, 404);
  const collection = await getCollection(c.env, item.from_id);
  if (!collection) return c.json({ error: "not_found" }, 404);
  const role = await collectionRole(c.env, c.var.viewer, collection);
  if (!role) return c.json({ error: "not_found" }, 404);
  if (!roleAtLeast(role, needed)) return c.json({ error: "forbidden", message: `Needs the ${needed} role` }, 403);
  return { item, collection };
}

// The old like and reaction routes, kept for one release as aliases of
// /hearts on the same rows (plans/61, decision 9).

reactions.put("/", validated("react"), requireScope("write:social"), async (c) => {
  const viewer = c.var.viewer!;
  const { item_id, emoji } = c.var.validated.body as { item_id: string; emoji: string | null };
  const read = readEmoji(emoji);
  if (!read.ok) return c.json({ error: "invalid", message: read.message }, 400);
  const r = await itemFor(c, item_id, emoji === null ? "view" : "comment");
  if (r instanceof Response) return r;
  const h = await resolveHeart(c.env, viewer, { collection: r.collection.id, target: { item: r.item.id } }, emoji === null);
  if ("status" in h) return c.json({ error: h.error }, h.status);
  if (emoji === null) await takeHeart(c.env, viewer, h);
  else await giveHeart(c.env, viewer, h, read.emoji);
  return c.body(null, 204);
});

/** Likes on an item: the heart (plans/22, plans/61). */
export const itemLikes = new Hono<ApiEnv>();

itemLikes.put("/:id/items/:item_id/like", validated("likeItem"), requireScope("write:social"), async (c) => {
  const viewer = c.var.viewer!;
  const r = await itemFor(c, c.var.validated.params.item_id!, "comment");
  if (r instanceof Response) return r;
  if (r.item.from_id !== c.var.validated.params.id) return c.json({ error: "not_found" }, 404);
  const h = await resolveHeart(c.env, viewer, { collection: r.collection.id, target: { item: r.item.id } });
  if ("status" in h) return c.json({ error: h.error }, h.status);
  await giveHeart(c.env, viewer, h, null);
  return c.body(null, 204);
});

itemLikes.delete("/:id/items/:item_id/like", validated("unlikeItem"), requireScope("write:social"), async (c) => {
  const r = await itemFor(c, c.var.validated.params.item_id!, "view");
  if (r instanceof Response) return r;
  const h = await resolveHeart(c.env, c.var.viewer!, { collection: r.collection.id, target: { item: r.item.id } }, true);
  if ("status" in h) return c.json({ error: h.error }, h.status);
  await takeHeart(c.env, c.var.viewer!, h);
  return c.body(null, 204);
});

comments.put("/:id/like", validated("likeComment"), requireScope("write:social"), async (c) => {
  const viewer = c.var.viewer!;
  const row = await c.env.DB.prepare("SELECT * FROM relation WHERE kind = 'comment' AND id = ?").bind(c.var.validated.params.id!).first<RelationRow>();
  if (!row || attrsOf(row).tombstoned) return c.json({ error: "not_found" }, 404);
  const collection = await collectionOfComment(c.env, row);
  if (collection) {
    const h = await resolveHeart(c.env, viewer, { collection: collection.id, target: { comment: row.id } });
    if ("status" in h) return c.json({ error: h.error, ...(h.message ? { message: h.message } : {}) }, h.status);
    await giveHeart(c.env, viewer, h, null);
  } else {
    // A comment on a thing on its own, seen by the author's friends: the heart stays, with no collection to log it on.
    await putHeart(c.env, viewer, { toKind: "relation", toId: row.id, attrs: {} }, null);
  }
  return c.body(null, 204);
});

comments.delete("/:id/like", validated("unlikeComment"), requireScope("write:social"), async (c) => {
  const row = await c.env.DB.prepare("SELECT * FROM relation WHERE kind = 'comment' AND id = ?").bind(c.var.validated.params.id!).first<RelationRow>();
  if (!row) return c.json({ error: "not_found" }, 404);
  await dropHeart(c.env, c.var.viewer!, { toKind: "relation", toId: row.id, attrs: {} });
  return c.body(null, 204);
});

/** The threads on a collection and its items, for GET /collections/{id}/comments. */
export async function threadsFor(env: ApiEnv["Bindings"], viewer: Viewer | null, collectionId: string, itemId?: string | null) {
  const rows = itemId
    ? await env.DB.prepare("SELECT c.* FROM relation c JOIN relation m ON m.id = c.from_id AND m.kind = 'member' WHERE c.kind = 'comment' AND c.to_kind = 'relation' AND m.from_id = ? AND m.id = ? ORDER BY c.created_at").bind(collectionId, itemId).all<RelationRow>()
    : await env.DB.prepare(
        `SELECT * FROM relation WHERE kind = 'comment' AND to_kind = 'entity' AND from_id = ?
         UNION ALL
         SELECT c.* FROM relation c JOIN relation m ON m.id = c.from_id AND m.kind = 'member' WHERE c.kind = 'comment' AND c.to_kind = 'relation' AND m.from_id = ?
         ORDER BY created_at`,
      ).bind(collectionId, collectionId).all<RelationRow>();
  const all = await serializeComments(env, viewer, rows.results);
  const collection: typeof all = [];
  const items: Record<string, typeof all> = {};
  rows.results.forEach((r, i) => {
    if (r.to_kind === "entity") collection.push(all[i]!);
    else (items[r.from_id] ??= []).push(all[i]!);
  });
  return { collection, items };
}

// The counts below cover a page of items at a time, so the ids go to D1 in
// lists under its bound-parameter cap (db/d1), one statement per list in
// one batch.

/** Rows for `ids` in IN (...) lists, `extra` other parameters bound ahead of each list. */
async function inLists<T>(env: ApiEnv["Bindings"], ids: string[], extra: unknown[], sql: (list: string) => string): Promise<T[]> {
  const stmts = chunked(ids, 1 + extra.length).map((c) => env.DB.prepare(sql(c.map(() => "?").join(", "))).bind(...extra, ...c));
  const res = await env.DB.batch<T>(stmts);
  return res.flatMap((r) => r.results);
}

/** Comments per item, for the items' summaries. */
export async function commentCounts(env: ApiEnv["Bindings"], itemIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (itemIds.length === 0) return out;
  const rows = await inLists<{ from_id: string; n: number }>(env, itemIds, [], (list) => `SELECT from_id, count(*) AS n FROM relation WHERE kind = 'comment' AND to_kind = 'relation' AND from_id IN (${list}) GROUP BY from_id`);
  for (const r of rows) out.set(r.from_id, r.n);
  return out;
}

export type { Viewer };
