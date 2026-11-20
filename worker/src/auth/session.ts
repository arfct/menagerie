import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { ApiEnv } from "../api";
import { nowIso, secret, sha256Hex } from "../db/ids";
import type { Viewer } from "./viewer";
import { framedSameSite, SESSION_UPGRADED } from "../framing";

// Browser sessions. The cookie carries a random secret; the table stores its
// sha256. A session viewer holds every scope and no "via".

export const SESSION_COOKIE = "session";
export const SESSION_DAYS = 90;

export async function createSession(db: D1Database, personId: string): Promise<{ cookieValue: string; expiresAt: string }> {
  const value = secret(32);
  const id = await sha256Hex(value);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400_000);
  await db.prepare("INSERT INTO session (id, person_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .bind(id, personId, now.toISOString(), expires.toISOString())
    .run();
  return { cookieValue: value, expiresAt: expires.toISOString() };
}

export async function viewerFromSession(db: D1Database, cookieValue: string): Promise<Viewer | null> {
  const id = await sha256Hex(cookieValue);
  const row = await db
    .prepare("SELECT s.person_id, s.expires_at, p.deleted_at FROM session s JOIN person p ON p.id = s.person_id WHERE s.id = ?")
    .bind(id)
    .first<{ person_id: string; expires_at: string; deleted_at: string | null }>();
  if (!row || row.deleted_at || row.expires_at <= nowIso()) return null;
  return { personId: row.person_id, clientId: "session", via: null, scopes: ["read", "write:collections", "write:social", "share"], tokenId: null };
}

export async function deleteSession(db: D1Database, cookieValue: string): Promise<void> {
  await db.prepare("DELETE FROM session WHERE id = ?").bind(await sha256Hex(cookieValue)).run();
}

export function readSessionCookie(c: Context<ApiEnv>): string | undefined {
  return getCookie(c, SESSION_COOKIE);
}

/** SameSite=None over https, so a page framed by Hatch or the extensions keeps the session (plans/66). */
export function writeSessionCookie(c: Context<ApiEnv>, value: string, expiresAt: string): void {
  const secure = new URL(c.env.PUBLIC_ORIGIN).protocol === "https:";
  const options = { path: "/", httpOnly: true, secure, sameSite: framedSameSite(secure), expires: new Date(expiresAt) } as const;
  setCookie(c, SESSION_COOKIE, value, options);
  if (secure) setCookie(c, SESSION_UPGRADED, "1", options);
}

export function clearSessionCookie(c: Context<ApiEnv>): void {
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
  deleteCookie(c, SESSION_UPGRADED, { path: "/" });
}
