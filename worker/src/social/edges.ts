import type { Env } from "../../workers/env";
import { nowIso } from "../db/ids";

// The graph (plans/03, Graph): follow is one-way; friend is two rows after
// accept; block is one-way, deletes every other edge between the two, and
// hides each from the other everywhere.

export type EdgeKind = "follow" | "friend_request" | "friend" | "block";

export async function hasEdge(env: Env, from: string, to: string, kind: EdgeKind): Promise<boolean> {
  return (await env.DB.prepare("SELECT 1 AS x FROM edge WHERE from_id = ? AND to_id = ? AND kind = ?").bind(from, to, kind).first()) !== null;
}

export async function putEdge(env: Env, from: string, to: string, kind: EdgeKind): Promise<boolean> {
  const r = await env.DB.prepare("INSERT OR IGNORE INTO edge (from_id, to_id, kind, created_at) VALUES (?, ?, ?, ?)").bind(from, to, kind, nowIso()).run();
  return r.meta.changes > 0;
}

export async function dropEdge(env: Env, from: string, to: string, kind: EdgeKind): Promise<boolean> {
  const r = await env.DB.prepare("DELETE FROM edge WHERE from_id = ? AND to_id = ? AND kind = ?").bind(from, to, kind).run();
  return r.meta.changes > 0;
}

export type FriendOutcome = "requested" | "accepted" | "already_friends" | "already_requested";

/** Sends a request, or accepts one they already sent. */
export async function friendRequest(env: Env, me: string, them: string): Promise<FriendOutcome> {
  if (await hasEdge(env, me, them, "friend")) return "already_friends";
  if (await hasEdge(env, them, me, "friend_request")) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM edge WHERE from_id = ? AND to_id = ? AND kind = 'friend_request'").bind(them, me),
      env.DB.prepare("INSERT OR IGNORE INTO edge (from_id, to_id, kind, created_at) VALUES (?, ?, 'friend', ?)").bind(me, them, nowIso()),
      env.DB.prepare("INSERT OR IGNORE INTO edge (from_id, to_id, kind, created_at) VALUES (?, ?, 'friend', ?)").bind(them, me, nowIso()),
    ]);
    return "accepted";
  }
  const created = await putEdge(env, me, them, "friend_request");
  return created ? "requested" : "already_requested";
}

/** Withdraws a request, declines one, or ends a friendship. */
export async function unfriend(env: Env, me: string, them: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM edge WHERE kind IN ('friend', 'friend_request') AND ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?))").bind(me, them, them, me),
  ]);
}

/** Blocks: every other edge between the two goes, and the block is written. */
export async function block(env: Env, me: string, them: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM edge WHERE kind <> 'block' AND ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?))").bind(me, them, them, me),
    env.DB.prepare("DELETE FROM relation WHERE kind = 'follows' AND author_id = ? AND to_id IN (SELECT id FROM entity WHERE owner_id = ?)").bind(me, them),
    env.DB.prepare("DELETE FROM relation WHERE kind = 'follows' AND author_id = ? AND to_id IN (SELECT id FROM entity WHERE owner_id = ?)").bind(them, me),
    env.DB.prepare("DELETE FROM access_grant WHERE principal_kind = 'person' AND ((principal_id = ? AND resource_id IN (SELECT id FROM entity WHERE owner_id = ?)) OR (principal_id = ? AND resource_id IN (SELECT id FROM entity WHERE owner_id = ?)))").bind(me, them, them, me),
    env.DB.prepare("INSERT OR IGNORE INTO edge (from_id, to_id, kind, created_at) VALUES (?, ?, 'block', ?)").bind(me, them, nowIso()),
  ]);
}

export async function friendsOf(env: Env, personId: string): Promise<string[]> {
  const rows = await env.DB.prepare("SELECT to_id FROM edge WHERE from_id = ? AND kind = 'friend'").bind(personId).all<{ to_id: string }>();
  return rows.results.map((r) => r.to_id);
}

export async function followingOf(env: Env, personId: string): Promise<string[]> {
  const rows = await env.DB.prepare("SELECT to_id FROM edge WHERE from_id = ? AND kind = 'follow'").bind(personId).all<{ to_id: string }>();
  return rows.results.map((r) => r.to_id);
}

/** Ids blocked by or blocking the person, for filtering lists. */
export async function blockedSet(env: Env, personId: string): Promise<Set<string>> {
  const rows = await env.DB.prepare("SELECT from_id, to_id FROM edge WHERE kind = 'block' AND (from_id = ? OR to_id = ?)").bind(personId, personId).all<{ from_id: string; to_id: string }>();
  return new Set(rows.results.map((r) => (r.from_id === personId ? r.to_id : r.from_id)));
}
