-- 0004_slugs: a readable address per collection (plans/10, URLs). The slug
-- lives in the collection's JSON body; this index keeps it unique per owner,
-- and slug_redirect keeps old addresses resolving the way handle_redirect
-- does for handles.
CREATE UNIQUE INDEX entity_collection_slug
  ON entity(owner_id, json_extract(body, '$.slug'))
  WHERE media_type = 'application/vnd.collections+json' AND json_extract(body, '$.slug') IS NOT NULL;

CREATE TABLE slug_redirect (
  owner_id        TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  old_slug        TEXT NOT NULL,
  entity_id       TEXT NOT NULL REFERENCES entity(id) ON DELETE CASCADE,
  created_at      TEXT NOT NULL,
  PRIMARY KEY (owner_id, old_slug)
);
