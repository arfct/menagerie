-- 0018_entity_anchors (plans/50): the links that define a thing and supply
-- its data, one row per thing and link, in the order they show. Each keeps
-- what the link's preview said when it was last read: the site, the title,
-- the description, the picture (referenced at its source, plans/29), and a
-- rating where the source gives one. An anchor is not identity: two records
-- merge by identifier (entity_alias), never by an anchor. added_by is the
-- person who added the link by hand; links from the thing's own data have
-- none.
CREATE TABLE entity_anchor (
  entity_id     TEXT NOT NULL REFERENCES entity(id),
  url           TEXT NOT NULL CHECK (url LIKE 'https://%' AND length(url) <= 2048),
  kind          TEXT NOT NULL CHECK (kind IN ('google-kg', 'google-maps', 'yelp', 'wikipedia', 'imdb', 'openlibrary', 'web')),
  position      INTEGER NOT NULL DEFAULT 0,
  site_name     TEXT CHECK (site_name IS NULL OR length(site_name) <= 100),
  title         TEXT CHECK (title IS NULL OR length(title) <= 300),
  description   TEXT CHECK (description IS NULL OR length(description) <= 1000),
  image_src     TEXT CHECK (image_src IS NULL OR (image_src LIKE 'https://%' AND length(image_src) <= 4096)),
  rating        REAL CHECK (rating IS NULL OR (rating >= 0 AND rating <= 10)),
  rating_count  INTEGER CHECK (rating_count IS NULL OR rating_count >= 0),
  fetched_at    TEXT,
  added_by      TEXT,
  created_at    TEXT NOT NULL,
  PRIMARY KEY (entity_id, url)
);
CREATE INDEX entity_anchor_url ON entity_anchor(url);

-- Every canonical page (plans/38) becomes the thing's first anchor, with
-- what the row already knows of it; the next read fills in the rest.
INSERT OR IGNORE INTO entity_anchor (entity_id, url, kind, position, site_name, title, description, image_src, rating, rating_count, fetched_at, created_at)
  SELECT id, page_url,
         CASE WHEN page_url LIKE 'https://maps.google.com/%' THEN 'google-maps' ELSE 'web' END,
         0, page_site, substr(title, 1, 300),
         CASE WHEN subtype = 'WebPage' AND body IS NOT NULL AND json_valid(body) THEN substr(json_extract(body, '$.description'), 1, 1000) END,
         CASE WHEN preview_src LIKE 'https://%' THEN preview_src END,
         page_rating, page_rating_count, page_fetched_at, coalesce(page_fetched_at, created_at)
    FROM entity
   WHERE page_url IS NOT NULL AND deleted_at IS NULL;
