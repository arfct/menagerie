-- 0013_canonical_pages: a shared thing's canonical web page (plans/38). The
-- page its link preview comes from (for a Google place, its Maps page), what
-- that page says of it that changes over time (a rating and its count, as
-- the site counts them), and when it was last read. The bytes stay as they
-- were stored; these columns are the part that is allowed to change.
-- preview_origin says where the picture came from, so the canonical page's
-- picture can replace one a client offered first: 'data' (the thing's own
-- bytes name it), 'page' (the canonical page's og:image), 'site' (the
-- place's own website, plans/33), 'client' (offered when it was added), or
-- 'drawn' (a browser-drawn cover). NULL is a picture from before origins.
ALTER TABLE entity ADD COLUMN page_url TEXT CHECK (page_url IS NULL OR (page_url LIKE 'https:%' AND length(page_url) <= 2048));
ALTER TABLE entity ADD COLUMN page_site TEXT CHECK (page_site IS NULL OR length(page_site) <= 100);
ALTER TABLE entity ADD COLUMN page_rating REAL CHECK (page_rating IS NULL OR (page_rating >= 0 AND page_rating <= 10));
ALTER TABLE entity ADD COLUMN page_rating_count INTEGER CHECK (page_rating_count IS NULL OR page_rating_count >= 0);
ALTER TABLE entity ADD COLUMN page_fetched_at TEXT;
ALTER TABLE entity ADD COLUMN preview_origin TEXT CHECK (preview_origin IS NULL OR preview_origin IN ('data', 'page', 'site', 'client', 'drawn'));
