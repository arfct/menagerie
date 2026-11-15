import type { MiddlewareHandler } from "hono";
import type { ApiEnv } from ".";
import { sha256Hex } from "../db/ids";

// The logging policy for link-shared and public pages (plans/02, Logging,
// proposed): path with the token replaced, status, duration, and an HMAC of
// address and user agent under a daily-rotated key, for rate limiting only.
// Not logged: the token, the referer, geolocation. Retention is the owner's:
// these are console lines under Workers observability.

export const sharedLog: MiddlewareHandler<ApiEnv> = async (c, next) => {
  const started = Date.now();
  await next();
  if (c.var.viewer) return; // signed-in traffic is not the subject of this policy
  const url = new URL(c.req.url);
  if (!url.searchParams.has("token") && !url.pathname.startsWith("/api/collections/")) return;
  if (url.searchParams.has("token")) url.searchParams.set("token", "redacted");
  const day = new Date().toISOString().slice(0, 10);
  // Without the secret the key would be guessable, so no `who` is logged.
  const key = c.env.SESSION_SECRET;
  const who = key ? (await sha256Hex(`${day}|${key}|${c.req.header("cf-connecting-ip") ?? ""}|${c.req.header("user-agent") ?? ""}`)).slice(0, 16) : null;
  console.log(JSON.stringify({ kind: "shared", path: url.pathname + url.search, status: c.res.status, ms: Date.now() - started, who }));
};
