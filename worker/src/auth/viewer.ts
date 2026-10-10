import type { MiddlewareHandler } from "hono";
import type { ApiEnv } from "../api";
import { nowIso, sha256Hex } from "../db/ids";
import { FIRST_PARTY_CLIENTS } from "../oauth/firstparty";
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
  /**
   * The agent the person is acting through, as items name it (plans/37): a
   * personal token's name, or an outside OAuth client's. Null for a browser
   * session and for the product's own apps and extension, which are the
   * person acting directly.
   */
  agent?: string | null;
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
  token_name: string | null;
  person_id: string;
  scopes: string;
  expires_at: string | null;
  revoked_at: string | null;
  deleted_at: string | null;
}

export async function viewerFromBearer(db: D1Database, token: string, origin?: string): Promise<Viewer | null> {
  const id = await sha256Hex(token);
  const row = await db
    .prepare(
      `SELECT t.id, t.client_id, c.name AS client_name, t.name AS token_name, t.person_id, t.scopes, t.expires_at, t.revoked_at, p.deleted_at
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
    agent: agentOf(row, origin),
    scopes: row.scopes.split(" ").filter(Boolean) as Scope[],
    tokenId: row.id,
  };
}

/** A token's agent: its own name when personal, its client's name when the client is not one of the product's own. */
function agentOf(row: TokenRow, origin: string | undefined): string | null {
  if (row.client_id === "personal") return row.token_name?.trim() || "Personal access token";
  const own = origin && row.client_id.startsWith(`${origin}/clients/`) && FIRST_PARTY_CLIENTS.some((name) => row.client_id === `${origin}/clients/${name}.json`);
  return own ? null : row.client_name;
}

// A page render calls the API in process several times with the same
// cookie (app/lib/api.server.ts, on the internal host); the session is
// looked up once per request, keyed by its ExecutionContext, which those
// calls share. Requests from outside look up every time: nothing can reach
// the internal host from outside, and nothing outlives the request.
const viewers = new WeakMap<object, Map<string, Promise<Viewer | null>>>();

function resolveViewer(c: Parameters<MiddlewareHandler<ApiEnv>>[0], key: string, lookup: () => Promise<Viewer | null>): Promise<Viewer | null> {
  let ctx: object | undefined;
  try {
    ctx = new URL(c.req.url).hostname === "internal" ? (c.executionCtx as unknown as object) : undefined;
  } catch {
    ctx = undefined;
  }
  if (!ctx) return lookup();
  let cache = viewers.get(ctx);
  if (!cache) viewers.set(ctx, (cache = new Map()));
  let p = cache.get(key);
  if (!p) cache.set(key, (p = lookup()));
  return p;
}

/** Sets c.var.viewer from the Authorization header or the session cookie, or null. Never rejects. */
export const authenticate: MiddlewareHandler<ApiEnv> = async (c, next) => {
  let viewer: Viewer | null = null;
  const auth = c.req.header("authorization");
  const cookie = readSessionCookie(c);
  if (auth && /^Bearer\s+/i.test(auth)) {
    const token = auth.replace(/^Bearer\s+/i, "").trim();
    viewer = await resolveViewer(c, `bearer:${token}`, () => viewerFromBearer(c.env.DB, token, c.env.PUBLIC_ORIGIN));
    if (viewer?.tokenId) {
      c.executionCtx.waitUntil(
        c.env.DB.prepare("UPDATE oauth_token SET last_used_at = ? WHERE id = ?").bind(nowIso(), viewer.tokenId).run(),
      );
    }
  } else if (cookie) {
    viewer = await resolveViewer(c, `session:${cookie}`, () => viewerFromSession(c.env.DB, cookie));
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
