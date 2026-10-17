import { Hono, type Context } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { isBlocked } from "../access/roleFor";
import { record } from "../activity/log";
import { getPersonByHandle, serializePerson, type PersonRow } from "../auth/people";
import { requireScope, type Viewer } from "../auth/viewer";
import { MARK_KINDS, marksFor, type MarkKind } from "../marks/store";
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
 * and told to them in the app and, the first time this person adds them, by
 * email with the way to add back. Blocked either way, nothing happens.
 */
export async function addFriend(env: ApiEnv["Bindings"], viewer: Viewer, them: string, ctx?: { waitUntil(p: Promise<unknown>): void }) {
  if (viewer.personId === them || (await isBlocked(env, viewer.personId, them))) return "already" as const;
  const outcome = await addToFriends(env, viewer.personId, them);
  if (outcome === "already") return outcome;
  const resourceId = await ownResource(env, viewer);
  const before = await env.DB.prepare("SELECT 1 AS x FROM activity WHERE actor_id = ? AND target_kind = 'person' AND target_id = ? AND verb IN ('friend_added', 'befriended') LIMIT 1")
    .bind(viewer.personId, them)
    .first();
  const seq = await record(env, { resourceKind: "entity", resourceId, viewer, verb: outcome === "befriended" ? "befriended" : "friend_added", targetKind: "person", targetId: them });
  await notify(env, seq, [them], viewer.personId);
  if (!before) {
    const sending = tellAdded(env, viewer.personId, them, outcome === "befriended");
    if (ctx) ctx.waitUntil(sending);
    else await sending;
  }
  return outcome;
}

/** The one email that says someone added you (plans/48), unless you turned them off. Never repeated, never a reminder. */
async function tellAdded(env: ApiEnv["Bindings"], fromId: string, toId: string, mutual: boolean): Promise<void> {
  const { resendMailer } = await import("../auth/email");
  const mailer = resendMailer(env);
  if (!mailer) return;
  const to = await env.DB.prepare(
    `SELECT a.email, p.friend_emails FROM person p JOIN auth_identity a ON a.person_id = p.id
      WHERE p.id = ? AND p.deleted_at IS NULL AND a.email IS NOT NULL ORDER BY a.created_at LIMIT 1`,
  )
    .bind(toId)
    .first<{ email: string; friend_emails: number }>();
  const from = await env.DB.prepare("SELECT handle, display_name FROM person WHERE id = ?").bind(fromId).first<{ handle: string; display_name: string }>();
  if (!to || !to.friend_emails || !from) return;
  const link = `${env.PUBLIC_ORIGIN}/@${from.handle}`;
  const what = mutual
    ? `You're friends now: you each see what the other shares with friends.`
    : `You can see what ${from.display_name} shares with friends. Add them back and they'll see yours.`;
  const off = "To stop these emails, turn them off in Settings.";
  await mailer
    .send({
      to: to.email,
      subject: `${from.display_name} added you to Friends on Menagerie`,
      text: `${from.display_name} (@${from.handle}) added you to Friends on Menagerie. ${what}\n\n${link}\n\n${off}\n`,
      html: `<p>${from.display_name} (@${from.handle}) added you to Friends on Menagerie. ${what}</p><p><a href="${link}">${link}</a></p><p style="color:#888">${off}</p>`,
    })
    .catch((err) => console.error("friend email failed", err));
}

people.post("/:handle/friend", validated("addFriend"), requireScope("write:social"), async (c) => {
  const t = await target(c);
  if (t instanceof Response) return t;
  const viewer = c.var.viewer!;
  await addFriend(c.env, viewer, t.person.id, c.executionCtx);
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
  const theirs = await c.env.DB.prepare("SELECT to_id, kind FROM relation WHERE from_id = ? AND kind IN ('want', 'done', 'own', 'like') AND visibility = 'inherit'").bind(t.person.id).all<{ to_id: string; kind: MarkKind }>();
  const theirKinds = new Map<string, MarkKind[]>();
  for (const r of theirs.results) theirKinds.set(r.to_id, [...(theirKinds.get(r.to_id) ?? []), r.kind]);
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
