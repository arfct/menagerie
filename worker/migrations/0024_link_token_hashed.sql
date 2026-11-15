-- 0024_link_token_hashed: a collection's link key is kept as its SHA-256
-- hash, which is what a reader's key is compared against, and a sealed copy
-- (AES-GCM under a key derived from SESSION_SECRET) so the owner's share
-- sheet can show the link again. The clear key is not stored (#226).
--
-- D1's SQL has no SHA-256, so this migration cannot hash. The rule: every
-- row is copied as it is, clear key included, with token_hash and sealed
-- empty. The Worker rewrites a row the first time its key is checked or its
-- link is shown (token_hash and sealed written, token set to NULL in the
-- same statement), and POST /admin/backfill/link-tokens rewrites the rest.
-- No row is deleted, so every link shared before this keeps working.
CREATE TABLE link_token_next (
  resource_kind   TEXT NOT NULL,
  resource_id     TEXT NOT NULL,
  -- The clear key of a row stored before 0024, until the Worker rewrites it.
  token           TEXT UNIQUE,
  token_hash      TEXT UNIQUE,
  sealed          TEXT,
  created_at      TEXT NOT NULL,
  PRIMARY KEY (resource_kind, resource_id),
  CHECK (token IS NOT NULL OR (token_hash IS NOT NULL AND sealed IS NOT NULL))
);
INSERT INTO link_token_next (resource_kind, resource_id, token, created_at)
  SELECT resource_kind, resource_id, token, created_at FROM link_token;
DROP TABLE link_token;
ALTER TABLE link_token_next RENAME TO link_token;
