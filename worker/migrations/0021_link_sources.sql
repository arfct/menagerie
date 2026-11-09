-- 0021_link_sources (plans/56): the sites whose links an anchor keeps in a
-- canonical form become rows rather than code. A row says how to recognize
-- a link (rules: host and path patterns, query parameters, or a prewritten
-- extract), the canonical URL template, which subtypes it may anchor (types,
-- null for any), how its preview is read (read), and how it shows (its
-- rating scale and its rank for a thing's About). The seed rows below are
-- printed by scripts/link-sources-sql.mjs from src/entities/link-sources-seed.ts.
CREATE TABLE link_source (
  kind          TEXT PRIMARY KEY CHECK (kind GLOB '[a-z]*' AND kind <> 'web' AND length(kind) <= 40),
  site          TEXT NOT NULL CHECK (length(site) BETWEEN 1 AND 100),
  rules         TEXT NOT NULL CHECK (json_valid(rules) AND json_type(rules) = 'array'),
  types         TEXT CHECK (types IS NULL OR (json_valid(types) AND json_type(types) = 'array')),
  read          TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(read) AND json_type(read) = 'object'),
  rating_scale  INTEGER NOT NULL DEFAULT 5 CHECK (rating_scale BETWEEN 1 AND 10),
  about_rank    INTEGER,
  position      INTEGER NOT NULL DEFAULT 0,
  updated_at    TEXT NOT NULL
);
INSERT INTO link_source (kind, site, rules, types, read, rating_scale, about_rank, position, updated_at) VALUES ('google-kg', 'Google', '[{"host":"^(?:www\\.|m\\.)?google\\.com$","path":"^/(?:search|knowledgegraphshares)$","query":{"kgmid":"^(?<kgmid>/[gm]/[0-9a-z_]+)$"},"flags":"i","url":"https://www.google.com/search?kgmid={kgmid}"}]', NULL, '{"image_meta":"twitter:image","reject_title":"(^|\\s-\\s)Google Search$"}', 5, 20, 10, '2026-11-07T00:00:00.000Z');
INSERT INTO link_source (kind, site, rules, types, read, rating_scale, about_rank, position, updated_at) VALUES ('google-maps', 'Google Maps', '[{"extract":"google-maps","url":"https://maps.google.com/?cid={cid}"}]', '["Place"]', '{"reader":"google-maps"}', 5, NULL, 20, '2026-11-07T00:00:00.000Z');
INSERT INTO link_source (kind, site, rules, types, read, rating_scale, about_rank, position, updated_at) VALUES ('yelp', 'Yelp', '[{"host":"^(?:www\\.|m\\.)?yelp\\.com$","path":"^/biz/(?<biz>[^/?#]+)","url":"https://www.yelp.com/biz/{biz}"}]', '["Place"]', '{}', 5, 50, 30, '2026-11-07T00:00:00.000Z');
INSERT INTO link_source (kind, site, rules, types, read, rating_scale, about_rank, position, updated_at) VALUES ('tripadvisor', 'Tripadvisor', '[{"host":"^(?:www\\.|m\\.)?tripadvisor\\.(?:[a-z]{2,3}|co\\.[a-z]{2}|com\\.[a-z]{2})$","path":"^/(?<type>Restaurant|Hotel|Attraction)_Review-g(?<geo>\\d+)-d(?<id>\\d+)-Reviews(?:-or\\d+)?-(?<name>[^/.?#]+)\\.html","url":"https://www.tripadvisor.com/{type}_Review-g{geo}-d{id}-Reviews-{name}.html"},{"host":"^(?:www\\.|m\\.)?tripadvisor\\.(?:[a-z]{2,3}|co\\.[a-z]{2}|com\\.[a-z]{2})$","path":"^/(?<type>Restaurant|Hotel|Attraction)_Review-g(?<geo>\\d+)-d(?<id>\\d+)-Reviews(?:-or\\d+)?\\.html","url":"https://www.tripadvisor.com/{type}_Review-g{geo}-d{id}-Reviews.html"}]', '["Place"]', '{}', 5, 55, 35, '2026-11-07T00:00:00.000Z');
INSERT INTO link_source (kind, site, rules, types, read, rating_scale, about_rank, position, updated_at) VALUES ('opentable', 'OpenTable', '[{"host":"^(?:www\\.|m\\.)?(?<site>opentable\\.(?:[a-z]{2,3}|co\\.[a-z]{2}|com\\.[a-z]{2}))$","path":"^/r/(?<slug>[a-z0-9-]+)","flags":"i","lower":["slug"],"url":"https://www.{site}/r/{slug}"},{"host":"^(?:www\\.|m\\.)?(?<site>opentable\\.(?:[a-z]{2,3}|co\\.[a-z]{2}|com\\.[a-z]{2}))$","path":"^/restaurant/profile/(?<id>\\d+)","url":"https://www.{site}/restaurant/profile/{id}"}]', '["Place"]', '{}', 5, 57, 36, '2026-11-07T00:00:00.000Z');
INSERT INTO link_source (kind, site, rules, types, read, rating_scale, about_rank, position, updated_at) VALUES ('wikipedia', 'Wikipedia', '[{"host":"^(?<lang>[a-z]{2,3}(?:-[a-z]+)?)\\.(?:m\\.)?wikipedia\\.org$","path":"^/wiki/(?<page>[^?#]+)","url":"https://{lang}.wikipedia.org/wiki/{page}"}]', NULL, '{"reader":"wikipedia"}', 5, 10, 40, '2026-11-07T00:00:00.000Z');
INSERT INTO link_source (kind, site, rules, types, read, rating_scale, about_rank, position, updated_at) VALUES ('imdb', 'IMDb', '[{"host":"^(?:www\\.|m\\.)?imdb\\.com$","path":"^/title/(?<tt>tt\\d{7,8})","url":"https://www.imdb.com/title/{tt}/","alias":"imdb:{tt}"}]', NULL, '{"title_rating":"^(?<title>.*?)\\s*⭐\\s*(?<rating>\\d+(?:\\.\\d)?)\\s*(?:\\|.*)?$"}', 10, 60, 50, '2026-11-07T00:00:00.000Z');
INSERT INTO link_source (kind, site, rules, types, read, rating_scale, about_rank, position, updated_at) VALUES ('openlibrary', 'Open Library', '[{"host":"^(?:www\\.)?openlibrary\\.org$","path":"^/works/(?<id>OL\\d+W)","url":"https://openlibrary.org/works/{id}","alias":"olwork:{id}"},{"host":"^(?:www\\.)?openlibrary\\.org$","path":"^/books/(?<id>OL\\d+M)","url":"https://openlibrary.org/books/{id}"}]', NULL, '{}', 5, 30, 60, '2026-11-07T00:00:00.000Z');

-- An anchor's kind is now a link_source kind, or 'web' for a link no source
-- recognizes, so the CHECK that listed the kinds goes; SQLite rebuilds the
-- table to drop it. canonical is 1 for a link in a source's canonical form
-- and for links the thing's own data names (its website); 0 for a link
-- someone added that no source recognized, shown marked until a source
-- does and it is upgraded (plans/56). Every row carries over as canonical:
-- until now only known sources could be added by hand.
CREATE TABLE entity_anchor_next (
  entity_id     TEXT NOT NULL REFERENCES entity(id),
  url           TEXT NOT NULL CHECK (url LIKE 'https://%' AND length(url) <= 2048),
  kind          TEXT NOT NULL CHECK (kind GLOB '[a-z]*' AND length(kind) <= 40),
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
  canonical     INTEGER NOT NULL DEFAULT 1 CHECK (canonical IN (0, 1)),
  PRIMARY KEY (entity_id, url)
);
INSERT INTO entity_anchor_next (entity_id, url, kind, position, site_name, title, description, image_src, rating, rating_count, fetched_at, added_by, created_at, image_width, image_height, canonical)
  SELECT entity_id, url, kind, position, site_name, title, description, image_src, rating, rating_count, fetched_at, added_by, created_at, image_width, image_height, 1 FROM entity_anchor;
DROP TABLE entity_anchor;
ALTER TABLE entity_anchor_next RENAME TO entity_anchor;
CREATE INDEX entity_anchor_url ON entity_anchor(url);
CREATE INDEX entity_anchor_not_canonical ON entity_anchor(entity_id) WHERE canonical = 0;
