-- 0014_page_frame: whether a thing's canonical page lets another site frame
-- it (plans/42), read from the page's own headers (X-Frame-Options,
-- frame-ancestors) when the Worker last fetched it. 1 allows, 0 refuses,
-- NULL means the headers were never read (a page read on a phone or through
-- the fetcher). The product offers "Show the page" only on 1.
ALTER TABLE entity ADD COLUMN page_frame INTEGER CHECK (page_frame IS NULL OR page_frame IN (0, 1));
