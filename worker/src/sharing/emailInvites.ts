import type { Env } from "../../workers/env";
import { isBlocked, roleAtLeast, type Role } from "../access/roleFor";
import { record } from "../activity/log";
import { claimPendingInvites, getPerson, isRelayEmail, type PersonRow } from "../auth/people";
import type { Viewer } from "../auth/viewer";
import { collectionRole, getCollection, parseBody, putGrant, type CollectionRow } from "../collections/store";
import { nowIso, secret, sha256Hex } from "../db/ids";

// Emailed invites (plans/44), to a collection or to be friends. Each carries
// its own link, /i/<token>; the token reaches only the invited inbox, so
// opening it proves that address the way a magic link does. Opening shows a
// page and changes nothing, so a mail scanner that follows links cannot
// spend it. Accepting takes a click: it grants the collection or makes the
// two friends, and adds the invited address to the account that accepts,
// so later sign-ins with that address land there too. The address is shown
// only to whoever typed it; the page never names it.

export const INVITE_DAYS = 14;

export type EmailInvite =
  | { kind: "collection"; id: string; email: string; invitedBy: string; role: Role; collection: CollectionRow }
  | { kind: "friend"; id: string; email: string; invitedBy: string };

/** A new invite's token and the columns that keep it: the hash, and when it stops working, counted from the invite's creation. */
export async function newInviteToken(createdAt: string): Promise<{ token: string; hash: string; expiresAt: string }> {
  const token = secret(16);
  return { token, hash: await sha256Hex(token), expiresAt: new Date(Date.parse(createdAt) + INVITE_DAYS * 86_400_000).toISOString() };
}

/** The one person whose account already carries this address, or null; several, or none, is null. */
export async function personWithEmail(env: Env, email: string): Promise<PersonRow | null> {
  const rows = await env.DB.prepare(
    "SELECT DISTINCT p.* FROM auth_identity a JOIN person p ON p.id = a.person_id WHERE lower(a.email) = ? AND p.deleted_at IS NULL",
  )
    .bind(email.toLowerCase())
    .all<PersonRow>();
  return rows.results.length === 1 ? rows.results[0]! : null;
}

/** The open invite behind a token: not claimed, not withdrawn, not expired, and what it invites to still there. */
export async function findEmailInvite(env: Env, token: string): Promise<EmailInvite | null> {
  const hash = await sha256Hex(token);
  const now = nowIso();
  const grant = await env.DB.prepare(
    "SELECT id, email, role, invited_by, resource_id, expires_at FROM pending_grant WHERE token_hash = ? AND resource_kind = 'entity' AND claimed_at IS NULL",
  )
    .bind(hash)
    .first<{ id: string; email: string; role: Role; invited_by: string; resource_id: string; expires_at: string | null }>();
  if (grant) {
    if (!grant.expires_at || grant.expires_at <= now) return null;
    const collection = await getCollection(env, grant.resource_id);
    return collection ? { kind: "collection", id: grant.id, email: grant.email.toLowerCase(), role: grant.role, invitedBy: grant.invited_by, collection } : null;
  }
  const friend = await env.DB.prepare("SELECT id, email, invited_by, expires_at FROM friend_invite WHERE token_hash = ? AND claimed_at IS NULL")
    .bind(hash)
    .first<{ id: string; email: string; invited_by: string; expires_at: string }>();
  if (!friend || friend.expires_at <= now) return null;
  const by = await getPerson(env, friend.invited_by);
  return by ? { kind: "friend", id: friend.id, email: friend.email.toLowerCase(), invitedBy: friend.invited_by } : null;
}

/** What an invite page says before anyone acts: what it invites to and who sent it, never the address. */
export async function describeEmailInvite(env: Env, invite: EmailInvite) {
  const by = await getPerson(env, invite.invitedBy);
  if (invite.kind === "friend") return { invite: "friend" as const, by };
  return { invite: "collection" as const, by, collection: { id: invite.collection.id, title: parseBody(invite.collection).title ?? "a collection" }, role: invite.role };
}

export type AcceptResult = { ok: true; emailAdded: boolean } | { ok: false; reason: "other_account" | "not_found" };

const asSession = (personId: string): Viewer => ({ personId, clientId: "session", via: null, scopes: ["read", "write:collections", "write:social", "share"], tokenId: null });

/**
 * Accepts an invite for a person: the collection, granted in the inviter's
 * name, or the friendship; then the invited address added to the person's
 * account unless another account already has it. When another account has
 * it, the invite is that account's to accept and nothing changes.
 */
export async function acceptEmailInvite(env: Env, personId: string, invite: EmailInvite): Promise<AcceptResult> {
  const holders = (
    await env.DB.prepare("SELECT DISTINCT a.person_id FROM auth_identity a JOIN person p ON p.id = a.person_id WHERE lower(a.email) = ? AND p.deleted_at IS NULL")
      .bind(invite.email)
      .all<{ person_id: string }>()
  ).results.map((r) => r.person_id);
  if (holders.some((id) => id !== personId)) return { ok: false, reason: "other_account" };
  if (invite.kind === "friend" && (await isBlocked(env, invite.invitedBy, personId))) return { ok: false, reason: "not_found" };

  // Spent first, so two clicks race to one acceptance.
  const now = nowIso();
  const table = invite.kind === "collection" ? "pending_grant" : "friend_invite";
  const spent = await env.DB.prepare(`UPDATE ${table} SET claimed_at = ?, claimed_by = ? WHERE id = ? AND claimed_at IS NULL`).bind(now, personId, invite.id).run();
  if (!spent.meta.changes) {
    // Claimed a moment ago for this same person, as signing up with the
    // address does, which puts them in the inviter's Friends: the click
    // still adds the inviter back.
    const mine = await env.DB.prepare(`SELECT 1 AS x FROM ${table} WHERE id = ? AND claimed_by = ?`).bind(invite.id, personId).first();
    if (mine && invite.kind === "friend" && invite.invitedBy !== personId) {
      const { addFriend } = await import("../people/routes");
      await addFriend(env, asSession(personId), invite.invitedBy);
    }
    return { ok: true, emailAdded: false };
  }

  if (invite.kind === "collection") {
    const viewer = asSession(personId);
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
  } else if (invite.invitedBy !== personId) {
    // The invite was the inviter's add; accepting it is the invitee's add back (plans/48).
    const { addFriend } = await import("../people/routes");
    await addFriend(env, asSession(invite.invitedBy), personId);
    await addFriend(env, asSession(personId), invite.invitedBy);
  }

  // The address joins the account. Apple's relay addresses are kept off
  // accounts here as they are at sign-in (plans/03).
  let emailAdded = false;
  if (!holders.includes(personId) && !isRelayEmail(invite.email)) {
    const added = await env.DB.prepare("INSERT OR IGNORE INTO auth_identity (provider, subject, person_id, email, created_at) VALUES ('email', ?, ?, ?, ?)")
      .bind(invite.email, personId, invite.email, now)
      .run();
    emailAdded = Boolean(added.meta.changes);
  }
  // Other invites to the same address are now this person's too.
  await claimPendingInvites(env, personId, invite.email);
  return { ok: true, emailAdded };
}

/** The invite email's two lines after the link. */
export function inviteFootnote(): string {
  return `The link is yours: it works once, for ${INVITE_DAYS} days, and opening it with another account adds this address to that account.`;
}
