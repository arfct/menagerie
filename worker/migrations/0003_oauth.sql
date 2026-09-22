-- 0003_oauth: authorization codes and refresh tokens for the OAuth 2.1
-- server MCP hosts use (plans/06). Ids are sha256 of the secret.
CREATE TABLE oauth_code (
  id              TEXT PRIMARY KEY,
  client_id       TEXT NOT NULL REFERENCES oauth_client(id) ON DELETE CASCADE,
  person_id       TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  scopes          TEXT NOT NULL,
  redirect_uri    TEXT NOT NULL,
  code_challenge  TEXT NOT NULL,
  resource        TEXT,
  created_at      TEXT NOT NULL,
  expires_at      TEXT NOT NULL,
  used_at         TEXT
);

CREATE TABLE oauth_refresh_token (
  id              TEXT PRIMARY KEY,
  access_token_id TEXT NOT NULL,
  client_id       TEXT NOT NULL REFERENCES oauth_client(id) ON DELETE CASCADE,
  person_id       TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  scopes          TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  expires_at      TEXT NOT NULL,
  revoked_at      TEXT
);
CREATE INDEX oauth_refresh_person ON oauth_refresh_token(person_id, client_id);
