import type { Env } from "../../workers/env";
import { nowIso } from "../db/ids";
import type { EntityRow } from "./store";

// An edit carries its edges (#229, plan 62 item 2.3). Editing a thing stores
// new bytes as a new entity row and points the one item at it (plans/13,
// Edit). What the editor and the item had on the old row comes along in the
// same batch as the repoint, so the edited thing does not look unmarked and
// unlinked:
//
// - the editor's own marks (want, done, own, like); where the editor already
//   has that mark on the new row, the new row's stays and the old one goes;
// - the item's hearts on the thing (like rows remembering this item), from
//   anyone, since the heart belongs to the item; one that would collide with
//   the same person's heart on the new row stays where it is and still
//   counts on the item;
// - the links the editor added, and every link of a thing that was the
//   editor's own (personal scope);
// - the aliases of a thing that was the editor's own, which also carries the
//   credits cache, since that is kept per Wikidata id.
//
// Other people's marks and links stay on the old row, which is still theirs
// to see. A shared row's aliases never move: they name the shared record,
// and the new row's credits are read again on its next open.

const MARK = "mark_key IS NOT NULL";

export function carryStatements(env: Env, editorId: string, itemId: string, old: EntityRow, next: EntityRow): D1PreparedStatement[] {
  const now = nowIso();
  const owned = old.scope !== "" && old.owner_id === editorId;
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(`UPDATE OR IGNORE relation SET to_id = ?, updated_at = ? WHERE from_id = ? AND to_id = ? AND to_kind = 'entity' AND ${MARK}`).bind(next.id, now, editorId, old.id),
    env.DB.prepare(`DELETE FROM relation WHERE from_id = ? AND to_id = ? AND to_kind = 'entity' AND ${MARK}`).bind(editorId, old.id),
    env.DB.prepare("UPDATE OR IGNORE relation SET to_id = ?, updated_at = ? WHERE kind = 'like' AND to_kind = 'entity' AND to_id = ? AND json_extract(attrs, '$.item_id') = ?").bind(next.id, now, old.id, itemId),
    env.DB.prepare(
      `INSERT OR IGNORE INTO entity_anchor (entity_id, url, kind, position, site_name, title, description, image_src, rating, rating_count, fetched_at, added_by, created_at, image_width, image_height, canonical)
       SELECT ?, url, kind, position, site_name, title, description, image_src, rating, rating_count, fetched_at, added_by, created_at, image_width, image_height, canonical
         FROM entity_anchor WHERE entity_id = ? AND (added_by = ? OR ? = 1)`,
    ).bind(next.id, old.id, editorId, owned ? 1 : 0),
    env.DB.prepare("DELETE FROM entity_anchor WHERE entity_id = ? AND (added_by = ? OR ? = 1)").bind(old.id, editorId, owned ? 1 : 0),
  ];
  if (owned && next.scope !== "") {
    stmts.push(env.DB.prepare("UPDATE OR IGNORE entity_alias SET entity_id = ?, scope = ? WHERE entity_id = ?").bind(next.id, next.scope, old.id));
  }
  return stmts;
}
