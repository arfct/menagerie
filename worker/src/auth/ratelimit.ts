import { DurableObject } from "cloudflare:workers";
import type { Context, MiddlewareHandler } from "hono";
import type { ApiEnv } from "../api";

// TokenRateLimiter (plans/02, Durable Objects), two kinds of limit:
//
// - A burst limit: a sliding minute per token on writes and MCP requests,
//   not public reads. Stricter for tokens than for browser sessions.
// - A budget, for tokens only: the things a token's writes change, over a
//   rolling hour and a rolling day. Each write costs the number of things in
//   it (add_items with 500 items costs 500, a single update costs 1), so bulk
//   tools are the fast path without being a way past the ceiling. Stored in
//   the object's storage, so it holds across the object being evicted.

export const LIMITS = {
  /** Writes per minute through an OAuth or personal token. */
  tokenWrites: 360,
  /** Writes per minute from a browser session. */
  sessionWrites: 600,
  /** MCP requests per minute per token; a batch of JSON-RPC messages is one request. */
  mcpCalls: 360,
  /** Things a token's writes may change in a rolling hour. */
  hourlyThings: 5_000,
  /** Things a token's writes may change in a rolling day. */
  dailyThings: 20_000,
  /** Signed-out calls per minute per address (plans/62, decision 5); a page of images is many calls. */
  anonymousCalls: 600,
<<<<<<< HEAD
  /** Signed-out paste previews per address (#126): a minute's and a day's. */
  previewMinute: 10,
  previewDay: 100,
=======
>>>>>>> origin/main
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** A token's budget: things written per minute (the last hour) and per hour (the last day). */
interface Budget { minutes: Record<string, number>; hours: Record<string, number> }

export class TokenRateLimiter extends DurableObject {
  private hits = new Map<string, number[]>();

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === "/budget") return Response.json(await this.charge((await request.json()) as { cost: number; hourly: number; daily: number }));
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

  /** Spends `cost` from the hour's and the day's budget, or says when enough frees up. */
  private async charge({ cost, hourly, daily }: { cost: number; hourly: number; daily: number }): Promise<BudgetResult> {
    const now = Date.now();
    const minute = Math.floor(now / MINUTE);
    const hour = Math.floor(now / HOUR);
    const stored = (await this.ctx.storage.get<Budget>("budget")) ?? { minutes: {}, hours: {} };
    // Buckets that have left their window go.
    const minutes = Object.entries(stored.minutes).filter(([m]) => Number(m) > minute - 60).sort(([a], [b]) => Number(a) - Number(b));
    const hours = Object.entries(stored.hours).filter(([h]) => Number(h) > hour - 24).sort(([a], [b]) => Number(a) - Number(b));
    const usedHour = minutes.reduce((n, [, c]) => n + c, 0);
    const usedDay = hours.reduce((n, [, c]) => n + c, 0);
    // When the oldest buckets leave the window, enough is freed for this cost.
    const freedAt = (buckets: [string, number][], used: number, limit: number, size: number, span: number) => {
      let freed = 0;
      for (const [b, c] of buckets) {
        freed += c;
        if (used - freed + cost <= limit) return (Number(b) + span) * size - now;
      }
      return span * size;
    };
    if (usedHour + cost > hourly) return { allowed: false, window: "hour", hourRemaining: Math.max(0, hourly - usedHour), dayRemaining: Math.max(0, daily - usedDay), retryAfterMs: freedAt(minutes, usedHour, hourly, MINUTE, 60) };
    if (usedDay + cost > daily) return { allowed: false, window: "day", hourRemaining: Math.max(0, hourly - usedHour), dayRemaining: Math.max(0, daily - usedDay), retryAfterMs: freedAt(hours, usedDay, daily, HOUR, 24) };
    const next: Budget = { minutes: Object.fromEntries(minutes), hours: Object.fromEntries(hours) };
    next.minutes[minute] = (next.minutes[minute] ?? 0) + cost;
    next.hours[hour] = (next.hours[hour] ?? 0) + cost;
    await this.ctx.storage.put("budget", next);
    return { allowed: true, hourRemaining: hourly - usedHour - cost, dayRemaining: daily - usedDay - cost };
  }
}

export interface RateResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs?: number;
}

export interface BudgetResult {
  allowed: boolean;
  /** The window that refused, when one did. */
  window?: "hour" | "day";
  hourRemaining: number;
  dayRemaining: number;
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

/** Spends from a token's hourly and daily budget of things written. */
export async function spend(env: ApiEnv["Bindings"], tokenId: string, cost: number, limits: { hourly: number; daily: number } = { hourly: LIMITS.hourlyThings, daily: LIMITS.dailyThings }): Promise<BudgetResult> {
  const hourly = scaled(env, limits.hourly);
  const daily = scaled(env, limits.daily);
  if (!env.RATE_LIMITER) return { allowed: true, hourRemaining: hourly, dayRemaining: daily };
  const key = `budget:${tokenId}`;
  const stub = env.RATE_LIMITER.get(env.RATE_LIMITER.idFromName(key));
  const res = await stub.fetch("https://limiter/budget", { method: "POST", body: JSON.stringify({ cost, hourly, daily }) });
  return (await res.json()) as BudgetResult;
}

/** The fields bulk writes carry their things in. */
const BULK_FIELDS = ["items", "item_ids", "entity_ids", "members"] as const;

/** What a write costs against the budget: the things in its bulk field, else 1. */
export async function writeCost(c: Context<ApiEnv>): Promise<number> {
  if (!(c.req.header("content-type") ?? "").includes("application/json")) return 1;
  // Hono keeps the parsed body, so the route's validator reads the same one.
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return 1;
  const counted = BULK_FIELDS.map((k) => (Array.isArray(body[k]) ? (body[k] as unknown[]).length : 0)).reduce((a, b) => a + b, 0);
  return Math.max(1, counted);
}

/**
 * The limit on signed-out calls, keyed by the caller's address. Called from
 * validated() for public operations when there is no viewer. A request with
 * no address (a test, or a page render that did not pass one on) is not
 * limited here; Cloudflare sets the header on every request from outside.
 */
export async function limitAnonymous(c: Context<ApiEnv>): Promise<Response | null> {
  const address = c.req.header("cf-connecting-ip");
  if (!address) return null;
  const r = await hit(c.env, `addr:${address}`, LIMITS.anonymousCalls);
  if (r.allowed) return null;
  const seconds = Math.ceil((r.retryAfterMs ?? 60_000) / 1000);
  c.header("Retry-After", String(seconds));
  return c.json({ error: "rate_limited", message: `Too many requests this minute; try again in ${seconds} seconds, or sign in.`, retry_after_seconds: seconds, limit: "minute" }, 429);
}

<<<<<<< HEAD
/**
 * The signed-out paste preview's own limit (plans/62, decision 5; #126): a
 * few a minute and a day's worth per address, since each may fetch a page.
 * A request with no address shares one count with every other such request,
 * so a missing header is never a way past the limit.
 */
export async function limitPreview(c: Context<ApiEnv>): Promise<Response | null> {
  const address = c.req.header("cf-connecting-ip") ?? "unknown";
  for (const [window, limit, ms] of [["minute", LIMITS.previewMinute, MINUTE], ["day", LIMITS.previewDay, 24 * HOUR]] as const) {
    const r = await hit(c.env, `preview-${window}:${address}`, limit, ms);
    if (r.allowed) continue;
    const seconds = Math.ceil((r.retryAfterMs ?? ms) / 1000);
    c.header("Retry-After", String(seconds));
    return c.json({ error: "rate_limited", message: window === "minute" ? `Too many previews this minute; try again in ${seconds} seconds, or sign in.` : "That's the day's previews from here. Sign in to keep adding.", retry_after_seconds: seconds, limit: window }, 429);
  }
  return null;
}

=======
>>>>>>> origin/main
const inMinutes = (ms: number) => Math.max(1, Math.ceil(ms / MINUTE));

/** Applies the write limits to non-GET API requests from a known viewer: the burst limit for everyone, the budget for tokens. */
export const rateLimitWrites: MiddlewareHandler<ApiEnv> = async (c, next) => {
  const viewer = c.var.viewer;
  if (!viewer || c.req.method === "GET" || c.req.method === "HEAD" || c.req.method === "OPTIONS") return next();
  const isSession = viewer.clientId === "session";
  const key = isSession ? `session:${viewer.personId}` : `token:${viewer.tokenId}`;
  const r = await hit(c.env, key, isSession ? LIMITS.sessionWrites : LIMITS.tokenWrites);
  c.header("X-RateLimit-Remaining", String(r.remaining));
  if (!r.allowed) {
    const seconds = Math.ceil((r.retryAfterMs ?? 60_000) / 1000);
    c.header("Retry-After", String(seconds));
    return c.json({ error: "rate_limited", message: `Too many writes this minute; try again in ${seconds} seconds. Bulk tools such as add_items, update_items, and mark_things take many things in one call.`, retry_after_seconds: seconds, limit: "minute" }, 429);
  }
  if (!isSession && viewer.tokenId) {
    const b = await spend(c.env, viewer.tokenId, await writeCost(c));
    c.header("X-Budget-Hour-Remaining", String(b.hourRemaining));
    c.header("X-Budget-Day-Remaining", String(b.dayRemaining));
    if (!b.allowed) {
      const wait = b.retryAfterMs ?? (b.window === "day" ? 24 * HOUR : HOUR);
      const seconds = Math.ceil(wait / 1000);
      c.header("Retry-After", String(seconds));
      const ceiling = b.window === "day" ? `${scaled(c.env, LIMITS.dailyThings).toLocaleString("en-US")} things a day` : `${scaled(c.env, LIMITS.hourlyThings).toLocaleString("en-US")} things an hour`;
      return c.json({ error: "rate_limited", message: `This token has written its ${ceiling}. Enough frees up in about ${inMinutes(wait)} minutes.`, retry_after_seconds: seconds, limit: b.window, hour_remaining: b.hourRemaining, day_remaining: b.dayRemaining }, 429);
    }
  }
  await next();
};
