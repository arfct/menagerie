import { Hono } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { roleAtLeast } from "../access/roleFor";
import { record } from "../activity/log";
import { getPerson, serializePerson } from "../auth/people";
import { requireScope, type Viewer } from "../auth/viewer";
import { collectionRole, getCollection, type RelationRow } from "../collections/store";
import { nowIso, ulid } from "../db/ids";
import { getEntity } from "../entities/store";
import { friendsOf } from "../social/edges";
import { granteesOf, notify } from "../social/notify";

// Comments and reactions (distillation, Comments). A comment on a
// collection or item needs the comment role there; a comment on an entity
// is visible to the author's friends. Threaded one level. Reactions are one
// emoji per person per item. Rate limit: 60 comments an hour per person.

export const comments = new Hono<ApiEnv>();
export const reactions = new Hono<ApiEnv>();

const COMMENTS_PER_HOUR = 60;

export interface CommentRow extends RelationRow { kind: "comment" }

export async function serializeComment(env: ApiEnv["Bindings"], r: RelationRow) {
  const attrs = JSON.parse(r.attrs ?? "{}") as { body: string; parent_id?: string; tombstoned?: boolean };
  const author = attrs.tombstoned ? null : await getPerson(env, r.author_id);
  return { id: r.id, author: author ? serializePerson(author) : null, body: attrs.tombstoned ? "" : attrs.body, parent_id: attrs.parent_id ?? null, created_at: r.created_at };
}

/** Comments on a target, oldest first, for a viewer. */
export async function commentsOn(env: ApiEnv["Bindings"], targetId: string, targetKind: "entity" | "relation"): Promise<RelationRow[]> {
  const rows = await env.DB.prepare("SELECT * FROM relation WHERE kind = 'comment' AND from_id = ? AND to_kind = ? ORDER BY created_at").bind(targetId, targetKind).all<RelationRow>();
  return rows.results;
}

async function recentComments(env: ApiEnv["Bindings"], personId: string): Promise<number> {
  const since = new Date(Date.now() - 3600_000).toISOString();
  const r = await env.DB.prepare("SELECT count(*) AS n FROM relation WHERE kind = 'comment' AND author_id = ? AND created_at > ?").bind(personId, since).first<{ n: number }>();
  return r?.n ?? 0;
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
  if (parent_id) {
    const parent = await c.env.DB.prepare("SELECT * FROM relation WHERE kind = 'comment' AND id = ? AND from_id = ?").bind(parent_id, fromId).first<RelationRow>();
    if (!parent) return c.json({ error: "not_found", message: "No such parent comment" }, 404);
    if ((JSON.parse(parent.attrs ?? "{}") as { parent_id?: string }).parent_id) return c.json({ error: "invalid", message: "Threads are one level deep" }, 400);
    notifyIds.push(parent.author_id);
  }
  const id = ulid();
  const now = nowIso();
  await c.env.DB.prepare(
    "INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, via_client_id, attrs, visibility, created_at, updated_at) VALUES (?, 'comment', ?, NULL, ?, ?, ?, ?, 'inherit', ?, ?)",
  )
    .bind(id, fromId, toKind, viewer.personId, viewer.clientId === "session" || viewer.clientId === "personal" ? null : viewer.clientId, JSON.stringify({ body, ...(parent_id ? { parent_id } : {}) }), now, now)
    .run();
  const seq = await record(c.env, { resourceKind: "entity", resourceId: collectionId ?? fromId, viewer, verb: "commented", targetKind: toKind === "relation" ? "relation" : "entity", targetId: fromId, attrs: { comment_id: id } });
  await notify(c.env, seq, notifyIds, viewer.personId);
  const row = (await c.env.DB.prepare("SELECT * FROM relation WHERE id = ?").bind(id).first<RelationRow>())!;
  return c.json(await serializeComment(c.env, row), 201);
});

comments.delete("/:id", validated("deleteComment"), requireScope("write:social"), async (c) => {
  const viewer = c.var.viewer!;
  const row = await c.env.DB.prepare("SELECT * FROM relation WHERE kind = 'comment' AND id = ?").bind(c.var.validated.params.id!).first<RelationRow>();
  if (!row) return c.json({ error: "not_found" }, 404);
  let allowed = row.author_id === viewer.personId;
  if (!allowed) {
    // Admins of the collection the comment sits on may remove it.
    const collectionId = row.to_kind === "relation" ? (await c.env.DB.prepare("SELECT from_id FROM relation WHERE id = ?").bind(row.from_id).first<{ from_id: string }>())?.from_id : row.from_id;
    const collection = collectionId ? await getCollection(c.env, collectionId) : null;
    allowed = collection ? roleAtLeast(await collectionRole(c.env, viewer, collection), "admin") : false;
  }
  if (!allowed) return c.json({ error: "forbidden" }, 403);
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM relation WHERE kind = 'comment' AND json_extract(attrs, '$.parent_id') = ?").bind(row.id),
    c.env.DB.prepare("DELETE FROM relation WHERE id = ?").bind(row.id),
  ]);
  return c.body(null, 204);
});

reactions.put("/", validated("react"), requireScope("write:social"), async (c) => {
  const viewer = c.var.viewer!;
  const { item_id, emoji } = c.var.validated.body as { item_id: string; emoji: string | null };
  const item = await c.env.DB.prepare("SELECT * FROM relation WHERE kind = 'member' AND id = ?").bind(item_id).first<RelationRow>();
  if (!item) return c.json({ error: "not_found" }, 404);
  const collection = await getCollection(c.env, item.from_id);
  if (!collection) return c.json({ error: "not_found" }, 404);
  const role = await collectionRole(c.env, viewer, collection);
  if (!role) return c.json({ error: "not_found" }, 404);
  if (!roleAtLeast(role, "comment")) return c.json({ error: "forbidden", message: "Needs the comment role" }, 403);
  const existing = await c.env.DB.prepare("SELECT id FROM relation WHERE kind = 'reaction' AND from_id = ? AND to_kind = 'relation' AND author_id = ?").bind(item.id, viewer.personId).first<{ id: string }>();
  const now = nowIso();
  if (!emoji) {
    if (existing) await c.env.DB.prepare("DELETE FROM relation WHERE id = ?").bind(existing.id).run();
    return c.body(null, 204);
  }
  if (existing) await c.env.DB.prepare("UPDATE relation SET attrs = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify({ emoji }), now, existing.id).run();
  else {
    await c.env.DB.prepare("INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, via_client_id, attrs, visibility, created_at, updated_at) VALUES (?, 'reaction', ?, NULL, 'relation', ?, ?, ?, 'inherit', ?, ?)")
      .bind(ulid(), item.id, viewer.personId, viewer.clientId === "session" || viewer.clientId === "personal" ? null : viewer.clientId, JSON.stringify({ emoji }), now, now)
      .run();
    const seq = await record(c.env, { resourceKind: "entity", resourceId: collection.id, viewer, verb: "reacted", targetKind: "relation", targetId: item.id, attrs: { emoji } });
    await notify(c.env, seq, [item.author_id], viewer.personId);
  }
  return c.body(null, 204);
});

/** Reaction counts per emoji for a set of items. */
export async function reactionsFor(env: ApiEnv["Bindings"], itemIds: string[]): Promise<Map<string, Record<string, number>>> {
  const out = new Map<string, Record<string, number>>();
  if (itemIds.length === 0) return out;
  const rows = await env.DB.prepare(`SELECT from_id, json_extract(attrs, '$.emoji') AS emoji, count(*) AS n FROM relation WHERE kind = 'reaction' AND from_id IN (${itemIds.map(() => "?").join(", ")}) GROUP BY from_id, emoji`).bind(...itemIds).all<{ from_id: string; emoji: string; n: number }>();
  for (const r of rows.results) {
    const m = out.get(r.from_id) ?? {};
    m[r.emoji] = r.n;
    out.set(r.from_id, m);
  }
  return out;
}

export type { Viewer };
