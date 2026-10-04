-- 0005_menagerie: the product is Menagerie (renamed 2026-10-03). The two
-- vendor media types move from vnd.collections to vnd.menagerie, and the
-- slug index from 0004 is rebuilt around the new list type.
DROP INDEX IF EXISTS entity_collection_slug;
UPDATE entity SET media_type = 'application/vnd.menagerie+json' WHERE media_type = 'application/vnd.collections+json';
UPDATE entity SET media_type = 'text/vnd.menagerie.colors' WHERE media_type = 'text/vnd.collections.colors';
CREATE UNIQUE INDEX entity_collection_slug
  ON entity(owner_id, json_extract(body, '$.slug'))
  WHERE media_type = 'application/vnd.menagerie+json' AND json_extract(body, '$.slug') IS NOT NULL;
