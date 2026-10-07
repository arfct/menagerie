-- 0009_preview_source: a fetched preview is referenced at its source, not
-- copied (plans/29). The row keeps the https URL the thing's data names, a
-- ThumbHash of it (17 to 25 bytes, base64), and its size. preview_key keeps
-- meaning a picture in R2: drawn covers and uploads.
ALTER TABLE entity ADD COLUMN preview_src TEXT CHECK (preview_src IS NULL OR (preview_src LIKE 'https:%' AND length(preview_src) <= 2048));
ALTER TABLE entity ADD COLUMN preview_hash TEXT CHECK (preview_hash IS NULL OR length(preview_hash) <= 48);
ALTER TABLE entity ADD COLUMN preview_width INTEGER CHECK (preview_width IS NULL OR preview_width > 0);
ALTER TABLE entity ADD COLUMN preview_height INTEGER CHECK (preview_height IS NULL OR preview_height > 0);
