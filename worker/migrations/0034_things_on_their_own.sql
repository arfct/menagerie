-- 0034_things_on_their_own (plans/68): links join through Wikidata, and a
-- join Wikidata can't make is checked by title.
--
-- link_source gains wikidata_property, the property whose value is the id a
-- link names (a rule's `id` template), so a link finds its Wikidata item by
-- one statement (decision 2): P646 on Google's Knowledge Graph (the kgmid),
-- P345 on IMDb (titles, and people's pages, a rule added here), P648 on
-- Open Library. It gains title_pattern, a pattern with a `title` group that
-- takes the thing's name out of a page's title for the title check
-- (decision 11). Rotten Tomatoes (P1258) and TCM (P2631) become sources
-- (decision 5). entity_anchor.kind has had no CHECK since 0021, so the new
-- kinds need no rebuild.
--
-- entity_anchor gains title_checked: 1 when a link joined a thing after its
-- title matched the thing's name, null for a link that joined through
-- Wikidata or was added by hand. A link whose title couldn't be read is not
-- added, so 0 is unused for now.
--
-- The values below are printed by
-- `node scripts/link-sources-sql.mjs --update google-kg,yelp,imdb,openlibrary`
-- and, for the two new rows, by the script without arguments, from
-- src/entities/link-sources-seed.ts.
ALTER TABLE link_source ADD COLUMN wikidata_property TEXT CHECK (wikidata_property IS NULL OR (wikidata_property GLOB 'P[1-9]*' AND length(wikidata_property) <= 10));
ALTER TABLE link_source ADD COLUMN title_pattern TEXT CHECK (title_pattern IS NULL OR length(title_pattern) <= 300);
ALTER TABLE entity_anchor ADD COLUMN title_checked INTEGER CHECK (title_checked IS NULL OR title_checked IN (0, 1));
UPDATE link_source SET site = 'Google', rules = '[{"host":"^(?:www\\.|m\\.)?google\\.com$","path":"^/(?:search|knowledgegraphshares)$","query":{"kgmid":"^(?<kgmid>/[gm]/[0-9a-z_]+)$"},"flags":"i","url":"https://www.google.com/search?kgmid={kgmid}","id":"{kgmid}"}]', types = NULL, read = '{"image_meta":"twitter:image","reject_title":"(^|\\s-\\s)Google Search$"}', rating_scale = 5, about_rank = 20, position = 10, wikidata_property = 'P646', title_pattern = NULL, updated_at = '2026-11-21T00:00:00.000Z' WHERE kind = 'google-kg';
UPDATE link_source SET site = 'Yelp', rules = '[{"host":"^(?:www\\.|m\\.)?yelp\\.com$","path":"^/biz/(?<biz>[^/?#]+)","url":"https://www.yelp.com/biz/{biz}"}]', types = '["Place"]', read = '{}', rating_scale = 5, about_rank = 50, position = 30, wikidata_property = NULL, title_pattern = '^(?<title>.+?)(?: - [^-]+, [A-Z]{2})?(?: - Yelp)?$', updated_at = '2026-11-21T00:00:00.000Z' WHERE kind = 'yelp';
UPDATE link_source SET site = 'IMDb', rules = '[{"host":"^(?:www\\.|m\\.)?imdb\\.com$","path":"^/title/(?<tt>tt\\d{7,8})","url":"https://www.imdb.com/title/{tt}/","alias":"imdb:{tt}","id":"{tt}"},{"host":"^(?:www\\.|m\\.)?imdb\\.com$","path":"^/name/(?<nm>nm\\d{7,8})","url":"https://www.imdb.com/name/{nm}/","alias":"imdb:{nm}","id":"{nm}"}]', types = NULL, read = '{"title_rating":"^(?<title>.*?)\\s*⭐\\s*(?<rating>\\d+(?:\\.\\d)?)\\s*(?:\\|.*)?$"}', rating_scale = 10, about_rank = 60, position = 50, wikidata_property = 'P345', title_pattern = NULL, updated_at = '2026-11-21T00:00:00.000Z' WHERE kind = 'imdb';
UPDATE link_source SET site = 'Open Library', rules = '[{"host":"^(?:www\\.)?openlibrary\\.org$","path":"^/works/(?<id>OL\\d+W)","url":"https://openlibrary.org/works/{id}","alias":"olwork:{id}","id":"{id}"},{"host":"^(?:www\\.)?openlibrary\\.org$","path":"^/books/(?<id>OL\\d+M)","url":"https://openlibrary.org/books/{id}","id":"{id}"}]', types = NULL, read = '{}', rating_scale = 5, about_rank = 30, position = 60, wikidata_property = 'P648', title_pattern = NULL, updated_at = '2026-11-21T00:00:00.000Z' WHERE kind = 'openlibrary';
INSERT INTO link_source (kind, site, rules, types, read, rating_scale, about_rank, position, wikidata_property, title_pattern, updated_at) VALUES ('rottentomatoes', 'Rotten Tomatoes', '[{"host":"^(?:www\\.)?rottentomatoes\\.com$","path":"^/(?<kind>m|tv)/(?<slug>[a-z0-9_-]+)","flags":"i","lower":["kind","slug"],"url":"https://www.rottentomatoes.com/{kind}/{slug}","id":"{kind}/{slug}"}]', '["Movie","TVSeries"]', '{}', 5, 65, 55, 'P1258', '^(?<title>.+?)(?: \| Rotten Tomatoes)?$', '2026-11-21T00:00:00.000Z');
INSERT INTO link_source (kind, site, rules, types, read, rating_scale, about_rank, position, wikidata_property, title_pattern, updated_at) VALUES ('tcm', 'TCM', '[{"host":"^(?:www\\.)?tcm\\.com$","path":"^/watchtcm/titles/(?<n>\\d+)","url":"https://www.tcm.com/watchtcm/titles/{n}","id":"{n}"},{"host":"^(?:www\\.)?tcm\\.com$","path":"^/tcmdb/title/(?<n>\\d+)(?:/(?<slug>[a-z0-9-]+))?","flags":"i","lower":["slug"],"url":"https://www.tcm.com/tcmdb/title/{n}/{slug}","id":"{n}"}]', '["Movie"]', '{}', 5, 66, 56, 'P2631', '^(?:Watch )?(?<title>.+?)(?: \| TCM)?$', '2026-11-21T00:00:00.000Z');
