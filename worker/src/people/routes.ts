import { Hono, type Context } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { isBlocked } from "../access/roleFor";
import { record } from "../activity/log";
import { getPersonByHandle, serializePerson, type PersonRow } from "../auth/people";
import { requireScope } from "../auth/viewer";
import { statusesFor } from "../collections/store";
import { getEntity } from "../entities/store";
import { serializeEntity } from "../entities/routes";
import { LIST_MEDIA_TYPE } from "../entities/types";
import { block, blockedSet, dropEdge, friendRequest, friendsOf, hasEdge, putEdge, unfriend } from "../social/edges";
import { notify } from "../social/notify";

// /api/people: profiles, follow, friend, block, search, overlap (plans/03,
// Graph). Every write is one activity row on the actor's Saved collection,
// which is the person's own resource, so the feed and notifications see it.

export const people = new Hono<ApiEnv>();

export async function relationship(env: ApiEnv["Bindings"], viewerId: string | null, personId: string) {
  const none = { following: false, followed_by: false, friend: false, friend_requested: false, friend_request_received: false, blocked: false };
  if (!viewerId || viewerId === personId) return none;
  const rows = await env.DB.prepare("SELECT from_id, to_id, kind FROM edge WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)")
    .bind(viewerId, personId, personId, viewerId)
    .all<{ from_id: string; to_id: string; kind: string }>();
  const has = (from: string, kind: string) => rows.results.some((r) => r.from_id === from && r.kind === kind);
  return {
    following: has(viewerId, "follow"),
    followed_by: has(personId, "follow"),
    friend: has(viewerId, "friend"),
    friend_requested: has(viewerId, "friend_request"),
    friend_request_received: has(personId, "friend_request"),
    blocked: has(viewerId, "block"),
  };
}

/** The viewer's Saved id, the resource their social activity is logged on. */
async function ownResource(env: ApiEnv["Bindings"], viewer: { personId: string; clientId: string; via: string | null; scopes: ("read" | "write:collections" | "write:social" | "share")[]; tokenId: string | null }) {
  const { savedFor } = await import("../collections/store");
  return (await savedFor(env, viewer)).id;
}

type Target = { person: PersonRow } | Response;
async function target(c: Context<ApiEnv>, allowBlocked = false): Promise<Target> {
  const person = await getPersonByHandle(c.env, c.var.validated.params.handle!);
  if (!person) return c.json({ error: "not_found" }, 404);
  const viewerId = c.var.viewer?.personId ?? null;
  if (viewerId === person.id) return c.json({ error: "invalid", message: "That is you" }, 400);
  if (!allowBlocked && viewerId && (await isBlocked(c.env, viewerId, person.id))) return c.json({ error: "not_found" }, 404);
  return { person };
}

people.get("/", validated("searchPeople"), async (c) => {
  const { q } = c.var.validated.query as { q: string };
  const like = `${q.replace(/[%_\\]/g, (ch) => `\\${ch}`)}%`;
  const rows = await c.env.DB.prepare("SELECT * FROM person WHERE deleted_at IS NULL AND (handle LIKE ? ESCAPE '\\' OR display_name LIKE ? ESCAPE '\\' COLLATE NOCASE) ORDER BY handle LIMIT 20")
    .bind(like, like)
    .all<PersonRow>();
  const blocked = c.var.viewer ? await blockedSet(c.env, c.var.viewer.personId) : new Set<string>();
  return c.json({ items: rows.results.filter((p) => !blocked.has(p.id)).map(serializePerson) });
});

people.get("/:handle", validated("getPerson"), async (c) => {
  const person = await getPersonByHandle(c.env, c.var.validated.params.handle!);
  if (!person) return c.json({ error: "not_found" }, 404);
  const viewerId = c.var.viewer?.personId ?? null;
  if (viewerId && viewerId !== person.id && (await isBlocked(c.env, viewerId, person.id))) return c.json({ error: "not_found" }, 404);
  return c.json({ ...serializePerson(person), relationship: await relationship(c.env, viewerId, person.id) });
});

people.put("/:handle/follow", validated("follow"), requireScope("write:social"), async (c) => {
  const t = await target(c);
  if (t instanceof Response) return t;
  const viewer = c.var.viewer!;
  if (await putEdge(c.env, viewer.personId, t.person.id, "follow")) {
    const seq = await record(c.env, { resourceKind: "entity", resourceId: await ownResource(c.env, viewer), viewer, verb: "followed", targetKind: "person", targetId: t.person.id });
    await notify(c.env, seq, [t.person.id], viewer.personId);
  }
  return c.body(null, 204);
});

people.delete("/:handle/follow", validated("unfollow"), requireScope("write:social"), async (c) => {
  const t = await target(c, true);
  if (t instanceof Response) return t;
  await dropEdge(c.env, c.var.viewer!.personId, t.person.id, "follow");
  return c.body(null, 204);
});

people.post("/:handle/friend", validated("friendRequest"), requireScope("write:social"), async (c) => {
  const t = await target(c);
  if (t instanceof Response) return t;
  const viewer = c.var.viewer!;
  const outcome = await friendRequest(c.env, viewer.personId, t.person.id);
  if (outcome === "requested" || outcome === "accepted") {
    const seq = await record(c.env, { resourceKind: "entity", resourceId: await ownResource(c.env, viewer), viewer, verb: outcome === "requested" ? "friend_requested" : "befriended", targetKind: "person", targetId: t.person.id });
    await notify(c.env, seq, [t.person.id], viewer.personId);
  }
  return c.json(await relationship(c.env, viewer.personId, t.person.id));
});

people.delete("/:handle/friend", validated("unfriend"), requireScope("write:social"), async (c) => {
  const t = await target(c, true);
  if (t instanceof Response) return t;
  await unfriend(c.env, c.var.viewer!.personId, t.person.id);
  return c.body(null, 204);
});

people.put("/:handle/block", validated("block"), requireScope("write:social"), async (c) => {
  const t = await target(c, true);
  if (t instanceof Response) return t;
  await block(c.env, c.var.viewer!.personId, t.person.id);
  return c.body(null, 204);
});

people.delete("/:handle/block", validated("unblock"), requireScope("write:social"), async (c) => {
  const t = await target(c, true);
  if (t instanceof Response) return t;
  await dropEdge(c.env, c.var.viewer!.personId, t.person.id, "block");
  return c.body(null, 204);
});

people.get("/:handle/overlap", validated("overlap"), requireScope("read"), async (c) => {
  const t = await target(c);
  if (t instanceof Response) return t;
  const viewer = c.var.viewer!;
  if (!(await hasEdge(c.env, viewer.personId, t.person.id, "friend"))) return c.json({ error: "forbidden", message: "Overlap is for friends" }, 403);
  const { type } = c.var.validated.query as { type?: string };
  const saved = await c.env.DB.prepare("SELECT id FROM entity WHERE media_type = ? AND subtype = 'saved' AND owner_id = ?").bind(LIST_MEDIA_TYPE, t.person.id).first<{ id: string }>();
  if (!saved) return c.json({ items: [] });
  const theirs = await c.env.DB.prepare("SELECT to_id, attrs FROM relation WHERE kind = 'status' AND from_id = ?").bind(saved.id).all<{ to_id: string; attrs: string }>();
  const theirStatus = new Map(theirs.results.map((r) => [r.to_id, (JSON.parse(r.attrs) as { status: string }).status]));
  const mine = await statusesFor(c.env, viewer, [...theirStatus.keys()]);
  const items = [];
  for (const [entityId, s] of mine) {
    const row = await getEntity(c.env, entityId);
    if (!row || (type && row.media_type !== type)) continue;
    items.push({ entity: await serializeEntity(c.env, row), mine: s, theirs: theirStatus.get(entityId)! });
  }
  return c.json({ items });
});

export { friendsOf };
