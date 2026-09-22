-- 0002_auth: magic-link tokens. Sessions were in 0001. The token column is a
-- sha256 of the secret in the link; the secret itself is never stored.
CREATE TABLE login_token (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL COLLATE NOCASE,
  next          TEXT NOT NULL DEFAULT '/',
  created_at    TEXT NOT NULL,
  expires_at    TEXT NOT NULL,
  used_at       TEXT
);
CREATE INDEX login_token_email ON login_token(email, created_at);
