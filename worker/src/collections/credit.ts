import type { Env } from "../../workers/env";
import { getPerson } from "../auth/people";
import type { Viewer } from "../auth/viewer";
import { collectionRole, ensureSlug, getCollection, parseBody, type ItemSource } from "./store";

/**
 * The source a thing saved from someone's collection credits (plans/37): the
 * person who added it there, and their collection by name and link when it is
 * public. A private or shared list is never named, since the credit shows
 * wherever the saved item does. Null when the viewer can't see the item, it
 * doesn't hold this thing, or the viewer added it themselves.
 */
export async function creditFrom(env: Env, viewer: Viewer, itemId: string, entityId: string): Promise<ItemSource | null> {
  const item = await env.DB.prepare("SELECT from_id, to_id, author_id FROM relation WHERE kind = 'member' AND id = ?").bind(itemId).first<{ from_id: string; to_id: string; author_id: string }>();
  if (!item || item.to_id !== entityId || item.author_id === viewer.personId) return null;
  const collection = await getCollection(env, item.from_id);
  if (!collection || !(await collectionRole(env, viewer, collection))) return null;
  const adder = await getPerson(env, item.author_id);
  if (!adder) return null;
  const credit: ItemSource = { person_id: adder.id };
  const isPublic = await env.DB.prepare("SELECT 1 AS x FROM access_grant WHERE resource_kind = 'entity' AND resource_id = ? AND principal_kind = 'public'").bind(collection.id).first();
  const owner = isPublic && collection.subtype !== "saved" ? await getPerson(env, collection.owner_id) : null;
  if (owner) {
    credit.name = parseBody(collection).title;
    credit.url = `${env.PUBLIC_ORIGIN}/@${owner.handle}/${await ensureSlug(env, collection)}`;
  }
  return credit;
}
