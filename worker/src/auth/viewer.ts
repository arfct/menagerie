import type { MiddlewareHandler } from "hono";
import type { ApiEnv } from "../api";
import { nowIso, sha256Hex } from "../db/ids";
import { readSessionCookie, viewerFromSession } from "./session";

// Who is asking. Set by authenticate() from a bearer token (personal or
// OAuth) or, from step 4, a session cookie. roleFor takes the person from
// here and nothing else, so an agent sees what its person sees (plans/03).

export type Scope = "read" | "write:collections" | "write:social" | "share";

export interface Viewer {
  personId: string;
  /** oauth_client.id; "personal" for tokens made in settings; "session" for cookies. */
  clientId: string;
  /** Client name for the activity log's "via", null for the person's own session. */
  via: string | null;
  scopes: Scope[];
  tokenId: string | null;
}

declare module "hono" {
  interface ContextVariableMap {
    viewer: Viewer | null;
  }
}

export interface TokenRow {
  id: string;
  client_id: string;
  client_name: string;
  person_id: string;
  scopes: string;
  expires_at: string | null;
  revoked_at: string | null;
  deleted_at: string | null;
}

export async function viewerFromBearer(db: D1Database, token: string): Promise<Viewer | null> {
  const id = await sha256Hex(token);
  const row = await db
    .prepare(
      `SELECT t.id, t.client_id, c.name AS client_name, t.person_id, t.scopes, t.expires_at, t.revoked_at, p.deleted_at
       FROM oauth_token t JOIN oauth_client c ON c.id = t.client_id JOIN person p ON p.id = t.person_id
       WHERE t.id = ?`,
    )
    .bind(id)
    .first<TokenRow>();
  if (!row || row.revoked_at || row.deleted_at) return null;
  if (row.expires_at && row.expires_at <= nowIso()) return null;
  return {
    personId: row.person_id,
    clientId: row.client_id,
    via: row.client_id === "personal" ? null : row.client_name,
    scopes: row.scopes.split(" ").filter(Boolean) as Scope[],
    tokenId: row.id,
  };
}

/** Sets c.var.viewer from the Authorization header or the session cookie, or null. Never rejects. */
export const authenticate: MiddlewareHandler<ApiEnv> = async (c, next) => {
  let viewer: Viewer | null = null;
  const auth = c.req.header("authorization");
  const cookie = readSessionCookie(c);
  if (auth && /^Bearer\s+/i.test(auth)) {
    viewer = await viewerFromBearer(c.env.DB, auth.replace(/^Bearer\s+/i, "").trim());
    if (viewer?.tokenId) {
      c.executionCtx.waitUntil(
        c.env.DB.prepare("UPDATE oauth_token SET last_used_at = ? WHERE id = ?").bind(nowIso(), viewer.tokenId).run(),
      );
    }
  } else if (cookie) {
    viewer = await viewerFromSession(c.env.DB, cookie);
  }
  c.set("viewer", viewer);
  await next();
};

/** 401 without a viewer; 403 when the token lacks the scope. Sessions hold every scope. */
export function requireScope(scope: Scope): MiddlewareHandler<ApiEnv> {
  return async (c, next) => {
    const viewer = c.var.viewer;
    if (!viewer) return c.json({ error: "unauthenticated" }, 401);
    if (viewer.clientId !== "session" && !viewer.scopes.includes(scope)) {
      return c.json({ error: "forbidden", message: `Token lacks scope ${scope}` }, 403);
    }
    await next();
  };
}
