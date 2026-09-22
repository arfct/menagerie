import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { roleFor, visibilityPreset, type Role } from "../src/access/roleFor";
import type { Viewer } from "../src/auth/viewer";
import { nowIso, secret, ulid } from "../src/db/ids";
import { makePerson } from "./helpers";

// Step 4's exit test: each principal kind at each role, block in each
// direction, the owner, a deleted person, and a logged-out viewer.

const viewerOf = (personId: string): Viewer => ({ personId, clientId: "session", via: null, scopes: ["read"], tokenId: null });

async function resource(ownerId: string) {
  const id = ulid();
  await env.DB.prepare("INSERT INTO entity (id, media_type, content_hash, scope, body, size, owner_id, created_at, updated_at) VALUES (?, 'application/vnd.collections+json', ?, ?, '{}', 2, ?, ?, ?)")
    .bind(id, ulid(), id, ownerId, nowIso(), nowIso())
    .run();
  return { kind: "entity" as const, id, ownerId };
}

async function grant(res: { id: string }, kind: string, principalId: string, role: Role, by: string) {
  await env.DB.prepare("INSERT INTO access_grant (resource_kind, resource_id, principal_kind, principal_id, role, granted_by, created_at) VALUES ('entity', ?, ?, ?, ?, ?, ?)")
    .bind(res.id, kind, principalId, role, by, nowIso())
    .run();
}

async function edge(from: string, to: string, kind: string) {
  await env.DB.prepare("INSERT INTO edge (from_id, to_id, kind, created_at) VALUES (?, ?, ?, ?)").bind(from, to, kind, nowIso()).run();
}

async function befriend(a: string, b: string) {
  await edge(a, b, "friend");
  await edge(b, a, "friend");
}

describe("roleFor", () => {
  it("owner is admin; strangers and logged-out viewers get nothing without grants", async () => {
    const owner = await makePerson("owner");
    const other = await makePerson("other");
    const res = await resource(owner.id);
    expect(await roleFor(env, viewerOf(owner.id), res)).toBe("admin");
    expect(await roleFor(env, viewerOf(other.id), res)).toBeNull();
    expect(await roleFor(env, null, res)).toBeNull();
  });

  const ROLES: Role[] = ["view", "comment", "edit", "admin"];

  it.each(ROLES)("person grant at %s", async (role) => {
    const owner = await makePerson("owner");
    const other = await makePerson("other");
    const third = await makePerson("third");
    const res = await resource(owner.id);
    await grant(res, "person", other.id, role, owner.id);
    expect(await roleFor(env, viewerOf(other.id), res)).toBe(role);
    expect(await roleFor(env, viewerOf(third.id), res)).toBeNull();
  });

  it.each(ROLES)("group grant at %s applies to members only", async (role) => {
    const owner = await makePerson("owner");
    const member = await makePerson("member");
    const outsider = await makePerson("outsider");
    const res = await resource(owner.id);
    const groupId = ulid();
    await env.DB.prepare("INSERT INTO person_group (id, owner_id, name, created_at) VALUES (?, ?, 'crew', ?)").bind(groupId, owner.id, nowIso()).run();
    await env.DB.prepare("INSERT INTO group_member (group_id, person_id, added_by, created_at) VALUES (?, ?, ?, ?)").bind(groupId, member.id, owner.id, nowIso()).run();
    await grant(res, "group", groupId, role, owner.id);
    expect(await roleFor(env, viewerOf(member.id), res)).toBe(role);
    expect(await roleFor(env, viewerOf(outsider.id), res)).toBeNull();
  });

  it.each(ROLES)("friends grant at %s is evaluated at read time", async (role) => {
    const owner = await makePerson("owner");
    const friend = await makePerson("friend");
    const follower = await makePerson("follower");
    const res = await resource(owner.id);
    await grant(res, "friends", "", role, owner.id);
    await edge(follower.id, owner.id, "follow");
    expect(await roleFor(env, viewerOf(friend.id), res)).toBeNull();
    await befriend(owner.id, friend.id);
    expect(await roleFor(env, viewerOf(friend.id), res)).toBe(role);
    expect(await roleFor(env, viewerOf(follower.id), res)).toBeNull();
    expect(await roleFor(env, null, res)).toBeNull();
  });

  it.each(ROLES)("link grant at %s needs the current token", async (role) => {
    const owner = await makePerson("owner");
    const res = await resource(owner.id);
    const token = secret();
    await env.DB.prepare("INSERT INTO link_token (resource_kind, resource_id, token, created_at) VALUES ('entity', ?, ?, ?)").bind(res.id, token, nowIso()).run();
    await grant(res, "link", "", role, owner.id);
    expect(await roleFor(env, null, res, { linkToken: token })).toBe(role);
    expect(await roleFor(env, null, res, { linkToken: "stale" })).toBeNull();
    expect(await roleFor(env, null, res)).toBeNull();
  });

  it.each(ROLES)("public grant at %s applies to everyone including logged out", async (role) => {
    const owner = await makePerson("owner");
    const other = await makePerson("other");
    const res = await resource(owner.id);
    await grant(res, "public", "", role, owner.id);
    expect(await roleFor(env, null, res)).toBe(role);
    expect(await roleFor(env, viewerOf(other.id), res)).toBe(role);
  });

  it("takes the highest matching grant", async () => {
    const owner = await makePerson("owner");
    const friend = await makePerson("friend");
    const res = await resource(owner.id);
    await befriend(owner.id, friend.id);
    await grant(res, "public", "", "view", owner.id);
    await grant(res, "friends", "", "comment", owner.id);
    await grant(res, "person", friend.id, "edit", owner.id);
    expect(await roleFor(env, viewerOf(friend.id), res)).toBe("edit");
    expect(await roleFor(env, null, res)).toBe("view");
  });

  it("block in either direction wins over every grant", async () => {
    const owner = await makePerson("owner");
    const blockedByOwner = await makePerson("b1");
    const blockerOfOwner = await makePerson("b2");
    const res = await resource(owner.id);
    await grant(res, "public", "", "edit", owner.id);
    await grant(res, "person", blockedByOwner.id, "admin", owner.id);
    await grant(res, "person", blockerOfOwner.id, "admin", owner.id);
    await edge(owner.id, blockedByOwner.id, "block");
    await edge(blockerOfOwner.id, owner.id, "block");
    expect(await roleFor(env, viewerOf(blockedByOwner.id), res)).toBeNull();
    expect(await roleFor(env, viewerOf(blockerOfOwner.id), res)).toBeNull();
    // A logged-out viewer cannot be identified as blocked; public still applies (plans/03, Calibration).
    expect(await roleFor(env, null, res)).toBe("edit");
  });

  it("a deleted person's session yields no viewer, so they read as logged out", async () => {
    const owner = await makePerson("owner");
    const gone = await makePerson("gone");
    const res = await resource(owner.id);
    await grant(res, "person", gone.id, "edit", owner.id);
    await env.DB.prepare("UPDATE person SET deleted_at = ? WHERE id = ?").bind(nowIso(), gone.id).run();
    const { viewerFromBearer } = await import("../src/auth/viewer");
    expect(await viewerFromBearer(env.DB, gone.token)).toBeNull();
    expect(await roleFor(env, null, res)).toBeNull();
  });

  it("reads presets from grant lists", () => {
    expect(visibilityPreset([])).toBe("private");
    expect(visibilityPreset([{ principal_kind: "link", role: "view" }])).toBe("link");
    expect(visibilityPreset([{ principal_kind: "friends", role: "comment" }])).toBe("friends");
    expect(visibilityPreset([{ principal_kind: "public", role: "view" }, { principal_kind: "person", role: "edit" }])).toBe("public");
    expect(visibilityPreset([{ principal_kind: "person", role: "edit" }])).toBe("custom");
  });
});
