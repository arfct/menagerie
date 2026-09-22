import { Hono } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { changeHandle, getPerson, serializePerson } from "../auth/people";
import { requireScope, type Scope } from "../auth/viewer";
import { nowIso, secret, sha256Hex } from "../db/ids";

// /api/me: the signed-in person, their profile, and their tokens. Saved,
// feed, notifications, and friends mount here in later steps.

export const me = new Hono<ApiEnv>();

me.get("/", validated("getMe"), requireScope("read"), async (c) => {
  const person = await getPerson(c.env, c.var.viewer!.personId);
  if (!person) return c.json({ error: "unauthenticated" }, 401);
  return c.json(serializePerson(person));
});

me.patch("/", validated("updateProfile"), requireScope("write:social"), async (c) => {
  const input = c.var.validated.body as { handle?: string; display_name?: string; avatar?: string | null; bio?: string | null };
  const personId = c.var.viewer!.personId;
  if (input.handle !== undefined) {
    const result = await changeHandle(c.env, personId, input.handle);
    if (result === "invalid") return c.json({ error: "invalid", message: "That handle is not allowed" }, 400);
    if (result === "taken") return c.json({ error: "conflict", message: "That handle is taken" }, 409);
  }
  const sets: string[] = [];
  const binds: unknown[] = [];
  for (const k of ["display_name", "avatar", "bio"] as const) {
    if (k in input) {
      sets.push(`${k} = ?`);
      binds.push(input[k] ?? null);
    }
  }
  if (sets.length) await c.env.DB.prepare(`UPDATE person SET ${sets.join(", ")} WHERE id = ?`).bind(...binds, personId).run();
  return c.json(serializePerson((await getPerson(c.env, personId))!));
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
  const value = `cfyi_${secret(32)}`;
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
