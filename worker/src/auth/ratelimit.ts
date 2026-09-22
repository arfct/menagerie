import { DurableObject } from "cloudflare:workers";
import type { MiddlewareHandler } from "hono";
import type { ApiEnv } from "../api";

// TokenRateLimiter (plans/02, Durable Objects): a sliding window per token
// on writes and MCP calls, not public reads. Stricter for agent tokens than
// for browser sessions; bulk tools are the path past it (plans/06, Control).

export const LIMITS = {
  /** Writes per minute through an OAuth or personal token. */
  tokenWrites: 120,
  /** Writes per minute from a browser session. */
  sessionWrites: 600,
  /** MCP calls per minute per token. */
  mcpCalls: 300,
};

export class TokenRateLimiter extends DurableObject {
  private hits = new Map<string, number[]>();

  async fetch(request: Request): Promise<Response> {
    const { key, limit, windowMs } = (await request.json()) as { key: string; limit: number; windowMs: number };
    const now = Date.now();
    const list = (this.hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (list.length >= limit) {
      this.hits.set(key, list);
      return Response.json({ allowed: false, remaining: 0, retryAfterMs: windowMs - (now - list[0]!) });
    }
    list.push(now);
    this.hits.set(key, list);
    return Response.json({ allowed: true, remaining: limit - list.length });
  }
}

export interface RateResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs?: number;
}

/** Limits multiply by RATE_LIMIT_SCALE (default 1); tests raise it, production leaves it. */
export function scaled(env: ApiEnv["Bindings"], limit: number): number {
  const n = Number(env.RATE_LIMIT_SCALE ?? "1");
  return Number.isFinite(n) && n > 0 ? Math.round(limit * n) : limit;
}

export async function hit(env: ApiEnv["Bindings"], key: string, limit: number, windowMs = 60_000): Promise<RateResult> {
  limit = scaled(env, limit);
  if (!env.RATE_LIMITER) return { allowed: true, remaining: limit };
  const stub = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName(key));
  const res = await stub.fetch("https://limiter/hit", { method: "POST", body: JSON.stringify({ key, limit, windowMs }) });
  return (await res.json()) as RateResult;
}

/** Applies the write limit to non-GET API requests from a known viewer. */
export const rateLimitWrites: MiddlewareHandler<ApiEnv> = async (c, next) => {
  const viewer = c.var.viewer;
  if (!viewer || c.req.method === "GET" || c.req.method === "HEAD" || c.req.method === "OPTIONS") return next();
  const isSession = viewer.clientId === "session";
  const key = isSession ? `session:${viewer.personId}` : `token:${viewer.tokenId}`;
  const r = await hit(c.env, key, isSession ? LIMITS.sessionWrites : LIMITS.tokenWrites);
  c.header("X-RateLimit-Remaining", String(r.remaining));
  if (!r.allowed) {
    c.header("Retry-After", String(Math.ceil((r.retryAfterMs ?? 60_000) / 1000)));
    return c.json({ error: "rate_limited", message: "Too many writes; wait a minute. Bulk tools such as add_items take many items in one call." }, 429);
  }
  await next();
};
