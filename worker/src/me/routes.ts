import { Hono } from "hono";
import type { ApiEnv } from "../api";
import { changesSince } from "../activity/changes";
import { validated } from "../api/spec";
import { changeHandle, getPerson, serializePerson, type PersonRow } from "../auth/people";
import { requireScope, type Scope } from "../auth/viewer";
import { nowIso, secret, sha256Hex, ulid } from "../db/ids";
import { deleteAccount } from "./delete";
import { clearSessionCookie } from "../auth/session";
import { LIST_MEDIA_TYPE } from "../entities/types";
import { NEEDS_ATTENTION } from "../social/notify";
import { ensureInviteLink } from "../sharing/routes";
import { canSeeEntity } from "../entities/access";
import { entitiesById } from "../collections/serialize";
import { visibleThroughCollection } from "../collections/store";
import { applyMarksMany } from "../marks/apply";
import type { MarkChange } from "../marks/store";

// /api/me: the signed-in person, their profile, and their tokens. Saved,
// feed, notifications, and friends mount here in later steps.

export const me = new Hono<ApiEnv>();

// Tokens and sign-in addresses are managed from a signed-in browser, never by an agent.
const sessionOnly = requireScope("share");
function isSession(c: { var: { viewer: { clientId: string } | null } }) {
  return c.var.viewer?.clientId === "session";
}

me.get("/", validated("getMe"), requireScope("read"), async (c) => {
  const person = await getPerson(c.env, c.var.viewer!.personId);
  if (!person) return c.json({ error: "unauthenticated" }, 401);
  // Your own setting comes with you, and only to you.
  return c.json({
    ...serializePerson(person),
    marks_visibility: person.marks_visibility ?? "friends",
    collections_sort: person.collections_sort ?? null,
    default_visibility: person.default_visibility ?? "private",
    seen: seenOf(person),
  });
});

/** The one-time lines a person has seen (#127, #128); a column unreadable as a list reads as none. */
function seenOf(person: Pick<PersonRow, "seen">): string[] {
  try {
    const list = JSON.parse(person.seen ?? "[]") as unknown;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** Records a one-time line or card as seen; seeing it again changes nothing. */
me.post("/seen", validated("markSeen"), requireScope("read"), async (c) => {
  const { line } = c.var.validated.body as { line: string };
  const personId = c.var.viewer!.personId;
  // One statement, so two tabs marking different lines at once both keep theirs.
  await c.env.DB.prepare(
    `UPDATE person SET seen = json_insert(seen, '$[#]', ?)
      WHERE id = ? AND NOT EXISTS (SELECT 1 FROM json_each(person.seen) WHERE value = ?)`,
  )
    .bind(line, personId, line)
    .run();
  const person = await getPerson(c.env, personId);
  return c.json({ seen: person ? seenOf(person) : [] });
});

me.patch("/", validated("updateProfile"), requireScope("write:social"), async (c) => {
  const input = c.var.validated.body as {
    handle?: string; display_name?: string; avatar?: string | null; bio?: string | null; marks_visibility?: "friends" | "me";
    collections_sort?: "added" | "updated" | "name" | null; default_visibility?: "private" | "friends"; share_emails?: boolean;
  };
  const personId = c.var.viewer!.personId;
  if (input.handle !== undefined) {
    const result = await changeHandle(c.env, personId, input.handle);
    if (result === "invalid") return c.json({ error: "invalid", message: "That handle is not allowed" }, 400);
    if (result === "taken") return c.json({ error: "conflict", message: "That handle is taken" }, 409);
  }
  const sets: string[] = [];
  const binds: unknown[] = [];
  for (const k of ["display_name", "avatar", "bio", "marks_visibility", "collections_sort", "default_visibility"] as const) {
    if (k in input) {
      sets.push(`${k} = ?`);
      binds.push(input[k] ?? null);
    }
  }
  if (sets.length) await c.env.DB.prepare(`UPDATE person SET ${sets.join(", ")} WHERE id = ?`).bind(...binds, personId).run();
  if (input.share_emails !== undefined) {
    // One switch for every address on the account, the same list the emails' unsubscribe links write.
    const { setUnsubscribed } = await import("../email/unsubscribe");
    const addresses = (await c.env.DB.prepare("SELECT DISTINCT lower(email) AS email FROM auth_identity WHERE person_id = ? AND email IS NOT NULL").bind(personId).all<{ email: string }>()).results;
    for (const a of addresses) await setUnsubscribed(c.env, a.email, !input.share_emails);
  }
  return c.json(serializePerson((await getPerson(c.env, personId))!));
});

/** Distinct things across the collections the viewer owns, counted by kind, for the Gallery (plans/11). */
// The rail's list of the viewer's own collections: one statement, no summaries, newest change first.
// The bulk form of set_marks (plans/06, bulk tools): the same marks on many things the viewer can see.
me.put("/marks", validated("markThings"), requireScope("write:collections"), async (c) => {
  const viewer = c.var.viewer!;
  const { entity_ids, ...change } = c.var.validated.body as MarkChange & { entity_ids: string[] };
  // A like is a heart, given on an item in a collection (plans/62 decision 6): this takes none.
  if ("like" in change) return c.json({ error: "invalid", message: "mark_things takes no like: a heart is given on an item in a collection, with heart (PUT /hearts)" }, 400);
  const rows = await entitiesById(c.env, entity_ids);
  const visible: string[] = [];
  const skipped: string[] = [];
  for (const id of entity_ids) {
    const row = rows.get(id);
    if (row && !row.deleted_at && (await canSeeEntity(viewer, row, (v, eid) => visibleThroughCollection(c.env, v, eid)))) visible.push(id);
    else skipped.push(id);
  }
  const marked = visible.length ? await applyMarksMany(c.env, viewer, visible, change) : 0;
  return c.json({ marked, skipped });
});

me.post("/friend-link", validated("createFriendLink"), requireScope("write:social"), async (c) => {
  const viewer = c.var.viewer!;
  const { regenerate } = (c.var.validated.body ?? {}) as { regenerate?: boolean };
  const token = await ensureInviteLink(c.env, viewer.personId, { kind: "person", id: viewer.personId }, "friend", Boolean(regenerate));
  // The link is the person's profile, so whoever opens it sees who is asking before they answer (plans/26).
  const person = await getPerson(c.env, viewer.personId);
  return c.json({ url: `${c.env.PUBLIC_ORIGIN}/@${person!.handle}?friend=${token}` });
});

me.get("/nav", validated("getNav"), requireScope("read"), async (c) => {
  const viewerId = c.var.viewer!.personId;
  // One trip: the collections, what's new on Sharing, and what the bell holds unread.
  const [rows, waiting, inbox] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT id, title, subtype AS kind, json_extract(body, '$.slug') AS slug, json_extract(body, '$.item_type') AS item_type,
              json_extract(body, '$.item_subtype') AS item_subtype, updated_at
         FROM entity
        WHERE media_type = ? AND owner_id = ? AND subtype <> 'saved' AND deleted_at IS NULL
        ORDER BY updated_at DESC
        LIMIT 50`,
    ).bind(LIST_MEDIA_TYPE, viewerId),
    // New on Sharing (plans/48): people who added the viewer since they last looked, whom they haven't added, not blocked either way.
    c.env.DB.prepare(
      `SELECT count(*) AS n FROM edge r JOIN person me ON me.id = r.to_id WHERE r.to_id = ?1 AND r.kind = 'friend'
          AND r.created_at > coalesce(me.sharing_seen_at, '')
          AND NOT EXISTS (SELECT 1 FROM edge y WHERE y.kind = 'friend' AND y.from_id = ?1 AND y.to_id = r.from_id)
          AND NOT EXISTS (SELECT 1 FROM edge b WHERE b.kind = 'block' AND ((b.from_id = r.to_id AND b.to_id = r.from_id) OR (b.from_id = r.from_id AND b.to_id = r.to_id)))`,
    ).bind(viewerId),
    // The bell (plans/49): unread notifications that ask for attention.
    c.env.DB.prepare(`SELECT count(*) AS n FROM notification n JOIN activity a ON a.seq = n.activity_seq WHERE n.person_id = ? AND n.read_at IS NULL AND ${NEEDS_ATTENTION}`).bind(viewerId),
  ]);
  const collections = rows!.results as { id: string; title: string | null; kind: string; slug: string | null; item_type: string | null; item_subtype: string | null; updated_at: string }[];
  return c.json({ collections: collections.map((r) => ({ ...r, title: r.title ?? "Untitled" })), waiting: { friends: (waiting!.results[0] as { n: number } | undefined)?.n ?? 0, inbox: (inbox!.results[0] as { n: number } | undefined)?.n ?? 0 } });
});

me.get("/changes", validated("listChanges"), requireScope("read"), async (c) => {
  const { cursor, limit } = c.var.validated.query as { cursor?: string; limit?: number };
  return c.json(await changesSince(c.env, c.var.viewer!, cursor === undefined ? null : Number(cursor), limit ?? 200));
});

me.get("/types", validated("getTypes"), requireScope("read"), async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT e.media_type, e.subtype, count(DISTINCT e.id) AS count
       FROM relation r
       JOIN entity col ON col.id = r.from_id
       JOIN entity e ON e.id = r.to_id
      WHERE r.kind = 'member' AND col.owner_id = ? AND col.media_type = ? AND col.deleted_at IS NULL AND e.deleted_at IS NULL
      GROUP BY e.media_type, e.subtype
      ORDER BY count DESC`,
  )
    .bind(c.var.viewer!.personId, LIST_MEDIA_TYPE)
    .all<{ media_type: string; subtype: string | null; count: number }>();
  return c.json({ types: rows.results });
});

// ---------------------------------------------------------------- friend invites by email (plans/44)

const INVITES_PER_HOUR = 20;
// A pending add by email waits until its address connects, however long that takes.
const PENDING_FOREVER = "9999-12-31T00:00:00.000Z";

me.post("/friend-invites", validated("inviteFriend"), requireScope("write:social"), async (c) => {
  const viewer = c.var.viewer!;
  const { email } = c.var.validated.body as { email: string };
  const addr = email.trim().toLowerCase();
  const { personWithEmail, newInviteToken } = await import("../sharing/emailInvites");
  // An address already on an account, first or added later, is that person added to Friends now (plans/48).
  const known = await personWithEmail(c.env, addr);
  if (known) {
    if (known.id === viewer.personId) return c.json({ error: "invalid", message: "That is you" }, 400);
    const { addFriend, relationship } = await import("../people/routes");
    await addFriend(c.env, viewer, known.id);
    return c.json({ kind: "added", person: { ...serializePerson(known), relationship: await relationship(c.env, viewer.personId, known.id) } }, 200);
  }
  // Any other address waits, and nothing is sent (decided 2026-10-17): it resolves into an add when the
  // address joins or is added to an account (claimPendingInvites). Email is only for inviting people to see things.
  const since = new Date(Date.now() - 3600_000).toISOString();
  const recent = await c.env.DB.prepare(
    "SELECT (SELECT count(*) FROM friend_invite WHERE invited_by = ?1 AND created_at > ?2) + (SELECT count(*) FROM pending_grant WHERE invited_by = ?1 AND created_at > ?2) AS n",
  )
    .bind(viewer.personId, since)
    .first<{ n: number }>();
  if ((recent?.n ?? 0) >= INVITES_PER_HOUR) return c.json({ error: "rate_limited" }, 429);
  const open = await c.env.DB.prepare("SELECT id FROM friend_invite WHERE invited_by = ? AND email = ? AND claimed_at IS NULL").bind(viewer.personId, addr).first();
  if (open) return c.json({ error: "conflict", message: "That address is already waiting in your Friends" }, 409);
  const id = ulid();
  const now = nowIso();
  // The row's token is never sent; it keeps the table's shape for invites made before.
  const { hash } = await newInviteToken(now);
  await c.env.DB.prepare("INSERT INTO friend_invite (id, email, invited_by, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)").bind(id, addr, viewer.personId, hash, now, PENDING_FOREVER).run();
  return c.json({ kind: "invite", invite: { id, email: addr, created_at: now, expires_at: PENDING_FOREVER } }, 201);
});

/** The addresses the person added that haven't connected yet: theirs to see, as they typed them. */
me.get("/friend-invites", validated("listFriendInvites"), requireScope("read"), async (c) => {
  const rows = await c.env.DB.prepare("SELECT id, email, created_at, expires_at FROM friend_invite WHERE invited_by = ? AND claimed_at IS NULL ORDER BY created_at DESC")
    .bind(c.var.viewer!.personId)
    .all();
  return c.json({ invites: rows.results });
});

me.delete("/friend-invites/:invite_id", validated("withdrawFriendInvite"), requireScope("write:social"), async (c) => {
  const res = await c.env.DB.prepare("DELETE FROM friend_invite WHERE id = ? AND invited_by = ? AND claimed_at IS NULL").bind(c.req.param("invite_id"), c.var.viewer!.personId).run();
  return res.meta.changes ? c.body(null, 204) : c.json({ error: "not_found" }, 404);
});

/**
 * Who invited the person, for the welcome page (plans/45): the senders of the
 * email invites they accepted or claimed by signing up in the last week, newest
 * first, with where each stands with them. Read from the invites themselves,
 * so a link cannot put a stranger here.
 */
me.get("/invited-by", validated("listInvitedBy"), requireScope("read"), async (c) => {
  const personId = c.var.viewer!.personId;
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const rows = await c.env.DB.prepare(
    `SELECT invited_by, claimed_at, 'collection' AS via, resource_id FROM pending_grant WHERE claimed_by = ?1 AND claimed_at > ?2
     UNION ALL SELECT invited_by, claimed_at, 'friend' AS via, NULL FROM friend_invite WHERE claimed_by = ?1 AND claimed_at > ?2
     ORDER BY claimed_at DESC`,
  )
    .bind(personId, since)
    .all<{ invited_by: string; claimed_at: string; via: "collection" | "friend"; resource_id: string | null }>();
  const { relationship } = await import("../people/routes");
  const { isBlocked } = await import("../access/roleFor");
  const seen = new Set<string>();
  const people = [];
  for (const r of rows.results) {
    if (r.invited_by === personId || seen.has(r.invited_by)) continue;
    seen.add(r.invited_by);
    const p = await getPerson(c.env, r.invited_by);
    if (!p || p.deleted_at || (await isBlocked(c.env, p.id, personId))) continue;
    people.push({ ...serializePerson(p), relationship: await relationship(c.env, personId, p.id), via: r.via });
  }
  return c.json({ people });
});

// ---------------------------------------------------------------- email addresses (plans/44)

type IdentityRow = { provider: "google" | "apple" | "email"; email: string | null };

/**
 * The person's addresses, each with how it signs in. An address that only
 * email sign-in uses, such as one an accepted invite added, can be removed;
 * one Google or Apple carries goes with that sign-in, and the last way in
 * stays.
 */
async function emailsOf(env: ApiEnv["Bindings"], personId: string) {
  const rows = (await env.DB.prepare("SELECT provider, email FROM auth_identity WHERE person_id = ? ORDER BY created_at").bind(personId).all<IdentityRow>()).results;
  const byAddress = new Map<string, Set<IdentityRow["provider"]>>();
  for (const r of rows) {
    if (!r.email) continue;
    const key = r.email.toLowerCase();
    byAddress.set(key, (byAddress.get(key) ?? new Set()).add(r.provider));
  }
  return [...byAddress].map(([email, providers]) => {
    const emailOnly = [...providers].every((p) => p === "email");
    const others = rows.filter((r) => r.email?.toLowerCase() !== email).length;
    return { email, sign_in: [...providers].sort(), removable: emailOnly && others > 0 };
  });
}

me.get("/emails", validated("listEmails"), sessionOnly, async (c) => {
  if (!isSession(c)) return c.json({ error: "forbidden", message: "Manage email addresses from a signed-in browser" }, 403);
  const { personUnsubscribed } = await import("../email/unsubscribe");
  // Whether shares are also emailed comes with the addresses they'd go to (Settings reads both).
  return c.json({ emails: await emailsOf(c.env, c.var.viewer!.personId), share_emails: !(await personUnsubscribed(c.env, c.var.viewer!.personId)) });
});

me.delete("/emails/:email", validated("removeEmail"), sessionOnly, async (c) => {
  if (!isSession(c)) return c.json({ error: "forbidden", message: "Manage email addresses from a signed-in browser" }, 403);
  const personId = c.var.viewer!.personId;
  const addr = decodeURIComponent(c.req.param("email")).trim().toLowerCase();
  const entry = (await emailsOf(c.env, personId)).find((e) => e.email === addr);
  if (!entry) return c.json({ error: "not_found" }, 404);
  if (!entry.removable) {
    return c.json({ error: "invalid", message: entry.sign_in.some((p) => p !== "email") ? "This address comes with a Google or Apple sign-in" : "This is your only way to sign in" }, 400);
  }
  await c.env.DB.prepare("DELETE FROM auth_identity WHERE person_id = ? AND provider = 'email' AND lower(email) = ?").bind(personId, addr).run();
  return c.body(null, 204);
});

/**
 * The person's Friends and who shares with them (plans/48): `friends` are the
 * people they added, each marked `mutual` when that person added them too;
 * `shares_with_you` are people who added them whom they haven't added, newest
 * first, each marked `new` when added since they last looked (`POST
 * /me/friends/seen`). Blocked people, either way, are left out.
 */
me.get("/friends", validated("listFriends"), requireScope("read"), async (c) => {
  const me = c.var.viewer!.personId;
  const [rows, mine] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT e.from_id, e.created_at AS added_at, p.* FROM edge e JOIN person p ON p.id = CASE WHEN e.from_id = ?1 THEN e.to_id ELSE e.from_id END
        WHERE (e.from_id = ?1 OR e.to_id = ?1) AND e.kind = 'friend' AND p.deleted_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM edge b WHERE b.kind = 'block' AND ((b.from_id = ?1 AND b.to_id = p.id) OR (b.from_id = p.id AND b.to_id = ?1)))
        ORDER BY p.handle`,
    ).bind(me),
    c.env.DB.prepare("SELECT sharing_seen_at FROM person WHERE id = ?").bind(me),
  ]);
  const seenAt = (mine!.results[0] as { sharing_seen_at: string | null } | undefined)?.sharing_seen_at ?? "";
  const people = rows!.results as (PersonRow & { from_id: string; added_at: string })[];
  const theirs = new Map(people.filter((r) => r.from_id !== me).map((r) => [r.id, r]));
  const yours = people.filter((r) => r.from_id === me);
  const added = new Set(yours.map((r) => r.id));
  const friends = yours.map((r) => ({ ...serializePerson(r), mutual: theirs.has(r.id) }));
  const sharesWithYou = [...theirs.values()]
    .filter((r) => !added.has(r.id))
    .sort((a, b) => b.added_at.localeCompare(a.added_at))
    .map((r) => ({ ...serializePerson(r), added_at: r.added_at, new: r.added_at > seenAt }));
  return c.json({ friends, shares_with_you: sharesWithYou });
});

/** Marks who shares with the person as seen, so Sharing's count clears. */
me.post("/friends/seen", validated("markSharingSeen"), requireScope("read"), async (c) => {
  await c.env.DB.prepare("UPDATE person SET sharing_seen_at = ? WHERE id = ?").bind(nowIso(), c.var.viewer!.personId).run();
  return c.body(null, 204);
});

/**
 * People the person already shares a collection with, either way, who aren't
 * in their Friends (plans/48): offered on Sharing with Add to Friends. Not
 * suggestions of strangers; only people already in a collection with them.
 */
me.get("/known", validated("listKnownPeople"), requireScope("read"), async (c) => {
  const me = c.var.viewer!.personId;
  const rows = await c.env.DB.prepare(
    `SELECT DISTINCT p.* FROM person p
      WHERE p.deleted_at IS NULL AND p.id <> ?1
        AND (p.id IN (SELECT g.principal_id FROM access_grant g JOIN entity e ON e.id = g.resource_id WHERE g.resource_kind = 'entity' AND g.principal_kind = 'person' AND e.owner_id = ?1 AND e.deleted_at IS NULL)
          OR p.id IN (SELECT e.owner_id FROM access_grant g JOIN entity e ON e.id = g.resource_id WHERE g.resource_kind = 'entity' AND g.principal_kind = 'person' AND g.principal_id = ?1 AND e.deleted_at IS NULL))
        AND NOT EXISTS (SELECT 1 FROM edge f WHERE f.kind = 'friend' AND f.from_id = ?1 AND f.to_id = p.id)
        AND NOT EXISTS (SELECT 1 FROM edge b WHERE b.kind = 'block' AND ((b.from_id = ?1 AND b.to_id = p.id) OR (b.from_id = p.id AND b.to_id = ?1)))
      ORDER BY p.display_name LIMIT 24`,
  )
    .bind(me)
    .all<PersonRow>();
  return c.json({ people: rows.results.map(serializePerson) });
});

me.delete("/", validated("deleteAccount"), requireScope("share"), async (c) => {
  const viewer = c.var.viewer!;
  if (viewer.clientId !== "session") return c.json({ error: "forbidden", message: "Delete your account from a signed-in browser" }, 403);
  await deleteAccount(c.env, viewer.personId);
  clearSessionCookie(c);
  return c.body(null, 204);
});

interface TokenRow {
  id: string;
  client_id: string;
  client_name: string;
  name: string | null;
  scopes: string;
  created_at: string;
  last_used_at: string | null;
  expires_at: string | null;
}

const serializeToken = (t: TokenRow) => ({
  id: t.id,
  client_id: t.client_id,
  client_name: t.client_name,
  name: t.name,
  scopes: t.scopes.split(" ").filter(Boolean),
  created_at: t.created_at,
  last_used_at: t.last_used_at,
  expires_at: t.expires_at,
});

// A token cannot mint tokens.
me.get("/tokens", validated("listTokens"), sessionOnly, async (c) => {
  if (!isSession(c)) return c.json({ error: "forbidden", message: "Manage tokens from a signed-in browser" }, 403);
  const rows = await c.env.DB.prepare(
    `SELECT t.id, t.client_id, c.name AS client_name, t.name, t.scopes, t.created_at, t.last_used_at, t.expires_at
     FROM oauth_token t JOIN oauth_client c ON c.id = t.client_id
     WHERE t.person_id = ? AND t.revoked_at IS NULL ORDER BY t.created_at DESC`,
  )
    .bind(c.var.viewer!.personId)
    .all<TokenRow>();
  return c.json({ items: rows.results.map(serializeToken) });
});

me.post("/tokens", validated("createToken"), sessionOnly, async (c) => {
  if (!isSession(c)) return c.json({ error: "forbidden", message: "Manage tokens from a signed-in browser" }, 403);
  const { name, scopes } = c.var.validated.body as { name: string; scopes: Scope[] };
  const value = `mfyi_${secret(32)}`;
  const id = await sha256Hex(value);
  const now = nowIso();
  await c.env.DB.prepare("INSERT INTO oauth_token (id, client_id, person_id, scopes, name, created_at) VALUES (?, 'personal', ?, ?, ?, ?)")
    .bind(id, c.var.viewer!.personId, scopes.join(" "), name, now)
    .run();
  return c.json(
    { id, client_id: "personal", client_name: "Personal access token", name, scopes, created_at: now, last_used_at: null, expires_at: null, secret: value },
    201,
  );
});

me.delete("/tokens/:id", validated("revokeToken"), sessionOnly, async (c) => {
  if (!isSession(c)) return c.json({ error: "forbidden", message: "Manage tokens from a signed-in browser" }, 403);
  const id = c.var.validated.params.id!;
  const personId = c.var.viewer!.personId;
  const now = nowIso();
  // The id may be a token id or a client id; the latter revokes every token of that client.
  const r = await c.env.DB.prepare("UPDATE oauth_token SET revoked_at = ? WHERE person_id = ? AND revoked_at IS NULL AND (id = ? OR client_id = ?)")
    .bind(now, personId, id, id)
    .run();
  return r.meta.changes ? c.body(null, 204) : c.json({ error: "not_found" }, 404);
});
