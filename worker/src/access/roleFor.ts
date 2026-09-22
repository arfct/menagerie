import type { Env } from "../../workers/env";
import type { Viewer } from "../auth/viewer";

// The one access function (plans/03, Access). Owner is admin; a block in
// either direction between viewer and owner is none; otherwise the highest
// matching grant across person, group, friends, link, and public. Every
// read, including bytes, comes through here. It takes the person from the
// viewer and nothing else, so an agent sees what its person sees.

export type Role = "view" | "comment" | "edit" | "admin";
export const ROLE_ORDER: Role[] = ["view", "comment", "edit", "admin"];

export function roleAtLeast(role: Role | null, needed: Role): boolean {
  return role !== null && ROLE_ORDER.indexOf(role) >= ROLE_ORDER.indexOf(needed);
}

export function maxRole(a: Role | null, b: Role | null): Role | null {
  if (a === null) return b;
  if (b === null) return a;
  return ROLE_ORDER.indexOf(a) >= ROLE_ORDER.indexOf(b) ? a : b;
}

export interface Resource {
  kind: "entity";
  id: string;
  ownerId: string;
}

export interface RoleOptions {
  /** A link token presented with the request, for (link, role) grants. */
  linkToken?: string | null;
}

export async function isBlocked(env: Env, a: string, b: string): Promise<boolean> {
  if (a === b) return false;
  const row = await env.DB.prepare(
    "SELECT 1 AS x FROM edge WHERE kind = 'block' AND ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)) LIMIT 1",
  )
    .bind(a, b, b, a)
    .first();
  return row !== null;
}

export async function areFriends(env: Env, a: string, b: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT 1 AS x FROM edge WHERE kind = 'friend' AND from_id = ? AND to_id = ? LIMIT 1").bind(a, b).first();
  return row !== null;
}

export async function roleFor(env: Env, viewer: Viewer | null, resource: Resource, opts: RoleOptions = {}): Promise<Role | null> {
  const personId = viewer?.personId ?? null;
  if (personId && personId === resource.ownerId) return "admin";
  if (personId && (await isBlocked(env, personId, resource.ownerId))) return null;

  const grants = await env.DB.prepare(
    "SELECT principal_kind, principal_id, role FROM access_grant WHERE resource_kind = ? AND resource_id = ?",
  )
    .bind(resource.kind, resource.id)
    .all<{ principal_kind: string; principal_id: string; role: Role }>();
  if (grants.results.length === 0) return null;

  let best: Role | null = null;
  let groupIds: Set<string> | null = null;
  let friends: boolean | null = null;
  let linkOk: boolean | null = null;

  for (const g of grants.results) {
    switch (g.principal_kind) {
      case "public":
        best = maxRole(best, g.role);
        break;
      case "link":
        if (!opts.linkToken) break;
        if (linkOk === null) {
          const row = await env.DB.prepare("SELECT token FROM link_token WHERE resource_kind = ? AND resource_id = ?").bind(resource.kind, resource.id).first<{ token: string }>();
          linkOk = row !== null && row.token === opts.linkToken;
        }
        if (linkOk) best = maxRole(best, g.role);
        break;
      case "person":
        if (personId && g.principal_id === personId) best = maxRole(best, g.role);
        break;
      case "friends":
        if (!personId) break;
        if (friends === null) friends = await areFriends(env, resource.ownerId, personId);
        if (friends) best = maxRole(best, g.role);
        break;
      case "group": {
        if (!personId) break;
        if (groupIds === null) {
          const rows = await env.DB.prepare("SELECT group_id FROM group_member WHERE person_id = ?").bind(personId).all<{ group_id: string }>();
          groupIds = new Set(rows.results.map((r) => r.group_id));
        }
        if (groupIds.has(g.principal_id)) best = maxRole(best, g.role);
        break;
      }
    }
    if (best === "admin") break;
  }
  return best;
}

/** How a collection's grants read as a preset in the UI. */
export function visibilityPreset(grants: { principal_kind: string; role: Role }[]): "private" | "link" | "friends" | "public" | "custom" {
  if (grants.length === 0) return "private";
  const kinds = new Set(grants.map((g) => g.principal_kind));
  if (kinds.has("public")) return "public";
  if (kinds.size === 1 && kinds.has("link")) return "link";
  if (kinds.size === 1 && kinds.has("friends")) return "friends";
  return "custom";
}
