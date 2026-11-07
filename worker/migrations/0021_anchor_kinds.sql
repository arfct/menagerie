-- 0021_anchor_kinds (plans/50): Tripadvisor and OpenTable join the known
-- sources an anchor can be. The table is rebuilt because SQLite cannot change
-- a CHECK in place; every row and column carries over unchanged.
CREATE TABLE entity_anchor_next (
  entity_id     TEXT NOT NULL REFERENCES entity(id),
  url           TEXT NOT NULL CHECK (url LIKE 'https://%' AND length(url) <= 2048),
  kind          TEXT NOT NULL CHECK (kind IN ('google-kg', 'google-maps', 'yelp', 'tripadvisor', 'opentable', 'wikipedia', 'imdb', 'openlibrary', 'web')),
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
  image_width   INTEGER CHECK (image_width IS NULL OR image_width > 0),
  image_height  INTEGER CHECK (image_height IS NULL OR image_height > 0),
  PRIMARY KEY (entity_id, url)
);
INSERT INTO entity_anchor_next (entity_id, url, kind, position, site_name, title, description, image_src, rating, rating_count, fetched_at, added_by, created_at, image_width, image_height)
  SELECT entity_id, url, kind, position, site_name, title, description, image_src, rating, rating_count, fetched_at, added_by, created_at, image_width, image_height FROM entity_anchor;
DROP TABLE entity_anchor;
ALTER TABLE entity_anchor_next RENAME TO entity_anchor;
CREATE INDEX entity_anchor_url ON entity_anchor(url);
