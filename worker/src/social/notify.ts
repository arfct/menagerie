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
