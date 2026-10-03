// The Worker's bindings and vars, named as wrangler.jsonc declares them.
// `wrangler types` generates worker-configuration.d.ts from the same file;
// this interface is the one the code imports so tests and handlers agree.
export interface Env {
  DB: D1Database;
  BYTES: R2Bucket;
  COORDINATOR?: DurableObjectNamespace<import("../src/collections/coordinator").CollectionCoordinator>;
  RATE_LIMITER?: DurableObjectNamespace<import("../src/auth/ratelimit").TokenRateLimiter>;
  PUBLIC_ORIGIN: string;
  RENDER_ORIGIN: string;
  BODY_THRESHOLD_BYTES: string;
  SESSION_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  APPLE_CLIENT_ID?: string;
  APPLE_TEAM_ID?: string;
  APPLE_KEY_ID?: string;
  APPLE_PRIVATE_KEY?: string;
  RESEND_API_KEY?: string;
  SEND_FROM_EMAIL?: string;
  GOOGLE_PLACES_API_KEY?: string;
  /** "1" skips background webhook deliveries; tests only. */
  WEBHOOK_DRY_RUN?: string;
  /** "0" skips preview image fetches; tests only. */
  PREVIEW_FETCH?: string;
  /** og-svg deployment for OpenGraph PNGs; unset serves SVG. */
  OG_SVG_URL?: string;
  /** Multiplies every rate limit; tests set it high. */
  RATE_LIMIT_SCALE?: string;
  /** "1" enables POST /api/auth/dev on a localhost origin. */
  DEV_LOGIN?: string;
}
