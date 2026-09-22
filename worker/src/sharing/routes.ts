import { Hono, type Context } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { roleAtLeast, type Role } from "../access/roleFor";
import { record } from "../activity/log";
import { getPerson, getPersonByHandle, serializePerson } from "../auth/people";
import { requireScope } from "../auth/viewer";
import { collectionRole, dropAllGrants, dropGrant, ensureLink, getCollection, grantsFor, linkTokenFor, linkUrl, putGrant, type CollectionRow, type GrantRow } from "../collections/store";

// Grants, links, and the ACL view on a collection. Invites and access
// requests arrive in step 11. Confirmation for public grants and revoke-all
// is the MCP layer's (step 6); the API performs what a session asks.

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
  const pending = await c.env.DB.prepare("SELECT id, email, role, created_at FROM pending_grant WHERE resource_kind = 'entity' AND resource_id = ? AND claimed_at IS NULL").bind(r.row.id).all();
  return c.json({
    grants: await Promise.all(grants.map((g) => serializeGrant(c.env, g))),
    link: token ? linkUrl(c.env, r.row.id, token) : null,
    pending: pending.results,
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
  if (principal_kind !== "link") await putGrant(c.env, c.var.viewer!, r.row.id, principal_kind, principalId, role);
  await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer: c.var.viewer!, verb: "granted", targetKind: principal_kind === "person" ? "person" : principal_kind === "group" ? "group" : undefined, targetId: principalId || undefined, attrs: { principal_kind, role } });
  const g = (await grantsFor(c.env, r.row.id)).find((x) => x.principal_kind === principal_kind && x.principal_id === principalId)!;
  return c.json(await serializeGrant(c.env, g));
});

sharing.delete("/:id/grants", validated("revoke"), requireScope("share"), async (c) => {
  const r = await loadAdmin(c);
  if (r instanceof Response) return r;
  const body = c.var.validated.body as { principal_kind?: GrantRow["principal_kind"]; principal_id?: string; all?: true };
  if (body.all) {
    await dropAllGrants(c.env, r.row.id);
    await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer: c.var.viewer!, verb: "revoked", attrs: { all: true } });
    return c.body(null, 204);
  }
  const kind = body.principal_kind!;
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
  return c.json({ url: linkUrl(c.env, r.row.id, token) });
});

sharing.delete("/:id/link", validated("revokeLink"), requireScope("share"), async (c) => {
  const r = await loadAdmin(c);
  if (r instanceof Response) return r;
  await dropGrant(c.env, r.row.id, "link", "");
  await c.env.DB.prepare("DELETE FROM link_token WHERE resource_kind = 'entity' AND resource_id = ?").bind(r.row.id).run();
  await record(c.env, { resourceKind: "entity", resourceId: r.row.id, viewer: c.var.viewer!, verb: "unlinked" });
  return c.body(null, 204);
});
