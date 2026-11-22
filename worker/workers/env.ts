// The Worker's bindings and vars, named as wrangler.jsonc declares them.
// `wrangler types` generates worker-configuration.d.ts from the same file;
// this interface is the one the code imports so tests and handlers agree.
export interface Env {
  DB: D1Database;
  BYTES: R2Bucket;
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
  /** The page fetcher on Netlify (plans/39), and the token it answers; unset, the Worker fetches every page itself. */
  OG_FETCHER_URL?: string;
  OG_FETCHER_TOKEN?: string;
  /** Comma-separated SHA-256 fingerprints of the Android signing certificates; unset serves no assetlinks.json. */
  ANDROID_CERT_SHA256?: string;
  /** ChatGPT's domain-verification token; unset serves no challenge. */
  OPENAI_APPS_CHALLENGE?: string;
  /** "1" skips background webhook deliveries; tests only. */
  WEBHOOK_DRY_RUN?: string;
  /** "0" skips preview image fetches; tests only. */
  PREVIEW_FETCH?: string;
  /** Multiplies every rate limit; tests set it high. */
  RATE_LIMIT_SCALE?: string;
  /** The operator token for /admin/ routes (the anchors backfill, plans/55); unset, they answer 404. At least 32 characters. */
  ADMIN_TOKEN?: string;
  /** "1" enables POST /api/auth/dev on a localhost origin. */
  DEV_LOGIN?: string;
  /** Comma-separated handles that see "Send feedback" (#253); empty shows it to nobody outside `npm run dev`. */
  FEEDBACK_HANDLES?: string;
  /** The feedback relay's origin, allowed in connect-src and handed to the sheet (#253). */
  FEEDBACK_RELAY?: string;
}
