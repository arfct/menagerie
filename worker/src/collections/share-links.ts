import type { Env } from "../../workers/env";
import { roleAtLeast } from "../access/roleFor";
import { getPerson } from "../auth/people";
import type { Viewer } from "../auth/viewer";
import { sha256Hex } from "../db/ids";
import { isPublicRecord } from "../entities/access";
import type { EntityRow } from "../entities/store";
import { LIST_MEDIA_TYPE } from "../entities/types";
import { thingSegment } from "../slug";
import { collectionRole, ensureSlug, linkTokenFor, referenceHolds, type CollectionRow } from "./store";

// Where a thing can be sent (plans/69, Sharing in a collection). A public
// record opens at its own address. Anything else opens only through a
// collection, so it is sent at its address inside one that the person it is
// sent to can open: a public one, or one shared by link, with its key.

export interface ShareLinks {
  /** The thing's own address, when anyone may open it there. */
  standalone: string | null;
  collections: { id: string; title: string; url: string }[];
}

/**
 * The addresses `viewer` can send `row` at. Only collections they own, were
 * given, or opened by link are named: which other public collections hold a
 * thing is not told (plans/05). A key is given to an admin, who can read it
 * in the share settings, and to a visitor who came with it.
 */
export async function shareLinks(env: Env, viewer: Viewer | null, row: EntityRow, linkTokens: string[]): Promise<ShareLinks> {
  const segment = thingSegment(row);
  const standalone = isPublicRecord(row) ? `${env.PUBLIC_ORIGIN}/e/${segment}` : null;
  const keys = new Map(await Promise.all(linkTokens.map(async (k) => [await sha256Hex(k), k] as const)));
  const me = viewer?.personId ?? null;
  const held = await env.DB.prepare(
    `SELECT c.*, lt.token_hash AS key_hash, lt.token AS clear_key,
       EXISTS (SELECT 1 FROM access_grant g WHERE g.resource_kind = 'entity' AND g.resource_id = c.id AND g.principal_kind = 'public') AS is_public,
       EXISTS (SELECT 1 FROM access_grant g WHERE g.resource_kind = 'entity' AND g.resource_id = c.id AND g.principal_kind = 'link') AS by_link
     FROM relation r
     JOIN entity c ON c.id = r.from_id
     JOIN entity t ON t.id = r.to_id
     LEFT JOIN link_token lt ON lt.resource_kind = 'entity' AND lt.resource_id = c.id
     WHERE r.kind = 'member' AND r.to_id = ?1 AND c.media_type = ?2 AND c.deleted_at IS NULL AND coalesce(c.subtype, '') <> 'saved'
       AND ${referenceHolds("r", "t", "c.owner_id")}
       AND (c.owner_id = ?3
         OR EXISTS (SELECT 1 FROM access_grant g WHERE g.resource_kind = 'entity' AND g.resource_id = c.id AND (
           (g.principal_kind = 'person' AND g.principal_id = ?3)
           OR (g.principal_kind = 'group' AND g.principal_id IN (SELECT group_id FROM group_member WHERE person_id = ?3))))
         OR lt.token_hash IN (SELECT value FROM json_each(?4))
         OR (lt.token_hash IS NULL AND lt.token IN (SELECT value FROM json_each(?5))))
     GROUP BY c.id
     ORDER BY is_public DESC, c.title COLLATE NOCASE, c.id
     LIMIT 50`,
  )
    .bind(row.id, LIST_MEDIA_TYPE, me, JSON.stringify([...keys.keys()]), JSON.stringify(linkTokens))
    .all<CollectionRow & { key_hash: string | null; clear_key: string | null; is_public: number; by_link: number }>();
  const collections = await Promise.all(
    held.results.map(async (c) => {
      const came = (c.key_hash ? keys.get(c.key_hash) : linkTokens.find((k) => k === c.clear_key)) ?? null;
      const role = await collectionRole(env, viewer, c, came);
      if (!role) return null;
      let key: string | null = null;
      if (!c.is_public) {
        if (!c.by_link) return null;
        key = came ?? (roleAtLeast(role, "admin") ? await linkTokenFor(env, c.id) : null);
        if (!key) return null;
      }
      const owner = await getPerson(env, c.owner_id);
      if (!owner) return null;
      const url = `${env.PUBLIC_ORIGIN}/@${owner.handle}/${await ensureSlug(env, c)}/e/${segment}`;
      return { id: c.id, title: c.title ?? "Untitled", url: key ? `${url}?key=${encodeURIComponent(key)}` : url };
    }),
  );
  return { standalone, collections: collections.filter((c) => c !== null) };
}
