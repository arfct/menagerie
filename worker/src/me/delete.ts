import type { Env } from "../../workers/env";
import { deleteCollection } from "../collections/store";
import { LIST_MEDIA_TYPE } from "../entities/types";
import { purgePersonStatements } from "../trash/store";


// Account deletion (plans/03, Safety): hard-deletes owned collections and
// annotations, tombstones comments on others' lists, deletes every social
// row naming the person, releases the handle. Personal-scope entities (what
// they wrote, their contacts and marbles) go with their R2 bytes and drawn
// covers, and so do the items in others' collections that held them
// (plans/62, 1.7). Entities the person stored in a shared (global) scope
// stay for the others who hold them, with no owner.

export async function deleteAccount(env: Env, personId: string): Promise<void> {
  const collections = await env.DB.prepare("SELECT id FROM entity WHERE media_type = ? AND owner_id = ?").bind(LIST_MEDIA_TYPE, personId).all<{ id: string }>();
  for (const c of collections.results) await deleteCollection(env, c.id);
  // The R2 objects of their personal-scope things, read before the rows go.
  const stored = await env.DB.prepare("SELECT r2_key, preview_key FROM entity WHERE scope = ? AND (r2_key IS NOT NULL OR preview_key IS NOT NULL)").bind(personId).all<{ r2_key: string | null; preview_key: string | null }>();
  const objects = stored.results.flatMap((r) => [r.r2_key, r.preview_key?.startsWith("preview/") ? r.preview_key : null]).filter((k): k is string => !!k);

  await env.DB.batch([
    // Recently deleted: what they deleted and what was removed from their collections goes for good.
    ...purgePersonStatements(env, personId),
    // Comments elsewhere become tombstones; every other authored relation goes.
    env.DB.prepare("UPDATE relation SET attrs = json_set(coalesce(attrs, '{}'), '$.tombstoned', json('true'), '$.body', ''), author_id = '' WHERE kind = 'comment' AND author_id = ?").bind(personId),
    env.DB.prepare("DELETE FROM relation WHERE author_id = ?").bind(personId),
    // Marks others set on their profile (plans/25), whose node goes with them.
    env.DB.prepare("DELETE FROM relation WHERE to_id = ?").bind(personId),
    env.DB.prepare("DELETE FROM access_grant WHERE resource_kind = 'entity' AND resource_id = ?").bind(personId),
    // Personal-scope entities are theirs alone; shared ones lose their owner.
    // What pointed at them goes first: items, marks, and anchors on them, wherever they sit.
    env.DB.prepare("DELETE FROM relation WHERE to_id IN (SELECT id FROM entity WHERE scope = ?)").bind(personId),
    env.DB.prepare("DELETE FROM entity_anchor WHERE entity_id IN (SELECT id FROM entity WHERE scope = ?)").bind(personId),
    env.DB.prepare("DELETE FROM entity_alias WHERE scope = ?").bind(personId),
    env.DB.prepare("DELETE FROM entity WHERE scope = ? OR (media_type = ? AND owner_id = ?)").bind(personId, LIST_MEDIA_TYPE, personId),
    env.DB.prepare("UPDATE entity SET owner_id = '' WHERE owner_id = ?").bind(personId),
    env.DB.prepare("DELETE FROM entity_override WHERE person_id = ?").bind(personId),
    // Social rows naming the person.
    env.DB.prepare("DELETE FROM access_grant WHERE principal_kind = 'person' AND principal_id = ?").bind(personId),
    env.DB.prepare("DELETE FROM access_grant WHERE principal_kind = 'group' AND principal_id IN (SELECT id FROM person_group WHERE owner_id = ?)").bind(personId),
    env.DB.prepare("DELETE FROM pending_grant WHERE invited_by = ?").bind(personId),
    env.DB.prepare("DELETE FROM access_request WHERE requester_id = ?").bind(personId),
    env.DB.prepare("DELETE FROM report WHERE reporter_id = ?").bind(personId),
    env.DB.prepare("DELETE FROM webhook WHERE person_id = ?").bind(personId),
    env.DB.prepare("DELETE FROM idempotency_key WHERE person_id = ?").bind(personId),
    env.DB.prepare("UPDATE activity SET actor_id = '' WHERE actor_id = ?").bind(personId),
    env.DB.prepare("DELETE FROM activity WHERE target_kind = 'person' AND target_id = ?").bind(personId),
    env.DB.prepare("DELETE FROM handle_redirect WHERE person_id = ?").bind(personId),
    // The person row: cascades auth_identity, session, edge, person_group (and its members), group_member, oauth_token, notification.
    env.DB.prepare("DELETE FROM person WHERE id = ?").bind(personId),
  ]);
  // R2 deletes take up to 1,000 keys a call; the rows are gone, so a key missed here is unreachable, not exposed.
  for (let i = 0; i < objects.length; i += 1000) await env.BYTES.delete(objects.slice(i, i + 1000));
}
