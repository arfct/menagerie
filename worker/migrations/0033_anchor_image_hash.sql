-- 0033_anchor_image_hash (plans/64): the blurred thumbnail of a link's
-- picture (plans/29's ThumbHash), kept for the thing's primary link with a
-- picture so its card paints before the picture arrives and stays painted
-- when the picture fails. '' marks a picture tried that gave no hash, so a
-- dead picture is not fetched again until the link's picture changes.
ALTER TABLE entity_anchor ADD COLUMN image_hash TEXT;
