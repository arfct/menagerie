import type { Env } from "../../workers/env";
import { backfillLinkTokens } from "../access/linkToken";
import { nowIso } from "../db/ids";
import { purgeExpired } from "../trash/store";

// The daily cron (plans/62, item 6.2; wrangler.jsonc `triggers.crons`):
// Recently deleted past its 30 days goes for good, and sign-in rows past
// their expiry go: sessions, magic-link tokens, and OAuth codes. Link keys
// from before migration 0024 are rewritten hashed, a batch a day (#226).

export interface DailyCounts {
  trash: number;
  sessions: number;
  loginTokens: number;
  oauthCodes: number;
  /** Link keys hashed in this run, and those still in clear; null when the batch failed. */
  linkKeys: { processed: number; remaining: number } | null;
}

export async function daily(env: Env, now = Date.now()): Promise<DailyCounts> {
  const trash = await purgeExpired(env, now);
  const at = new Date(now).toISOString();
  const res = await env.DB.batch([
    env.DB.prepare("DELETE FROM session WHERE expires_at < ?").bind(at),
    env.DB.prepare("DELETE FROM login_token WHERE expires_at < ?").bind(at),
    env.DB.prepare("DELETE FROM oauth_code WHERE expires_at < ?").bind(at),
  ]);
  // Sealing needs SESSION_SECRET; without it the keys stay as they were and the rest of the run stands.
  const linkKeys = await backfillLinkTokens(env).catch((err) => {
    console.error("daily link keys", (err as Error).message);
    return null;
  });
  const counts = { trash, sessions: res[0]?.meta.changes ?? 0, loginTokens: res[1]?.meta.changes ?? 0, oauthCodes: res[2]?.meta.changes ?? 0, linkKeys };
  console.log("daily", nowIso(), JSON.stringify(counts));
  return counts;
}

/** The Worker's `scheduled` handler: the one cron runs the daily work. */
export const scheduled: ExportedHandlerScheduledHandler<Env> = (controller, env, ctx) => {
  ctx.waitUntil(daily(env, controller.scheduledTime));
};
