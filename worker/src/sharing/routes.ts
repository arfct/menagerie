import { Hono, type Context } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { roleAtLeast, type Role } from "../access/roleFor";
import { record } from "../activity/log";
import { getPerson, getPersonByHandle, serializePerson } from "../auth/people";
import { requireScope } from "../auth/viewer";
import { peopleById, serializeSummary } from "../collections/serialize";
import { relationship } from "../people/routes";
import { isBlocked } from "../access/roleFor";
import { collectionRole, dropAllGrants, dropGrant, ensureLink, getCollection, grantsFor, linkTokenFor, linkUrl, parseBody, putGrant, transferOwnership, type CollectionRow, type GrantRow } from "../collections/store";
import { nowIso, secret } from "../db/ids";
import { acceptEmailInvite, describeEmailInvite, findEmailInvite, inviteFootnote, newInviteToken, personWithEmail } from "./emailInvites";

// Grants, links, and the ACL view on a collection. Invites and access
// requests arrive in step 11. Revoking all access is permanent, so it is the
// web app's: an agent's token is refused it (plans/62, decision 4).

export const sharing = new Hono<ApiEnv>();

async function loadAdmin(c: Context<ApiEnv>): Promise<{ row: CollectionRow; role: Role } | Response> {
  const row = await getCollection(c.env, c.var.validated.params.id!);
  if (!row) return c.json({ error: "not_found" }, 404);
  const role = await collectionRole(c.env, c.var.viewer, row);
  if (!role) return c.json({ error: "not_found" }, 404);
  if (!roleAtLeast(role, "admin")) return c.json({ error: "forbidden", message: "Needs admin" }, 403);
  if (row.subtype === "saved") return c.json({ error: "invalid", message: "Saved is private" }, 400);
  return { row, role };
}

async function serializeGrant(env: ApiEnv["Bindings"], g: GrantRow) {
  let principal: unknown = null;
  if (g.principal_kind === "person") {
    const p = await getPerson(env, g.principal_id);
    principal = p ? serializePerson(p) : null;
  } else if (g.principal_kind === "group") {
    const grp = await env.DB.prepare("SELECT id, owner_id, name, members_can_add FROM person_group WHERE id = ?").bind(g.principal_id).first<{ id: string; owner_id: string; name: string; members_can_add: number }>();
    if (grp) {
      const owner = await getPerson(env, grp.owner_id);
      principal = { id: grp.id, owner: owner ? serializePerson(owner) : null, name: grp.name, members_can_add: Boolean(grp.members_can_add), members: [] };
    }
  }
  return { principal_kind: g.principal_kind, principal, role: g.role, created_at: g.created_at };
}

sharing.get("/:id/acl", validated("getAcl"), requireScope("read"), async (c) => {
  const r = await loadAdmin(c);
  if (r instanceof Response) return r;
  const grants = await grantsFor(c.env, r.row.id);
  const token = grants.some((g) => g.principal_kind === "link") ? await linkTokenFor(c.env, r.row.id) : null;
  // One trip for the pending invites and the open requests; who asked comes after, only when someone has.
  const [pending, asked] = await c.env.DB.batch([
    c.env.DB.prepare("SELECT id, email, role, created_at, invited_by FROM pending_grant WHERE resource_kind = 'entity' AND resource_id = ? AND claimed_at IS NULL").bind(r.row.id),
    requestsQuery(c.env, r.row.id),
  ]);
  const requests = await withRequesters(c.env, asked!.results as RequestRow[]);
  return c.json({
    grants: await Promise.all(grants.map((g) => serializeGrant(c.env, g))),
    link: token ? linkUrl(c.env, r.row, token) : null,
    pending: await pendingFor(c.env, c.var.viewer!.personId, pending!.results as PendingRow[]),
    requests,
  });
});

sharing.post("/:id/grants", validated("grant"), requireScope("share"), async (c) => {
  const r = await loadAdmin(c);
  if (r instanceof Response) return r;
  const { principal_kind, principal_id, role } = c.var.validated.body as { principal_kind: GrantRow["principal_kind"]; principal_id?: string; role: Role };
  let principalId = "";
  if (principal_kind === "person") {
    if (!principal_id) return c.json({ error: "invalid", message: "principal_id is required" }, 400);
    const p = (await getPerson(c.env, principal_id)) ?? (await getPersonByHandle(c.env, principal_id));
    if (!p) return c.json({ error: "not_found", message: "No such person" }, 404);
    if (p.id === r.row.owner_id) return c.json({ error: "invalid", message: "The owner is already admin" }, 400);
    principalId = p.id;
  } else if (principal_kind === "group") {
    if (!principal_id) return c.json({ error: "invalid", message: "principal_id is required" }, 400);
    const g = await c.env.DB.prepare("SELECT id FROM person_group WHERE id = ?").bind(principal_id).first();
    if (!g) return c.json({ error: "not_found", message: "No such group" }, 404);
    principalId = principal_id;
  } else if (principal_kind === "link") {
    await ensureLink(c.env, c.var.viewer!, r.row.id, role, false);
  }
  // A share with one person who didn't hold it is emailed to them too (decided 2026-10-17); a role change isn't.
  const { emailShare, holdsGrant } = await import("../email/shared");
  const fresh = principal_kind === "person" && !(await holdsGrant(c.env, r.row.id, principalId));
  if (principal_kind !== "link") await putGrant(c.env, c.var.viewer!, r.row.id, principal_kind, principalId, role);
  const seq = await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer: c.var.viewer!, verb: "granted", targetKind: principal_kind === "person" ? "person" : principal_kind === "group" ? "group" : undefined, targetId: principalId || undefined, attrs: { principal_kind, role } });
  if (fresh) {
    // The bell tells them in the app (plans/49), as the email does outside it.
    const { notify } = await import("../social/notify");
    await notify(c.env, seq, [principalId], c.var.viewer!.personId);
    c.executionCtx.waitUntil(emailShare(c.env, { sharerId: c.var.viewer!.personId, personId: principalId, collection: r.row }));
  }
  const g = (await grantsFor(c.env, r.row.id)).find((x) => x.principal_kind === principal_kind && x.principal_id === principalId)!;
  return c.json(await serializeGrant(c.env, g));
});

// Ownership moves only by the owner's hand, and only to someone already on
// the collection, so nobody is handed a collection out of the blue.
sharing.post("/:id/owner", validated("transferOwnership"), requireScope("share"), async (c) => {
  const r = await loadAdmin(c);
  if (r instanceof Response) return r;
  const viewer = c.var.viewer!;
  if (r.row.owner_id !== viewer.personId) return c.json({ error: "forbidden", message: "Only the owner can hand a collection on" }, 403);
  const { person_id } = c.var.validated.body as { person_id: string };
  const p = (await getPerson(c.env, person_id)) ?? (await getPersonByHandle(c.env, person_id.replace(/^@/, "")));
  if (!p) return c.json({ error: "not_found", message: "No such person" }, 404);
  if (p.id === r.row.owner_id) return c.json({ error: "invalid", message: "That is you" }, 400);
  const held = (await grantsFor(c.env, r.row.id)).some((g) => g.principal_kind === "person" && g.principal_id === p.id);
  if (!held) return c.json({ error: "invalid", message: "Add them to the collection first" }, 400);
  const row = await transferOwnership(c.env, viewer, r.row, p.id);
  const seq = await record(c.env, { resourceKind: "entity", resourceId: row.id, viewer, verb: "transferred", targetKind: "person", targetId: p.id, attrs: { from: viewer.personId } });
  const { notify } = await import("../social/notify");
  await notify(c.env, seq, [p.id], viewer.personId);
  return c.json(await serializeSummary(c.env, row, "admin"));
});

sharing.delete("/:id/grants", validated("revoke"), requireScope("share"), async (c) => {
  const r = await loadAdmin(c);
  if (r instanceof Response) return r;
  const body = c.var.validated.body as { principal_kind?: GrantRow["principal_kind"]; principal_id?: string; all?: true };
  if (body.all) {
    // It ends the old link for good, so it is done in the web app; the MCP tool does not take `all` (plans/62, decision 4).
    if (c.var.viewer!.clientId !== "session") return c.json({ error: "forbidden", message: "Removing all access is done in the web app" }, 403);
    await dropAllGrants(c.env, r.row.id);
    await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer: c.var.viewer!, verb: "revoked", attrs: { all: true } });
    return c.body(null, 204);
  }
  if (!body.principal_kind) return c.json({ error: "invalid", message: "principal_kind is required unless all is set" }, 400);
  const kind = body.principal_kind;
  let principalId = body.principal_id ?? "";
  if (kind === "person" && principalId) {
    const p = (await getPerson(c.env, principalId)) ?? (await getPersonByHandle(c.env, principalId));
    if (p) principalId = p.id;
  }
  const n = await dropGrant(c.env, r.row.id, kind, kind === "person" || kind === "group" ? principalId : "");
  if (kind === "link") await c.env.DB.prepare("DELETE FROM link_token WHERE resource_kind = 'entity' AND resource_id = ?").bind(r.row.id).run();
  if (!n) return c.json({ error: "not_found" }, 404);
  await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer: c.var.viewer!, verb: "revoked", attrs: { principal_kind: kind } });
  return c.body(null, 204);
});

sharing.post("/:id/link", validated("createLink"), requireScope("share"), async (c) => {
  const r = await loadAdmin(c);
  if (r instanceof Response) return r;
  const { regenerate, role } = (c.var.validated.body ?? {}) as { regenerate?: boolean; role?: Role };
  const token = await ensureLink(c.env, c.var.viewer!, r.row.id, role ?? "view", Boolean(regenerate));
  await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer: c.var.viewer!, verb: "linked", attrs: { regenerate: Boolean(regenerate) } });
  return c.json({ url: linkUrl(c.env, r.row, token) });
});

sharing.delete("/:id/link", validated("revokeLink"), requireScope("share"), async (c) => {
  const r = await loadAdmin(c);
  if (r instanceof Response) return r;
  await dropGrant(c.env, r.row.id, "link", "");
  await c.env.DB.prepare("DELETE FROM link_token WHERE resource_kind = 'entity' AND resource_id = ?").bind(r.row.id).run();
  await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer: c.var.viewer!, verb: "unlinked" });
  return c.body(null, 204);
});

type PendingRow = { id: string; email: string; role: Role; created_at: string; invited_by: string };

/**
 * Email invites not yet claimed, as an admin sees them: the address only on
 * the invites they sent themselves, since an address is shown only to
 * whoever typed it (plans/44); every invite says who sent it.
 */
async function pendingFor(env: ApiEnv["Bindings"], viewerId: string, rows: PendingRow[]) {
  const people = await peopleById(env, [...new Set(rows.map((r) => r.invited_by))]);
  return rows.map((r) => {
    const by = people.get(r.invited_by);
    return { id: r.id, email: r.invited_by === viewerId ? r.email : null, role: r.role, created_at: r.created_at, ...(by ? { invited_by: serializePerson(by) } : {}) };
  });
}

// ---------------------------------------------------------------- invite links (plans/24)

type Level = "view" | "comment" | "edit";

/** An invite link, made on first ask and kept until regenerated: a collection's at a role, or a person's friend link (plans/26). */
export async function ensureInviteLink(env: ApiEnv["Bindings"], personId: string, resource: { kind: "entity" | "person"; id: string }, role: Level | "friend", regenerate: boolean): Promise<string> {
  const existing = await env.DB.prepare("SELECT token FROM invite_link WHERE resource_kind = ? AND resource_id = ? AND role = ?").bind(resource.kind, resource.id, role).first<{ token: string }>();
  if (existing && !regenerate) return existing.token;
  const token = secret(18);
  await env.DB.prepare(
    `INSERT INTO invite_link (resource_kind, resource_id, role, token, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (resource_kind, resource_id, role) DO UPDATE SET token = excluded.token, created_by = excluded.created_by, created_at = excluded.created_at`,
  )
    .bind(resource.kind, resource.id, role, token, personId, nowIso())
    .run();
  return token;
}

sharing.post("/:id/invite-link", validated("createInviteLink"), requireScope("share"), async (c) => {
  const r = await loadAdmin(c);
  if (r instanceof Response) return r;
  const { role = "view", regenerate } = (c.var.validated.body ?? {}) as { role?: Level; regenerate?: boolean };
  const token = await ensureInviteLink(c.env, c.var.viewer!.personId, { kind: "entity", id: r.row.id }, role, Boolean(regenerate));
  return c.json({ url: `${c.env.PUBLIC_ORIGIN}/i/${token}`, role });
});

/**
 * POST /invites/{token}. A collection's link: the opener joins its people at
 * the link's role, never lower than they had. A person's friend link: a
 * friend request from that person to the opener, who answers it (plans/26).
 */
export const invites = new Hono<ApiEnv>();

/** What an invite link is for, without opening it: the person asking, or the collection, so a landing page can say so before sign-in (plans/26). */
invites.get("/:token", validated("peekInvite"), async (c) => {
  const link = await c.env.DB.prepare("SELECT resource_kind, resource_id, role, created_by FROM invite_link WHERE token = ?").bind(c.req.param("token")).first<{ resource_kind: "entity" | "person"; resource_id: string; role: Level | "friend"; created_by: string }>();
  if (!link) {
    // An emailed invite's own link (plans/44).
    const invite = await findEmailInvite(c.env, c.req.param("token"));
    if (!invite) return c.json({ error: "not_found", message: "This invite is no longer valid" }, 404);
    const { by, ...rest } = await describeEmailInvite(c.env, invite);
    return c.json({ kind: "email", ...rest, ...(by && !by.deleted_at ? { by: serializePerson(by) } : {}) });
  }
  if (link?.resource_kind === "person") {
    const owner = await getPerson(c.env, link.resource_id);
    if (!owner || owner.deleted_at) return c.json({ error: "not_found", message: "This invite link is no longer valid" }, 404);
    return c.json({ kind: "person", person: serializePerson(owner) });
  }
  const row = link && link.role !== "friend" ? await getCollection(c.env, link.resource_id) : null;
  if (!row) return c.json({ error: "not_found", message: "This invite link is no longer valid" }, 404);
  const by = await getPerson(c.env, link!.created_by);
  return c.json({ kind: "collection", collection: { id: row.id, title: parseBody(row).title }, ...(by && !by.deleted_at ? { by: serializePerson(by) } : {}) });
});

invites.post("/:token", validated("acceptInvite"), requireScope("write:social"), async (c) => {
  const viewer = c.var.viewer;
  if (!viewer) return c.json({ error: "unauthenticated" }, 401);
  const link = await c.env.DB.prepare("SELECT resource_kind, resource_id, role, created_by FROM invite_link WHERE token = ?").bind(c.req.param("token")).first<{ resource_kind: "entity" | "person"; resource_id: string; role: Level | "friend"; created_by: string }>();
  if (!link) {
    // An emailed invite (plans/44): the grant, and the invited address added to the account.
    const invite = await findEmailInvite(c.env, c.req.param("token"));
    if (!invite) return c.json({ error: "not_found", message: "This invite is no longer valid" }, 404);
    const accepted = await acceptEmailInvite(c.env, viewer.personId, invite);
    if (!accepted.ok && accepted.reason === "not_found") return c.json({ error: "not_found", message: "This invite is no longer valid" }, 404);
    if (!accepted.ok) return c.json({ error: "conflict", message: "This invite is for an address on another account. Sign in with that address to accept it." }, 409);
    if (invite.kind === "friend") {
      const inviter = (await getPerson(c.env, invite.invitedBy))!;
      return c.json({ kind: "person", person: { ...serializePerson(inviter), relationship: await relationship(c.env, viewer.personId, inviter.id) }, email_added: accepted.emailAdded });
    }
    const role = (await collectionRole(c.env, viewer, invite.collection, null)) ?? invite.role;
    return c.json({ kind: "collection", collection: await serializeSummary(c.env, invite.collection, role), email_added: accepted.emailAdded });
  }
  if (link.resource_kind === "person") {
    const owner = await getPerson(c.env, link.resource_id);
    if (!owner || owner.deleted_at) return c.json({ error: "not_found", message: "This invite link is no longer valid" }, 404);
    // Opening a friend link changes nothing (plans/48): it never shares its
    // owner's things with whoever holds it. The page offers Add to Friends,
    // the opener's own act, which tells the owner, who can add back.
    if (owner.id !== viewer.personId && (await isBlocked(c.env, owner.id, viewer.personId))) return c.json({ error: "not_found", message: "This invite link is no longer valid" }, 404);
    return c.json({ kind: "person", person: { ...serializePerson(owner), relationship: await relationship(c.env, viewer.personId, owner.id) } });
  }
  const row = link.role !== "friend" ? await getCollection(c.env, link.resource_id) : null;
  if (link.role === "friend" || !row) return c.json({ error: "not_found", message: "This invite link is no longer valid" }, 404);
  const held = await collectionRole(c.env, viewer, row, null);
  if (row.owner_id !== viewer.personId && !(held && roleAtLeast(held, link.role))) {
    // Granted in the name of whoever made the link, as if they had added the person by handle.
    await putGrant(c.env, { ...viewer, personId: link.created_by }, row.id, "person", viewer.personId, link.role);
    await record(c.env, { resourceKind: "entity", resourceId: row.id, viewer, verb: "granted", targetKind: "person", targetId: viewer.personId, attrs: { principal_kind: "person", role: link.role, by_invite_link: true } });
  }
  const role = (await collectionRole(c.env, viewer, row, null)) ?? link.role;
  return c.json({ kind: "collection", collection: await serializeSummary(c.env, row, role) });
});

// ---------------------------------------------------------------- invites and requests

const INVITES_PER_HOUR = 20;

async function recentInvites(env: ApiEnv["Bindings"], personId: string): Promise<number> {
  const since = new Date(Date.now() - 3600_000).toISOString();
  const r = await env.DB.prepare("SELECT count(*) AS n FROM pending_grant WHERE invited_by = ? AND created_at > ?").bind(personId, since).first<{ n: number }>();
  return r?.n ?? 0;
}

sharing.post("/:id/invites", validated("invite"), requireScope("share"), async (c) => {
  const r = await loadAdmin(c);
  if (r instanceof Response) return r;
  const viewer = c.var.viewer!;
  const { email, role } = c.var.validated.body as { email: string; role: Role };
  const addr = email.trim().toLowerCase();
  // An address already on a person's account, first or added later, becomes a grant now.
  const known = await personWithEmail(c.env, addr);
  if (known) {
    if (known.id === r.row.owner_id) return c.json({ error: "invalid", message: "That is you" }, 400);
    const { emailShare, holdsGrant } = await import("../email/shared");
    const fresh = !(await holdsGrant(c.env, r.row.id, known.id));
    await putGrant(c.env, viewer, r.row.id, "person", known.id, role);
    if (fresh) c.executionCtx.waitUntil(emailShare(c.env, { sharerId: viewer.personId, personId: known.id, collection: r.row }));
    const seq = await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "granted", targetKind: "person", targetId: known.id, attrs: { principal_kind: "person", role, by_invite: true } });
    const { notify } = await import("../social/notify");
    await notify(c.env, seq, [known.id], viewer.personId);
    const g = (await grantsFor(c.env, r.row.id)).find((x) => x.principal_kind === "person" && x.principal_id === known.id)!;
    return c.json(await serializeGrant(c.env, g), 201);
  }
  if ((await recentInvites(c.env, viewer.personId)) >= INVITES_PER_HOUR) return c.json({ error: "rate_limited", message: `That is ${INVITES_PER_HOUR} invites in an hour, the most allowed. Try again later.` }, 429);
  const { ulid, nowIso } = await import("../db/ids");
  const id = ulid();
  const now = nowIso();
  const { token, hash, expiresAt } = await newInviteToken(now);
  await c.env.DB.prepare("INSERT INTO pending_grant (id, email, resource_kind, resource_id, role, invited_by, created_at, token_hash, expires_at) VALUES (?, ?, 'entity', ?, ?, ?, ?, ?, ?)")
    .bind(id, addr, r.row.id, role, viewer.personId, now, hash, expiresAt)
    .run();
  await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer, verb: "invited", attrs: { role } });
  const { resendMailer } = await import("../auth/email");
  const { isUnsubscribed, unsubscribeHeaders, unsubscribeLinks } = await import("../email/unsubscribe");
  const mailer = resendMailer(c.env);
  // An address that unsubscribed gets no email; the invite still waits, and resolves if they sign up.
  if (mailer && !(await isUnsubscribed(c.env, addr))) {
    const { getPerson } = await import("../auth/people");
    const inviter = await getPerson(c.env, viewer.personId);
    // The invite's own link (plans/44): it opens the invite with any account, or signs in as this address.
    const link = `${c.env.PUBLIC_ORIGIN}/i/${token}`;
    const title = (JSON.parse(r.row.body ?? "{}") as { title?: string }).title ?? "a list";
    const who = `${inviter?.display_name ?? "Someone"} (@${inviter?.handle ?? ""})`;
    const after = inviteFootnote();
    const { page: stop } = await unsubscribeLinks(c.env, addr);
    const footer = "Don't want invites from Menagerie? Unsubscribe:";
    c.executionCtx.waitUntil(
      mailer.send({
        to: addr,
        subject: `${inviter?.display_name ?? "Someone"} shared “${title}” with you`,
        text: `${who} shared “${title}” on Menagerie. Open it here:\n\n${link}\n\n${after}\n\n${footer} ${stop}\n`,
        html: `<p>${who} shared “${title}” on Menagerie. Open it here:</p><p><a href="${link}">${link}</a></p><p style="color:#888">${after}</p><p style="color:#888">Don't want invites from Menagerie? <a href="${stop}">Unsubscribe</a>.</p>`,
        headers: await unsubscribeHeaders(c.env, addr),
      }).catch((err) => console.error("invite send failed", err)),
    );
  }
  return c.json({ id, email: addr, role, created_at: now }, 201);
});

type RequestRow = { id: string; requester_id: string; role: Role; status: string; created_at: string };

/** A collection's open requests for access, oldest first. */
function requestsQuery(env: ApiEnv["Bindings"], collectionId: string) {
  return env.DB.prepare("SELECT * FROM access_request WHERE resource_kind = 'entity' AND resource_id = ? AND status = 'open' ORDER BY created_at").bind(collectionId);
}

/** The requests with who asked. */
async function withRequesters(env: ApiEnv["Bindings"], rows: RequestRow[]) {
  if (rows.length === 0) return [];
  const people = await peopleById(env, rows.map((q) => q.requester_id));
  return rows.map((q) => {
    const p = people.get(q.requester_id);
    return { id: q.id, requester: p ? serializePerson(p) : { id: q.requester_id, handle: "deleted", display_name: "Deleted person" }, role: q.role, status: q.status, created_at: q.created_at };
  });
}

sharing.get("/:id/requests", validated("listAccessRequests"), requireScope("read"), async (c) => {
  const r = await loadAdmin(c);
  if (r instanceof Response) return r;
  return c.json({ items: await withRequesters(c.env, (await requestsQuery(c.env, r.row.id).all<RequestRow>()).results) });
});

sharing.delete("/:id/invites/:invite_id", validated("withdrawInvite"), requireScope("share"), async (c) => {
  const r = await loadAdmin(c);
  if (r instanceof Response) return r;
  const res = await c.env.DB.prepare("DELETE FROM pending_grant WHERE id = ? AND resource_kind = 'entity' AND resource_id = ? AND claimed_at IS NULL").bind(c.var.validated.params.invite_id!, r.row.id).run();
  return res.meta.changes ? c.body(null, 204) : c.json({ error: "not_found" }, 404);
});

sharing.post("/:id/requests", validated("requestAccess"), requireScope("write:social"), async (c) => {
  const row = await getCollection(c.env, c.var.validated.params.id!);
  if (!row) return c.json({ error: "not_found" }, 404);
  const viewer = c.var.viewer!;
  const { role, token } = c.var.validated.body as { role: Role; token?: string };
  const current = await collectionRole(c.env, viewer, row, token ?? null);
  if (!current) return c.json({ error: "not_found" }, 404);
  if (roleAtLeast(current, role) && !token) return c.json({ error: "invalid", message: `You already have ${current}` }, 400);
  const { ulid, nowIso } = await import("../db/ids");
  const existing = await c.env.DB.prepare("SELECT id FROM access_request WHERE resource_kind = 'entity' AND resource_id = ? AND requester_id = ? AND status = 'open'").bind(row.id, viewer.personId).first<{ id: string }>();
  if (existing) return c.json({ error: "conflict", message: "A request is already open" }, 409);
  const id = ulid();
  const now = nowIso();
  await c.env.DB.prepare("INSERT INTO access_request (id, requester_id, resource_kind, resource_id, role, created_at) VALUES (?, ?, 'entity', ?, ?, ?)").bind(id, viewer.personId, row.id, role, now).run();
  const seq = await record(c.env, { resourceKind: "entity", resourceId: row.id, viewer, verb: "requested_access", attrs: { role } });
  const { notify } = await import("../social/notify");
  await notify(c.env, seq, [row.owner_id], viewer.personId);
  const p = await getPerson(c.env, viewer.personId);
  return c.json({ id, requester: serializePerson(p!), role, status: "open", created_at: now }, 201);
});

sharing.post("/:id/requests/:request_id", validated("resolveAccessRequest"), requireScope("share"), async (c) => {
  const r = await loadAdmin(c);
  if (r instanceof Response) return r;
  const q = await c.env.DB.prepare("SELECT * FROM access_request WHERE id = ? AND resource_id = ? AND status = 'open'").bind(c.var.validated.params.request_id!, r.row.id).first<{ id: string; requester_id: string; role: Role; created_at: string }>();
  if (!q) return c.json({ error: "not_found" }, 404);
  const { decision } = c.var.validated.body as { decision: "granted" | "denied" };
  const { nowIso } = await import("../db/ids");
  await c.env.DB.prepare("UPDATE access_request SET status = ?, resolved_at = ? WHERE id = ?").bind(decision, nowIso(), q.id).run();
  const { clearRequestNotice } = await import("../social/notify");
  await clearRequestNotice(c.env, r.row.owner_id, r.row.id, q.requester_id);
  if (decision === "granted") {
    await putGrant(c.env, c.var.viewer!, r.row.id, "person", q.requester_id, q.role);
    const { emailShare } = await import("../email/shared");
    c.executionCtx.waitUntil(emailShare(c.env, { sharerId: c.var.viewer!.personId, personId: q.requester_id, collection: r.row, approved: true }));
    const seq = await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer: c.var.viewer!, verb: "granted", targetKind: "person", targetId: q.requester_id, attrs: { principal_kind: "person", role: q.role, by_request: true } });
    const { notify } = await import("../social/notify");
    await notify(c.env, seq, [q.requester_id], c.var.viewer!.personId);
  }
  const p = await getPerson(c.env, q.requester_id);
  return c.json({ id: q.id, requester: p ? serializePerson(p) : null, role: q.role, status: decision, created_at: q.created_at });
});
