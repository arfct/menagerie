import type { Env } from "../../workers/env";
import { nowIso, secret, sha256Hex } from "../db/ids";

// Magic links by email through Resend (decision 5, plans/07). The link
// carries a random secret; login_token stores its hash. Fifteen minutes,
// single use, and the response to the request is the same whether or not
// an account exists.

export const LOGIN_TOKEN_MINUTES = 15;
export const LOGIN_RATE_PER_HOUR = 5;

export interface Mailer {
  send(msg: { to: string; subject: string; text: string; html: string; headers?: Record<string, string> }): Promise<void>;
}

export function resendMailer(env: Env, fetcher: typeof fetch = fetch): Mailer | null {
  if (!env.RESEND_API_KEY || !env.SEND_FROM_EMAIL) return null;
  return {
    async send(msg) {
      const res = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ from: env.SEND_FROM_EMAIL, to: [msg.to], subject: msg.subject, text: msg.text, html: msg.html, ...(msg.headers ? { headers: msg.headers } : {}) }),
      });
      if (!res.ok) throw new Error(`resend_failed:${res.status}`);
    },
  };
}

export async function recentLoginRequests(env: Env, email: string): Promise<number> {
  const since = new Date(Date.now() - 3600_000).toISOString();
  const row = await env.DB.prepare("SELECT count(*) AS n FROM login_token WHERE email = ? AND created_at > ?").bind(email, since).first<{ n: number }>();
  return row?.n ?? 0;
}

export async function createLoginToken(env: Env, email: string, next: string): Promise<string> {
  // 128 bits, 22 characters: ample for a link that works once, for fifteen minutes, five an hour.
  const value = secret(16);
  const now = Date.now();
  await env.DB.prepare("INSERT INTO login_token (id, email, next, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
    .bind(await sha256Hex(value), email, next, new Date(now).toISOString(), new Date(now + LOGIN_TOKEN_MINUTES * 60_000).toISOString())
    .run();
  return value;
}

/** Whether a sign-in link is still good, without using it up: a mail scanner's GET must not spend it (#226). */
export async function loginTokenUsable(env: Env, value: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT expires_at, used_at FROM login_token WHERE id = ?").bind(await sha256Hex(value)).first<{ expires_at: string; used_at: string | null }>();
  return Boolean(row && !row.used_at && row.expires_at > nowIso());
}

export async function consumeLoginToken(env: Env, value: string): Promise<{ email: string; next: string } | null> {
  const id = await sha256Hex(value);
  const row = await env.DB.prepare("SELECT email, next, expires_at, used_at FROM login_token WHERE id = ?").bind(id).first<{ email: string; next: string; expires_at: string; used_at: string | null }>();
  if (!row || row.used_at || row.expires_at <= nowIso()) return null;
  const upd = await env.DB.prepare("UPDATE login_token SET used_at = ? WHERE id = ? AND used_at IS NULL").bind(nowIso(), id).run();
  if (!upd.meta.changes) return null;
  return { email: row.email, next: row.next };
}

export function loginEmail(origin: string, link: string) {
  return {
    subject: "Sign in to Menagerie",
    text: `Open this link to sign in. It works once and expires in ${LOGIN_TOKEN_MINUTES} minutes.\n\n${link}\n\nIf you did not ask for it, ignore this message.`,
    html: `<p>Open this link to sign in. It works once and expires in ${LOGIN_TOKEN_MINUTES} minutes.</p><p><a href="${link}">${link}</a></p><p>If you did not ask for it, ignore this message.</p><p style="color:#888">${origin}</p>`,
  };
}
