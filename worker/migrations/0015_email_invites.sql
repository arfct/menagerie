-- 0015_email_invites: an emailed invite carries its own link (plans/44).
-- The link's token is stored as its SHA-256, as login tokens are; it works
-- until expires_at and once. claimed_by is who accepted it, which may be an
-- account signed in with another address: accepting adds the invited
-- address to that account. Invites made before this migration have no
-- token and are claimed, as before, by signing in with the address.
ALTER TABLE pending_grant ADD COLUMN token_hash TEXT;
ALTER TABLE pending_grant ADD COLUMN expires_at TEXT;
ALTER TABLE pending_grant ADD COLUMN claimed_by TEXT;
CREATE UNIQUE INDEX pending_grant_token ON pending_grant(token_hash) WHERE token_hash IS NOT NULL;
