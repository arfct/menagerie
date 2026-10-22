-- 0019_anchor_image_size (plans/50): an anchor's picture shows whole, at its
-- own shape, rather than cropped to a link preview's 1.91:1. Its width and
-- height, as the source states them (og:image:width), or as a Google
-- composite's own URL encodes them, which is the true size when the page's
-- tags disagree.
ALTER TABLE entity_anchor ADD COLUMN image_width INTEGER CHECK (image_width IS NULL OR image_width > 0);
ALTER TABLE entity_anchor ADD COLUMN image_height INTEGER CHECK (image_height IS NULL OR image_height > 0);
