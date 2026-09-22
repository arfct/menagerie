import { Hono } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { getPerson, getPersonByHandle, serializePerson, type PersonRow } from "../auth/people";
import { requireScope } from "../auth/viewer";
import { nowIso, ulid } from "../db/ids";

// Groups: a named set of people owned by one of them, a share target
// (plans/03, Graph). Members may add others when the owner allows it.

export const groups = new Hono<ApiEnv>();

interface GroupRow { id: string; owner_id: string; name: string; members_can_add: number; created_at: string }

async function serializeGroup(env: ApiEnv["Bindings"], g: GroupRow) {
  const owner = await getPerson(env, g.owner_id);
  const members = await env.DB.prepare("SELECT p.* FROM group_member m JOIN person p ON p.id = m.person_id WHERE m.group_id = ? AND p.deleted_at IS NULL ORDER BY p.handle").bind(g.id).all<PersonRow>();
  return { id: g.id, owner: owner ? serializePerson(owner) : { id: g.owner_id, handle: "deleted", display_name: "Deleted person" }, name: g.name, members_can_add: Boolean(g.members_can_add), members: members.results.map(serializePerson) };
}

async function load(env: ApiEnv["Bindings"], id: string, personId: string): Promise<{ group: GroupRow; owner: boolean; member: boolean } | null> {
  const group = await env.DB.prepare("SELECT * FROM person_group WHERE id = ?").bind(id).first<GroupRow>();
  if (!group) return null;
  const member = (await env.DB.prepare("SELECT 1 AS x FROM group_member WHERE group_id = ? AND person_id = ?").bind(id, personId).first()) !== null;
  return { group, owner: group.owner_id === personId, member };
}

async function addMembers(env: ApiEnv["Bindings"], groupId: string, handles: string[], by: string): Promise<string[]> {
  const missing: string[] = [];
  for (const h of handles) {
    const p = await getPersonByHandle(env, h);
    if (!p) {
      missing.push(h);
      continue;
    }
    await env.DB.prepare("INSERT OR IGNORE INTO group_member (group_id, person_id, added_by, created_at) VALUES (?, ?, ?, ?)").bind(groupId, p.id, by, nowIso()).run();
  }
  return missing;
}

groups.get("/", validated("listGroups"), requireScope("read"), async (c) => {
  const me = c.var.viewer!.personId;
  const rows = await c.env.DB.prepare("SELECT DISTINCT g.* FROM person_group g LEFT JOIN group_member m ON m.group_id = g.id WHERE g.owner_id = ? OR m.person_id = ? ORDER BY g.name").bind(me, me).all<GroupRow>();
  return c.json({ items: await Promise.all(rows.results.map((g) => serializeGroup(c.env, g))) });
});

groups.post("/", validated("createGroup"), requireScope("write:social"), async (c) => {
  const { name, members_can_add, members } = c.var.validated.body as { name: string; members_can_add?: boolean; members?: string[] };
  const id = ulid();
  const me = c.var.viewer!.personId;
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO person_group (id, owner_id, name, members_can_add, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, me, name, members_can_add ? 1 : 0, nowIso()),
    c.env.DB.prepare("INSERT INTO group_member (group_id, person_id, added_by, created_at) VALUES (?, ?, ?, ?)").bind(id, me, me, nowIso()),
  ]);
  const missing = await addMembers(c.env, id, members ?? [], me);
  const group = (await c.env.DB.prepare("SELECT * FROM person_group WHERE id = ?").bind(id).first<GroupRow>())!;
  c.header("X-Missing-Handles", missing.join(" "));
  return c.json(await serializeGroup(c.env, group), 201);
});

groups.get("/:id", validated("getGroup"), requireScope("read"), async (c) => {
  const g = await load(c.env, c.var.validated.params.id!, c.var.viewer!.personId);
  if (!g || (!g.owner && !g.member)) return c.json({ error: "not_found" }, 404);
  return c.json(await serializeGroup(c.env, g.group));
});

groups.delete("/:id", validated("deleteGroup"), requireScope("write:social"), async (c) => {
  const g = await load(c.env, c.var.validated.params.id!, c.var.viewer!.personId);
  if (!g || (!g.owner && !g.member)) return c.json({ error: "not_found" }, 404);
  if (!g.owner) return c.json({ error: "forbidden", message: "Only the owner deletes a group" }, 403);
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM access_grant WHERE principal_kind = 'group' AND principal_id = ?").bind(g.group.id),
    c.env.DB.prepare("DELETE FROM person_group WHERE id = ?").bind(g.group.id),
  ]);
  return c.body(null, 204);
});

groups.post("/:id/members", validated("addToGroup"), requireScope("write:social"), async (c) => {
  const g = await load(c.env, c.var.validated.params.id!, c.var.viewer!.personId);
  if (!g || (!g.owner && !g.member)) return c.json({ error: "not_found" }, 404);
  if (!g.owner && !g.group.members_can_add) return c.json({ error: "forbidden", message: "Only the owner adds members to this group" }, 403);
  const { members } = c.var.validated.body as { members: string[] };
  const missing = await addMembers(c.env, g.group.id, members, c.var.viewer!.personId);
  c.header("X-Missing-Handles", missing.join(" "));
  return c.json(await serializeGroup(c.env, g.group));
});

groups.delete("/:id/members/:handle", validated("removeFromGroup"), requireScope("write:social"), async (c) => {
  const g = await load(c.env, c.var.validated.params.id!, c.var.viewer!.personId);
  if (!g || (!g.owner && !g.member)) return c.json({ error: "not_found" }, 404);
  const p = await getPersonByHandle(c.env, c.var.validated.params.handle!);
  if (!p) return c.json({ error: "not_found" }, 404);
  const self = p.id === c.var.viewer!.personId;
  if (!g.owner && !self) return c.json({ error: "forbidden", message: "Members may only remove themselves" }, 403);
  if (p.id === g.group.owner_id) return c.json({ error: "invalid", message: "The owner cannot leave; delete the group" }, 400);
  await c.env.DB.prepare("DELETE FROM group_member WHERE group_id = ? AND person_id = ?").bind(g.group.id, p.id).run();
  return c.body(null, 204);
});
