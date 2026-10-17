import type { Env } from "../../workers/env";
import { roleAtLeast, type Role } from "../access/roleFor";
import { record } from "../activity/log";
import { claimPendingGrants, getPerson, isRelayEmail } from "../auth/people";
import type { Viewer } from "../auth/viewer";
import { collectionRole, getCollection, parseBody, putGrant, type CollectionRow } from "../collections/store";
import { nowIso, secret, sha256Hex } from "../db/ids";

// Emailed invites (plans/44). Each carries its own link, /i/<token>; the
// token reaches only the invited inbox, so opening it proves that address
// the way a magic link does. Opening shows a page and changes nothing, so a
// mail scanner that follows links cannot spend it. Accepting takes a click:
// it grants the collection and adds the invited address to the account that
// accepts, so later sign-ins with that address land there too.

export const INVITE_DAYS = 14;

export interface EmailInvite {
  id: string;
  email: string;
  role: Role;
  invitedBy: string;
  collection: CollectionRow;
}

/** A new invite's token and the columns that keep it: the hash, and when it stops working. */
export async function newInviteToken(): Promise<{ token: string; hash: string; expiresAt: string }> {
  const token = secret(16);
  return { token, hash: await sha256Hex(token), expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString() };
}

/** The open invite behind a token: not claimed, not withdrawn, not expired, its collection still there. */
export async function findEmailInvite(env: Env, token: string): Promise<EmailInvite | null> {
  const row = await env.DB.prepare(
    "SELECT id, email, role, invited_by, resource_id, expires_at FROM pending_grant WHERE token_hash = ? AND resource_kind = 'entity' AND claimed_at IS NULL",
  )
    .bind(await sha256Hex(token))
    .first<{ id: string; email: string; role: Role; invited_by: string; resource_id: string; expires_at: string | null }>();
  if (!row || !row.expires_at || row.expires_at <= nowIso()) return null;
  const collection = await getCollection(env, row.resource_id);
  if (!collection) return null;
  return { id: row.id, email: row.email.toLowerCase(), role: row.role, invitedBy: row.invited_by, collection };
}

/** The address with its name shortened, for a page a forwarded link might open: "j…@example.com". */
export function maskEmail(email: string): string {
  const [name = "", domain = ""] = email.split("@");
  return `${name.slice(0, 1)}…@${domain}`;
}

/** What an invite page says before anyone acts. */
export async function describeEmailInvite(env: Env, invite: EmailInvite) {
  const by = await getPerson(env, invite.invitedBy);
  return {
    collection: { id: invite.collection.id, title: parseBody(invite.collection).title ?? "a collection" },
    by,
    email: maskEmail(invite.email),
    role: invite.role,
  };
}

export type AcceptResult = { ok: true; emailAdded: boolean } | { ok: false; reason: "other_account" };

/**
 * Accepts an invite for a person: the grant, in the inviter's name, and the
 * invited address added to the person's account unless another account
 * already has it. When another account has it, the invite is that
 * account's to accept and nothing changes.
 */
export async function acceptEmailInvite(env: Env, personId: string, invite: EmailInvite): Promise<AcceptResult> {
  const holder = await env.DB.prepare(
    "SELECT DISTINCT a.person_id FROM auth_identity a JOIN person p ON p.id = a.person_id WHERE lower(a.email) = ? AND p.deleted_at IS NULL",
  )
    .bind(invite.email)
    .all<{ person_id: string }>();
  const holders = holder.results.map((r) => r.person_id);
  if (holders.some((id) => id !== personId)) return { ok: false, reason: "other_account" };

  // Spent first, so two clicks race to one acceptance.
  const now = nowIso();
  const spent = await env.DB.prepare("UPDATE pending_grant SET claimed_at = ?, claimed_by = ? WHERE id = ? AND claimed_at IS NULL").bind(now, personId, invite.id).run();
  if (!spent.meta.changes) return { ok: true, emailAdded: false };

  const viewer: Viewer = { personId, clientId: "session", via: null, scopes: ["read", "write:collections", "write:social", "share"], tokenId: null };
  const held = await collectionRole(env, viewer, invite.collection, null);
  if (invite.collection.owner_id !== personId && !(held && roleAtLeast(held, invite.role))) {
    await putGrant(env, { ...viewer, personId: invite.invitedBy }, invite.collection.id, "person", personId, invite.role);
  }
  const seq = await record(env, {
    resourceKind: "entity",
    resourceId: invite.collection.id,
    viewer,
    verb: "granted",
    targetKind: "person",
    targetId: personId,
    attrs: { principal_kind: "person", role: invite.role, by_invite: true },
  });
  const { notify } = await import("../social/notify");
  await notify(env, seq, [invite.invitedBy], personId);

  // The address joins the account. Apple's relay addresses are never invited
  // by hand, but are kept off accounts here as they are at sign-in (plans/03).
  let emailAdded = false;
  if (!holders.includes(personId) && !isRelayEmail(invite.email)) {
    const added = await env.DB.prepare("INSERT OR IGNORE INTO auth_identity (provider, subject, person_id, email, created_at) VALUES ('email', ?, ?, ?, ?)")
      .bind(invite.email, personId, invite.email, now)
      .run();
    emailAdded = Boolean(added.meta.changes);
  }
  // Other invites to the same address are now this person's too.
  await claimPendingGrants(env, personId, invite.email);
  return { ok: true, emailAdded };
}
