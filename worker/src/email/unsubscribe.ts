import { Hono } from "hono";
import type { ApiEnv } from "../api";
import type { Env } from "../../workers/env";
import { validated } from "../api/spec";
import { sign, verify } from "../auth/crypto";
import { sessionSecret } from "../auth/secret";
import { nowIso, sha256Hex } from "../db/ids";

// Unsubscribe (migration 0017). Invites to see a collection, and shares with
// a person (src/email/shared.ts), are the email Menagerie sends that nobody
// asked for, so each carries a link to stop them and the one-click headers
// mail apps show as Unsubscribe (RFC 8058); Settings has the same switch.
// The link holds a signed hash of the address, never the address. Sign-in
// links are requested, so they go regardless.

const hashOf = (email: string) => sha256Hex(email.trim().toLowerCase());

/** The signed token for an address: its hash, which only this server can sign. */
async function tokenFor(env: Env, email: string): Promise<string> {
  return sign(sessionSecret(env), `unsubscribe:${await hashOf(email)}`);
}

/** The page a person opens from an email's footer, and the address mail apps post to for one-click. */
export async function unsubscribeLinks(env: Env, email: string): Promise<{ page: string; oneClick: string }> {
  const token = await tokenFor(env, email);
  return { page: `${env.PUBLIC_ORIGIN}/unsubscribe/${token}`, oneClick: `${env.PUBLIC_ORIGIN}/api/unsubscribe/${token}` };
}

/** The headers that let a mail app unsubscribe in one click (RFC 8058). */
export async function unsubscribeHeaders(env: Env, email: string): Promise<Record<string, string>> {
  const { oneClick } = await unsubscribeLinks(env, email);
  return { "List-Unsubscribe": `<${oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
}

/** Whether an address asked not to be emailed invites or shares. */
export async function isUnsubscribed(env: Env, email: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT 1 AS x FROM email_suppression WHERE email_hash = ?").bind(await hashOf(email)).first();
  return row !== null;
}

/** Whether every one of a person's addresses has stopped share emails; Settings shows the switch off then. */
export async function personUnsubscribed(env: Env, personId: string): Promise<boolean> {
  const rows = (await env.DB.prepare("SELECT DISTINCT lower(email) AS email FROM auth_identity WHERE person_id = ? AND email IS NOT NULL").bind(personId).all<{ email: string }>()).results;
  if (rows.length === 0) return false;
  for (const r of rows) if (!(await isUnsubscribed(env, r.email))) return false;
  return true;
}

/** The hash a valid token names, or null. */
async function hashFromToken(env: Env, token: string): Promise<string | null> {
  if (!env.SESSION_SECRET) return null;
  const payload = await verify(env.SESSION_SECRET, token);
  return payload?.startsWith("unsubscribe:") ? payload.slice("unsubscribe:".length) : null;
}

export const unsubscribe = new Hono<ApiEnv>();

/**
 * POST /unsubscribe/{token}: stops invite emails to the address. It's the
 * one-click target mail apps post to, and what the page's button calls;
 * a GET never changes anything, so a link scanner can't unsubscribe anyone.
 */
unsubscribe.post("/:token", validated("unsubscribe"), async (c) => {
  const hash = await hashFromToken(c.env, c.req.param("token"));
  if (!hash) return c.json({ error: "invalid", message: "This unsubscribe link isn't valid" }, 400);
  await c.env.DB.prepare("INSERT OR IGNORE INTO email_suppression (email_hash, created_at) VALUES (?, ?)").bind(hash, nowIso()).run();
  return c.json({ unsubscribed: true });
});

/** GET /unsubscribe/{token}: whether the link is valid and already used, for the page. Changes nothing. */
unsubscribe.get("/:token", validated("unsubscribeStatus"), async (c) => {
  const hash = await hashFromToken(c.env, c.req.param("token"));
  if (!hash) return c.json({ error: "invalid", message: "This unsubscribe link isn't valid" }, 400);
  const row = await c.env.DB.prepare("SELECT 1 AS x FROM email_suppression WHERE email_hash = ?").bind(hash).first();
  return c.json({ unsubscribed: row !== null });
});

/** Starts or stops invite and share emails to an address, as Settings' switch does for a person's own addresses. */
export async function setUnsubscribed(env: Env, email: string, on: boolean): Promise<void> {
  const hash = await hashOf(email);
  if (on) await env.DB.prepare("INSERT OR IGNORE INTO email_suppression (email_hash, created_at) VALUES (?, ?)").bind(hash, nowIso()).run();
  else await env.DB.prepare("DELETE FROM email_suppression WHERE email_hash = ?").bind(hash).run();
}
