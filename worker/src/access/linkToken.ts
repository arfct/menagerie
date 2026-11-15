import type { Env } from "../../workers/env";
import { base64url, nowIso, sha256Hex } from "../db/ids";
import { base64urlDecode } from "../auth/crypto";
import { sessionSecret } from "../auth/secret";

// A resource's link key (plans/10), stored as its SHA-256 hash for the check
// and sealed with AES-GCM for the owner's share sheet, never in clear (#226).
// Rows stored before migration 0024 still hold the clear key; each is
// rewritten the first time it is checked or shown, or by the backfill.

const enc = new TextEncoder();
const dec = new TextDecoder();

interface Row {
  token: string | null;
  token_hash: string | null;
  sealed: string | null;
}

async function sealKey(env: Env): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(`link-token-seal|${sessionSecret(env)}`));
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function sealLinkToken(env: Env, token: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await sealKey(env), enc.encode(token)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return base64url(out);
}

/** The key a sealed value holds, or null when it does not open (a rotated secret). */
export async function unsealLinkToken(env: Env, sealed: string): Promise<string | null> {
  try {
    const bytes = base64urlDecode(sealed);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, await sealKey(env), bytes.slice(12));
    return dec.decode(pt);
  } catch {
    return null;
  }
}

/** Writes a new key for the resource, replacing any old one. */
export async function storeLinkToken(env: Env, kind: string, id: string, token: string): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO link_token (resource_kind, resource_id, token, token_hash, sealed, created_at) VALUES (?, ?, NULL, ?, ?, ?)
     ON CONFLICT (resource_kind, resource_id) DO UPDATE SET token = NULL, token_hash = excluded.token_hash, sealed = excluded.sealed, created_at = excluded.created_at`,
  )
    .bind(kind, id, await sha256Hex(token), await sealLinkToken(env, token), nowIso())
    .run();
}

/** Rewrites a pre-0024 row: hash and seal written, clear key gone. Keeps created_at. */
async function upgrade(env: Env, kind: string, id: string, token: string): Promise<void> {
  await env.DB.prepare("UPDATE link_token SET token = NULL, token_hash = ?, sealed = ? WHERE resource_kind = ? AND resource_id = ? AND token = ?")
    .bind(await sha256Hex(token), await sealLinkToken(env, token), kind, id, token)
    .run();
}

function read(env: Env, kind: string, id: string): Promise<Row | null> {
  return env.DB.prepare("SELECT token, token_hash, sealed FROM link_token WHERE resource_kind = ? AND resource_id = ?").bind(kind, id).first<Row>();
}

/** The resource's key, for its owner's share sheet; null when there is none or it cannot be opened. */
export async function readLinkToken(env: Env, kind: string, id: string): Promise<string | null> {
  const row = await read(env, kind, id);
  if (!row) return null;
  if (row.token) {
    await upgrade(env, kind, id, row.token);
    return row.token;
  }
  return row.sealed ? unsealLinkToken(env, row.sealed) : null;
}

/** Whether `given` is the resource's key, compared as hashes. */
export async function linkTokenMatches(env: Env, kind: string, id: string, given: string): Promise<boolean> {
  const row = await read(env, kind, id);
  if (!row) return false;
  const hash = await sha256Hex(given);
  if (row.token_hash) return row.token_hash === hash;
  if (!row.token || (await sha256Hex(row.token)) !== hash) return false;
  // A key from before 0024 that matched: store it hashed now. When the
  // secret is missing it cannot be sealed, and stays as it was.
  await upgrade(env, kind, id, row.token).catch(() => undefined);
  return true;
}

/** One batch of the link key backfill: rewrites rows that still hold a clear key. */
export async function backfillLinkTokens(env: Env, limit = 200): Promise<{ processed: number; remaining: number }> {
  const rows = (await env.DB.prepare("SELECT resource_kind, resource_id, token FROM link_token WHERE token IS NOT NULL LIMIT ?").bind(limit).all<{ resource_kind: string; resource_id: string; token: string }>()).results;
  for (const r of rows) await upgrade(env, r.resource_kind, r.resource_id, r.token);
  const left = await env.DB.prepare("SELECT count(*) AS n FROM link_token WHERE token IS NOT NULL").first<{ n: number }>();
  return { processed: rows.length, remaining: left?.n ?? 0 };
}
