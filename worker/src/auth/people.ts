import type { Env } from "../../workers/env";
import { nowIso, ulid } from "../db/ids";

// Person rows and the auth identities that attach to them (plans/03,
// Identity). Ownership references person_id, never a provider. A new
// identity whose verified email is already on exactly one person's account
// joins that account; Apple's relay addresses are never matched.

export interface PersonRow {
  id: string;
  handle: string;
  display_name: string;
  avatar: string | null;
  bio: string | null;
  created_at: string;
  /** Who sees the person's marks (plans/25). */
  marks_visibility?: "friends" | "me";
  /** The order the person's Collections page opens in, when they saved one (plans/11). */
  collections_sort?: "added" | "updated" | "name" | null;
  /** Who sees a new collection its maker doesn't say about (plans/48). */
  default_visibility?: "private" | "friends";
  /** The one-time lines and cards seen, as a JSON array (migration 0032; #127, #128). */
  seen?: string;
  /** Unused: adding a friend sends no email (decided 2026-10-17). The column stays from migration 0016. */
  friend_emails?: number;
  sharing_seen_at?: string | null;
  deleted_at: string | null;
}

export const HANDLE_RE = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;
const RESERVED = new Set(["me", "api", "auth", "oauth", "admin", "settings", "about", "help", "new", "login", "logout", "c", "e", "p", "people", "collections", "entities", "static", "assets", "render", "mcp", "well-known"]);

export function isValidHandle(h: string): boolean {
  return HANDLE_RE.test(h) && !RESERVED.has(h);
}

/** A handle from an email or name: lowercase, hyphens, trimmed to the pattern. */
export function suggestHandle(seed: string): string {
  const base = seed
    .split("@")[0]!
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  const h = base.length >= 3 ? base : `${base}${"person".slice(0, 3 - base.length)}`;
  return isValidHandle(h) ? h : `${h}-1`.replace(/^-/, "p");
}

export async function getPerson(env: Env, id: string): Promise<PersonRow | null> {
  return env.DB.prepare("SELECT * FROM person WHERE id = ? AND deleted_at IS NULL").bind(id).first<PersonRow>();
}

export async function getPersonByHandle(env: Env, handle: string): Promise<PersonRow | null> {
  const direct = await env.DB.prepare("SELECT * FROM person WHERE handle = ? AND deleted_at IS NULL").bind(handle).first<PersonRow>();
  if (direct) return direct;
  const redirect = await env.DB.prepare("SELECT person_id FROM handle_redirect WHERE old_handle = ?").bind(handle).first<{ person_id: string }>();
  return redirect ? getPerson(env, redirect.person_id) : null;
}

export async function handleTaken(env: Env, handle: string): Promise<boolean> {
  const row = await env.DB.prepare(
    "SELECT 1 AS x FROM person WHERE handle = ? UNION ALL SELECT 1 FROM handle_redirect WHERE old_handle = ? LIMIT 1",
  )
    .bind(handle, handle)
    .first();
  return row !== null;
}

async function freeHandle(env: Env, seed: string): Promise<string> {
  const base = suggestHandle(seed);
  if (!(await handleTaken(env, base))) return base;
  for (let i = 2; i < 1000; i++) {
    const h = `${base.slice(0, 28)}-${i}`;
    if (!(await handleTaken(env, h))) return h;
  }
  return `${base.slice(0, 20)}-${ulid().slice(-6).toLowerCase()}`;
}

export interface IdentityInput {
  provider: "google" | "apple" | "email";
  subject: string;
  email: string | null;
  name?: string | null;
  avatar?: string | null;
}

/** Apple's private relay addresses: one per app, forwarding to an inbox Menagerie never learns. */
export function isRelayEmail(email: string): boolean {
  return email.toLowerCase().endsWith("@privaterelay.appleid.com");
}

/**
 * The one person whose account already carries this email. Callers pass only
 * verified addresses: Google and Apple vouch for theirs, and a magic link
 * proves its own. Two or more people with the address match no one.
 */
async function soleOwnerOfEmail(env: Env, email: string): Promise<PersonRow | null> {
  const rows = await env.DB.prepare(
    "SELECT DISTINCT p.* FROM auth_identity a JOIN person p ON p.id = a.person_id WHERE lower(a.email) = ? AND p.deleted_at IS NULL",
  )
    .bind(email.toLowerCase())
    .all<PersonRow>();
  return rows.results.length === 1 ? rows.results[0]! : null;
}

/** Finds the person behind an identity, joins it to the account that has its email, or creates one and converts pending grants for the email. */
export async function findOrCreatePerson(env: Env, input: IdentityInput): Promise<{ person: PersonRow; created: boolean }> {
  const existing = await env.DB.prepare(
    "SELECT p.* FROM auth_identity a JOIN person p ON p.id = a.person_id WHERE a.provider = ? AND a.subject = ? AND p.deleted_at IS NULL",
  )
    .bind(input.provider, input.subject)
    .first<PersonRow>();
  if (existing) return { person: existing, created: false };
  const owner = input.email && !isRelayEmail(input.email) ? await soleOwnerOfEmail(env, input.email) : null;
  if (owner) {
    await env.DB.prepare("INSERT INTO auth_identity (provider, subject, person_id, email, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(input.provider, input.subject, owner.id, input.email, nowIso())
      .run();
    return { person: owner, created: false };
  }

  const id = ulid();
  const now = nowIso();
  const handle = await freeHandle(env, input.name || input.email || "person");
  const displayName = (input.name || input.email?.split("@")[0] || handle).slice(0, 80);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO person (id, handle, display_name, avatar, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, handle, displayName, input.avatar ?? null, now),
    env.DB.prepare("INSERT INTO auth_identity (provider, subject, person_id, email, created_at) VALUES (?, ?, ?, ?, ?)").bind(input.provider, input.subject, id, input.email, now),
  ]);
  if (input.email) await claimPendingInvites(env, id, input.email);
  const person = (await getPerson(env, id))!;
  // The person's node in the graph (plans/25), with their id, seen by friends.
  const { ensureProfile } = await import("../marks/store");
  await ensureProfile(env, person);
  return { person, created: true };
}

/**
 * Invites sent to this email before it was the person's: collection invites
 * become grants (plans/03, Sharing), and friend invites put the person in
 * the sender's Friends (plans/44, plans/48), with the way to add back.
 */
export async function claimPendingInvites(env: Env, personId: string, email: string): Promise<number> {
  const friends = await env.DB.prepare("SELECT id, invited_by FROM friend_invite WHERE email = ? AND claimed_at IS NULL AND invited_by != ?").bind(email, personId).all<{ id: string; invited_by: string }>();
  if (friends.results.length) {
    const { addFriend } = await import("../people/routes");
    const { isBlocked } = await import("../access/roleFor");
    for (const f of friends.results) {
      await env.DB.prepare("UPDATE friend_invite SET claimed_at = ?, claimed_by = ? WHERE id = ? AND claimed_at IS NULL").bind(nowIso(), personId, f.id).run();
      if (await isBlocked(env, f.invited_by, personId)) continue;
      await addFriend(env, { personId: f.invited_by, clientId: "session", via: null, scopes: ["write:social"], tokenId: null }, personId);
    }
  }
  const pending = await env.DB.prepare("SELECT * FROM pending_grant WHERE email = ? AND claimed_at IS NULL").bind(email).all<{
    id: string; resource_kind: string; resource_id: string; role: string; invited_by: string;
  }>();
  if (pending.results.length === 0) return friends.results.length;
  const now = nowIso();
  const stmts = pending.results.flatMap((p) => [
    env.DB.prepare(
      `INSERT INTO access_grant (resource_kind, resource_id, principal_kind, principal_id, role, granted_by, created_at)
       VALUES (?, ?, 'person', ?, ?, ?, ?)
       ON CONFLICT (resource_kind, resource_id, principal_kind, principal_id) DO UPDATE SET role = excluded.role`,
    ).bind(p.resource_kind, p.resource_id, personId, p.role, p.invited_by, now),
    env.DB.prepare("UPDATE pending_grant SET claimed_at = ?, claimed_by = ? WHERE id = ?").bind(now, personId, p.id),
  ]);
  await env.DB.batch(stmts);
  return friends.results.length + pending.results.length;
}

export async function changeHandle(env: Env, personId: string, newHandle: string): Promise<"ok" | "invalid" | "taken"> {
  if (!isValidHandle(newHandle)) return "invalid";
  const person = await getPerson(env, personId);
  if (!person) return "invalid";
  if (person.handle === newHandle) return "ok";
  // A person may take back one of their own old handles.
  const owned = await env.DB.prepare("SELECT 1 AS x FROM handle_redirect WHERE old_handle = ? AND person_id = ?").bind(newHandle, personId).first();
  if (!owned && (await handleTaken(env, newHandle))) return "taken";
  await env.DB.batch([
    env.DB.prepare("DELETE FROM handle_redirect WHERE old_handle = ? AND person_id = ?").bind(newHandle, personId),
    env.DB.prepare("INSERT OR REPLACE INTO handle_redirect (old_handle, person_id, created_at) VALUES (?, ?, ?)").bind(person.handle, personId, nowIso()),
    env.DB.prepare("UPDATE person SET handle = ? WHERE id = ?").bind(newHandle, personId),
  ]);
  return "ok";
}

export function serializePerson(p: PersonRow) {
  return { id: p.id, handle: p.handle, display_name: p.display_name, avatar: p.avatar, bio: p.bio };
}
