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

-- A friend invite by email (plans/44): the same link and page as a
-- collection's, for an address no account has yet. Accepting makes the two
-- friends and adds the address to the account that accepts; signing up with
-- the address turns it into a friend request to answer.
CREATE TABLE friend_invite (
  id              TEXT PRIMARY KEY,
  email           TEXT NOT NULL COLLATE NOCASE,
  invited_by      TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  token_hash      TEXT NOT NULL UNIQUE,
  created_at      TEXT NOT NULL,
  expires_at      TEXT NOT NULL,
  claimed_at      TEXT,
  claimed_by      TEXT
);
CREATE INDEX friend_invite_email ON friend_invite(email);
CREATE INDEX friend_invite_by ON friend_invite(invited_by);
