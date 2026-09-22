import { Hono } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { isBlocked } from "../access/roleFor";
import { getPersonByHandle, serializePerson } from "../auth/people";

// /api/people: profiles and the viewer's relationship to a person. Follow,
// friend, block, search, and overlap arrive in step 11; this is what the UI
// needs to show a profile page.

export const people = new Hono<ApiEnv>();

export async function relationship(env: ApiEnv["Bindings"], viewerId: string | null, personId: string) {
  const none = { following: false, followed_by: false, friend: false, friend_requested: false, friend_request_received: false, blocked: false };
  if (!viewerId || viewerId === personId) return none;
  const rows = await env.DB.prepare("SELECT from_id, to_id, kind FROM edge WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)")
    .bind(viewerId, personId, personId, viewerId)
    .all<{ from_id: string; to_id: string; kind: string }>();
  const has = (from: string, kind: string) => rows.results.some((r) => r.from_id === from && r.kind === kind);
  return {
    following: has(viewerId, "follow"),
    followed_by: has(personId, "follow"),
    friend: has(viewerId, "friend"),
    friend_requested: has(viewerId, "friend_request"),
    friend_request_received: has(personId, "friend_request"),
    blocked: has(viewerId, "block"),
  };
}

people.get("/:handle", validated("getPerson"), async (c) => {
  const person = await getPersonByHandle(c.env, c.var.validated.params.handle!);
  if (!person) return c.json({ error: "not_found" }, 404);
  const viewerId = c.var.viewer?.personId ?? null;
  // A blocked viewer sees nothing of the person, in either direction.
  if (viewerId && (await isBlocked(c.env, viewerId, person.id))) return c.json({ error: "not_found" }, 404);
  return c.json({ ...serializePerson(person), relationship: await relationship(c.env, viewerId, person.id) });
});
