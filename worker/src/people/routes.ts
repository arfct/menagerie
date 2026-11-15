import { Hono, type Context } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { isBlocked } from "../access/roleFor";
import { record } from "../activity/log";
import { getPersonByHandle, serializePerson, type PersonRow } from "../auth/people";
import { requireScope, type Viewer } from "../auth/viewer";
import { likedThings, MARK_KINDS, marksFor, type MarkKind } from "../marks/store";
import { getEntity } from "../entities/store";
import { serializeEntity } from "../entities/routes";
import { addToFriends, block, blockedSet, dropEdge, friendsOf, hasEdge, removeFromFriends } from "../social/edges";
import { notify } from "../social/notify";

// /api/people: profiles, Friends, block, search, overlap (plans/03, Graph;
// plans/48). Every write is one activity row on the actor's Saved collection,
// which is the person's own resource, so the feed and notifications see it.

export const people = new Hono<ApiEnv>();

/**
 * Where the viewer and a person stand (plans/48): whether the viewer added
 * them to Friends (`you_share`), whether they added the viewer
 * (`shares_with_you`), both (`friends`), and whether the viewer blocks them.
 */
export async function relationship(env: ApiEnv["Bindings"], viewerId: string | null, personId: string) {
  const none = { you_share: false, shares_with_you: false, friends: false, blocked: false };
  if (!viewerId || viewerId === personId) return none;
  const rows = await env.DB.prepare("SELECT from_id, to_id, kind FROM edge WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)")
    .bind(viewerId, personId, personId, viewerId)
    .all<{ from_id: string; to_id: string; kind: string }>();
  const has = (from: string, kind: string) => rows.results.some((r) => r.from_id === from && r.kind === kind);
  const youShare = has(viewerId, "friend");
  const sharesWithYou = has(personId, "friend");
  return { you_share: youShare, shares_with_you: sharesWithYou, friends: youShare && sharesWithYou, blocked: has(viewerId, "block") };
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

/**
 * Adds `them` to the viewer's Friends (plans/48): at once, one way, logged,
 * and told to them in the app. Nothing is emailed: adding someone is never
 * a message (decided 2026-10-17). Blocked either way, nothing happens.
 */
export async function addFriend(env: ApiEnv["Bindings"], viewer: Viewer, them: string) {
  if (viewer.personId === them || (await isBlocked(env, viewer.personId, them))) return "already" as const;
  const outcome = await addToFriends(env, viewer.personId, them);
  if (outcome === "already") return outcome;
  const seq = await record(env, { resourceKind: "entity", resourceId: await ownResource(env, viewer), viewer, verb: outcome === "befriended" ? "befriended" : "friend_added", targetKind: "person", targetId: them });
  await notify(env, seq, [them], viewer.personId);
  return outcome;
}

people.post("/:handle/friend", validated("addFriend"), requireScope("write:social"), async (c) => {
  const t = await target(c);
  if (t instanceof Response) return t;
  const viewer = c.var.viewer!;
  await addFriend(c.env, viewer, t.person.id);
  return c.json(await relationship(c.env, viewer.personId, t.person.id));
});

people.delete("/:handle/friend", validated("removeFriend"), requireScope("write:social"), async (c) => {
  const t = await target(c, true);
  if (t instanceof Response) return t;
  await removeFromFriends(c.env, c.var.viewer!.personId, t.person.id);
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
  // Their marks are theirs to share: overlap needs them to have added the viewer (plans/48).
  if (!(await hasEdge(c.env, t.person.id, viewer.personId, "friend"))) return c.json({ error: "forbidden", message: "Overlap is for people who share with you" }, 403);
  const { type } = c.var.validated.query as { type?: string };
  // Their marks show only if they share marks with friends, and never the ones they keep private (plans/25).
  const sharing = await c.env.DB.prepare("SELECT marks_visibility FROM person WHERE id = ?").bind(t.person.id).first<{ marks_visibility: string }>();
  if (sharing?.marks_visibility === "me") return c.json({ items: [] });
  // Their hearts count as likes only through collections the viewer can open (plans/62 decision 6).
  const [theirs, liked] = await Promise.all([
    c.env.DB.prepare("SELECT to_id, kind FROM relation WHERE from_id = ? AND kind IN ('want', 'done', 'own') AND visibility = 'inherit'").bind(t.person.id).all<{ to_id: string; kind: MarkKind }>(),
    likedThings(c.env, t.person.id, viewer.personId),
  ]);
  const theirKinds = new Map<string, MarkKind[]>();
  for (const r of theirs.results) theirKinds.set(r.to_id, [...(theirKinds.get(r.to_id) ?? []), r.kind]);
  for (const id of liked) theirKinds.set(id, [...(theirKinds.get(id) ?? []), "like"]);
  const mine = await marksFor(c.env, viewer, [...theirKinds.keys()]);
  const items = [];
  for (const [entityId, m] of mine) {
    const row = await getEntity(c.env, entityId);
    if (!row || (type && row.media_type !== type)) continue;
    const kinds = MARK_KINDS.filter((k) => Boolean(m[k]));
    if (kinds.length) items.push({ entity: await serializeEntity(c.env, row), mine: kinds, theirs: theirKinds.get(entityId)! });
  }
  return c.json({ items });
});

export { friendsOf };
