import { Hono } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { changeHandle, getPerson, serializePerson, type PersonRow } from "../auth/people";
import { requireScope, type Scope } from "../auth/viewer";
import { nowIso, secret, sha256Hex } from "../db/ids";
import { deleteAccount } from "./delete";
import { clearSessionCookie } from "../auth/session";
import { LIST_MEDIA_TYPE } from "../entities/types";
import { ensureInviteLink } from "../sharing/routes";
import { canSeeEntity } from "../entities/access";
import { entitiesById } from "../collections/serialize";
import { visibleThroughCollection } from "../collections/store";
import { applyMarksMany } from "../marks/apply";
import type { MarkChange } from "../marks/store";

// /api/me: the signed-in person, their profile, and their tokens. Saved,
// feed, notifications, and friends mount here in later steps.

export const me = new Hono<ApiEnv>();

me.get("/", validated("getMe"), requireScope("read"), async (c) => {
  const person = await getPerson(c.env, c.var.viewer!.personId);
  if (!person) return c.json({ error: "unauthenticated" }, 401);
  // Your own setting comes with you, and only to you.
  return c.json({ ...serializePerson(person), marks_visibility: person.marks_visibility ?? "friends", collections_sort: person.collections_sort ?? null });
});

me.patch("/", validated("updateProfile"), requireScope("write:social"), async (c) => {
  const input = c.var.validated.body as { handle?: string; display_name?: string; avatar?: string | null; bio?: string | null; marks_visibility?: "friends" | "me"; collections_sort?: "added" | "updated" | "name" | null };
  const personId = c.var.viewer!.personId;
  if (input.handle !== undefined) {
    const result = await changeHandle(c.env, personId, input.handle);
    if (result === "invalid") return c.json({ error: "invalid", message: "That handle is not allowed" }, 400);
    if (result === "taken") return c.json({ error: "conflict", message: "That handle is taken" }, 409);
  }
  const sets: string[] = [];
  const binds: unknown[] = [];
  for (const k of ["display_name", "avatar", "bio", "marks_visibility", "collections_sort"] as const) {
    if (k in input) {
      sets.push(`${k} = ?`);
      binds.push(input[k] ?? null);
    }
  }
  if (sets.length) await c.env.DB.prepare(`UPDATE person SET ${sets.join(", ")} WHERE id = ?`).bind(...binds, personId).run();
  return c.json(serializePerson((await getPerson(c.env, personId))!));
});

/** Distinct things across the collections the viewer owns, counted by kind, for the Gallery (plans/11). */
// The rail's list of the viewer's own collections: one statement, no summaries, newest change first.
// The bulk form of set_marks (plans/06, bulk tools): the same marks on many things the viewer can see.
me.put("/marks", validated("markThings"), requireScope("write:collections"), async (c) => {
  const viewer = c.var.viewer!;
  const { entity_ids, ...change } = c.var.validated.body as MarkChange & { entity_ids: string[] };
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
  // One trip: the collections, and what waits for an answer (plans/26), friend requests from anyone not blocked either way.
  const [rows, waiting] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT id, title, subtype AS kind, json_extract(body, '$.slug') AS slug, json_extract(body, '$.item_type') AS item_type,
              json_extract(body, '$.item_subtype') AS item_subtype, updated_at
         FROM entity
        WHERE media_type = ? AND owner_id = ? AND subtype <> 'saved' AND deleted_at IS NULL
        ORDER BY updated_at DESC
        LIMIT 50`,
    ).bind(LIST_MEDIA_TYPE, viewerId),
    c.env.DB.prepare(
      `SELECT count(*) AS n FROM edge r WHERE r.to_id = ? AND r.kind = 'friend_request'
          AND NOT EXISTS (SELECT 1 FROM edge b WHERE b.kind = 'block' AND ((b.from_id = r.to_id AND b.to_id = r.from_id) OR (b.from_id = r.from_id AND b.to_id = r.to_id)))`,
    ).bind(viewerId),
  ]);
  const collections = rows!.results as { id: string; title: string | null; kind: string; slug: string | null; item_type: string | null; item_subtype: string | null; updated_at: string }[];
  return c.json({ collections: collections.map((r) => ({ ...r, title: r.title ?? "Untitled" })), waiting: { friends: (waiting!.results[0] as { n: number } | undefined)?.n ?? 0 } });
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

me.get("/friends", validated("listFriends"), requireScope("read"), async (c) => {
  const me = c.var.viewer!.personId;
  const rows = await c.env.DB.prepare(
    `SELECT e.kind, e.from_id, e.to_id, p.* FROM edge e JOIN person p ON p.id = CASE WHEN e.from_id = ? THEN e.to_id ELSE e.from_id END
     WHERE (e.from_id = ? OR e.to_id = ?) AND e.kind IN ('friend', 'friend_request') AND p.deleted_at IS NULL ORDER BY p.handle`,
  )
    .bind(me, me, me)
    .all<PersonRow & { kind: string; from_id: string; to_id: string }>();
  const friends = [];
  const incoming = [];
  const outgoing = [];
  const seen = new Set<string>();
  for (const r of rows.results) {
    if (r.kind === "friend") {
      if (r.from_id === me && !seen.has(r.id)) {
        seen.add(r.id);
        friends.push(serializePerson(r));
      }
    } else if (r.to_id === me) incoming.push(serializePerson(r));
    else outgoing.push(serializePerson(r));
  }
  return c.json({ friends, incoming, outgoing });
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

// Tokens are managed from a browser session only; a token cannot mint tokens.
const sessionOnly = requireScope("share");
function isSession(c: { var: { viewer: { clientId: string } | null } }) {
  return c.var.viewer?.clientId === "session";
}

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
