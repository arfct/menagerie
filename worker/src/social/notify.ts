import type { Env } from "../../workers/env";
import { nowIso, ulid } from "../db/ids";
import { chunked, placeholders } from "../db/d1";

// Notifications are written in the same request as the activity row
// (decision 7, plans/07). recipients() decides who hears about a verb;
// notify() writes the rows, never to the actor.

export async function notify(env: Env, activitySeq: number, personIds: Iterable<string>, exclude: string | null): Promise<number> {
  const ids = [...new Set(personIds)].filter((id) => id && id !== exclude);
  if (ids.length === 0) return 0;
  const now = nowIso();
  for (const batch of chunked(ids, 4)) {
    await env.DB.prepare(`INSERT INTO notification (id, person_id, activity_seq, created_at) VALUES ${placeholders(batch.length, 4)}`)
      .bind(...batch.flatMap((p) => [ulid(), p, activitySeq, now]))
      .run();
  }
  return ids.length;
}

/**
 * The notifications that ask for the person's attention, which the bell shows
 * (plans/49): a collection shared with them, whether directly, by an emailed
 * invite to an address they hold, or by approving their request; a collection
 * handed to them as its owner; and someone
 * asking for access to one of theirs. Comments, likes, accepted invites, and
 * friend adds are news, which Sharing and the collection already tell. A SQL
 * condition over the notification as `n` and its activity as `a`.
 */
export const NEEDS_ATTENTION = "((a.verb IN ('granted', 'transferred') AND a.target_kind = 'person' AND a.target_id = n.person_id) OR a.verb = 'requested_access')";

/** Marks read the owner's notice of a request once it's answered, wherever it was answered. */
export async function clearRequestNotice(env: Env, ownerId: string, collectionId: string, requesterId: string): Promise<void> {
  await env.DB.prepare(
    `UPDATE notification SET read_at = ? WHERE person_id = ? AND read_at IS NULL
        AND activity_seq IN (SELECT seq FROM activity WHERE verb = 'requested_access' AND resource_kind = 'entity' AND resource_id = ? AND actor_id = ?)`,
  )
    .bind(nowIso(), ownerId, collectionId, requesterId)
    .run();
}

/** People with a follows relation on the collection. */
export async function followersOf(env: Env, collectionId: string): Promise<string[]> {
  const rows = await env.DB.prepare("SELECT author_id FROM relation WHERE kind = 'follows' AND to_id = ?").bind(collectionId).all<{ author_id: string }>();
  return rows.results.map((r) => r.author_id);
}

/** People named by person grants on the collection. */
export async function granteesOf(env: Env, collectionId: string): Promise<string[]> {
  const rows = await env.DB.prepare("SELECT principal_id FROM access_grant WHERE resource_kind = 'entity' AND resource_id = ? AND principal_kind = 'person'").bind(collectionId).all<{ principal_id: string }>();
  return rows.results.map((r) => r.principal_id);
}
