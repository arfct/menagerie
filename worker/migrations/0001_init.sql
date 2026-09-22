-- 0001_init: every primitive as a D1 row. Plan 02 (amended in step 0) is the
-- reference. A collection is an entity; membership, notes, comparisons,
-- statuses, comments, and reactions are relation rows.
--
-- Naming: SQLite reserves GROUP and GRANT, so those tables are person_group
-- and access_grant. Ids are text (ULID or similar, assigned by the Worker).
-- Times are ISO 8601 UTC text. JSON columns are text.

PRAGMA foreign_keys = ON;

-- Social layer: the moving side of the extraction seam (plan 03).
-- No table here references a table below the seam marker by foreign key.

CREATE TABLE person (
  id            TEXT PRIMARY KEY,
  handle        TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name  TEXT NOT NULL,
  avatar        TEXT,
  bio           TEXT,
  created_at    TEXT NOT NULL,
  deleted_at    TEXT
);

CREATE TABLE handle_redirect (
  old_handle    TEXT PRIMARY KEY COLLATE NOCASE,
  person_id     TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  created_at    TEXT NOT NULL
);

CREATE TABLE auth_identity (
  provider      TEXT NOT NULL,            -- google | apple | email
  subject       TEXT NOT NULL,            -- provider's stable id; the address for email
  person_id     TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  email         TEXT,
  created_at    TEXT NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX auth_identity_person ON auth_identity(person_id);

CREATE TABLE session (
  id            TEXT PRIMARY KEY,
  person_id     TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  created_at    TEXT NOT NULL,
  expires_at    TEXT NOT NULL
);
CREATE INDEX session_person ON session(person_id);

CREATE TABLE edge (
  from_id       TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  to_id         TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('follow','friend_request','friend','block')),
  created_at    TEXT NOT NULL,
  PRIMARY KEY (from_id, to_id, kind)
);
CREATE INDEX edge_to ON edge(to_id, kind);

CREATE TABLE person_group (
  id               TEXT PRIMARY KEY,
  owner_id         TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  members_can_add  INTEGER NOT NULL DEFAULT 0,
  created_at       TEXT NOT NULL
);
CREATE INDEX person_group_owner ON person_group(owner_id);

CREATE TABLE group_member (
  group_id      TEXT NOT NULL REFERENCES person_group(id) ON DELETE CASCADE,
  person_id     TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  added_by      TEXT NOT NULL REFERENCES person(id),
  created_at    TEXT NOT NULL,
  PRIMARY KEY (group_id, person_id)
);
CREATE INDEX group_member_person ON group_member(person_id);

-- Grants address a resource by (kind, id), never by foreign key, so the
-- social layer can move to its own deployment (plan 03).
CREATE TABLE access_grant (
  resource_kind   TEXT NOT NULL,          -- entity
  resource_id     TEXT NOT NULL,
  principal_kind  TEXT NOT NULL CHECK (principal_kind IN ('person','group','friends','link','public')),
  principal_id    TEXT NOT NULL DEFAULT '',  -- person or group id; '' for friends, link, public
  role            TEXT NOT NULL CHECK (role IN ('view','comment','edit','admin')),
  granted_by      TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  PRIMARY KEY (resource_kind, resource_id, principal_kind, principal_id)
);
CREATE INDEX access_grant_principal ON access_grant(principal_kind, principal_id);

-- The regenerable secret for (link, role) grants. One row per resource.
CREATE TABLE link_token (
  resource_kind   TEXT NOT NULL,
  resource_id     TEXT NOT NULL,
  token           TEXT NOT NULL UNIQUE,
  created_at      TEXT NOT NULL,
  PRIMARY KEY (resource_kind, resource_id)
);

CREATE TABLE pending_grant (
  id              TEXT PRIMARY KEY,
  email           TEXT NOT NULL COLLATE NOCASE,
  resource_kind   TEXT NOT NULL,
  resource_id     TEXT NOT NULL,
  role            TEXT NOT NULL CHECK (role IN ('view','comment','edit','admin')),
  invited_by      TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  created_at      TEXT NOT NULL,
  claimed_at      TEXT
);
CREATE INDEX pending_grant_email ON pending_grant(email);

CREATE TABLE access_request (
  id              TEXT PRIMARY KEY,
  requester_id    TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  resource_kind   TEXT NOT NULL,
  resource_id     TEXT NOT NULL,
  role            TEXT NOT NULL CHECK (role IN ('view','comment','edit','admin')),
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','granted','denied')),
  created_at      TEXT NOT NULL,
  resolved_at     TEXT
);
CREATE INDEX access_request_resource ON access_request(resource_kind, resource_id, status);

-- One row per change. seq is the cursor for feeds, webhooks, and MCP
-- subscriptions/listen.
CREATE TABLE activity (
  seq             INTEGER PRIMARY KEY AUTOINCREMENT,
  resource_kind   TEXT NOT NULL,
  resource_id     TEXT NOT NULL,
  actor_id        TEXT NOT NULL,
  via_client_id   TEXT,                   -- oauth_client.id when written by an agent
  verb            TEXT NOT NULL,
  target_kind     TEXT,
  target_id       TEXT,
  attrs           TEXT,                   -- JSON
  at              TEXT NOT NULL
);
CREATE INDEX activity_resource ON activity(resource_kind, resource_id, seq);
CREATE INDEX activity_actor ON activity(actor_id, seq);

-- Written in the same request as the activity row (decision 7, plan 07).
CREATE TABLE notification (
  id              TEXT PRIMARY KEY,
  person_id       TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  activity_seq    INTEGER NOT NULL REFERENCES activity(seq) ON DELETE CASCADE,
  read_at         TEXT,
  created_at      TEXT NOT NULL
);
CREATE INDEX notification_person ON notification(person_id, read_at, created_at);

CREATE TABLE report (
  id              TEXT PRIMARY KEY,
  reporter_id     TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  target_kind     TEXT NOT NULL,          -- person | entity
  target_id       TEXT NOT NULL,
  reason          TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  resolved_at     TEXT
);

CREATE TABLE oauth_client (
  id              TEXT PRIMARY KEY,       -- the Client ID Metadata Document URL, or a generated id for RFC 7591
  name            TEXT NOT NULL,
  origin          TEXT,
  redirect_uris   TEXT NOT NULL,          -- JSON array
  metadata        TEXT,                   -- JSON, as fetched or registered
  created_at      TEXT NOT NULL
);

-- Also holds personal access tokens: client_id is the 'personal' client.
CREATE TABLE oauth_token (
  id              TEXT PRIMARY KEY,       -- hash of the bearer token, never the token
  client_id       TEXT NOT NULL REFERENCES oauth_client(id) ON DELETE CASCADE,
  person_id       TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  scopes          TEXT NOT NULL,          -- space-separated: read write:collections write:social share
  name            TEXT,                   -- label shown in settings
  created_at      TEXT NOT NULL,
  expires_at      TEXT,
  revoked_at      TEXT,
  last_used_at    TEXT
);
CREATE INDEX oauth_token_person ON oauth_token(person_id, client_id);

INSERT INTO oauth_client (id, name, origin, redirect_uris, metadata, created_at)
VALUES ('personal', 'Personal access token', NULL, '[]', NULL, '2026-09-22T00:00:00Z');

CREATE TABLE webhook (
  id              TEXT PRIMARY KEY,
  person_id       TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  url             TEXT NOT NULL,
  secret          TEXT NOT NULL,
  resource_kind   TEXT,                   -- NULL: everything the person can see
  resource_id     TEXT,
  created_at      TEXT NOT NULL,
  disabled_at     TEXT
);

CREATE TABLE webhook_delivery (
  id              TEXT PRIMARY KEY,
  webhook_id      TEXT NOT NULL REFERENCES webhook(id) ON DELETE CASCADE,
  activity_seq    INTEGER NOT NULL,
  status          INTEGER,
  attempts        INTEGER NOT NULL DEFAULT 0,
  last_at         TEXT
);
CREATE INDEX webhook_delivery_pending ON webhook_delivery(webhook_id, status);

-- ---------------------------------------------------------------------------
-- Product side of the seam: entity and relation. Nothing below joins to a
-- table above by foreign key; person ids are stored as plain text.
-- ---------------------------------------------------------------------------

-- Typed bytes with an identity. A collection is an entity whose media_type is
-- the project's list type and whose body holds {kind, title, description}.
-- scope is '' in global and global_override registry mode and the owner_id in
-- personal mode, so the uniqueness rule from plan 02 is one constraint.
CREATE TABLE entity (
  id              TEXT PRIMARY KEY,
  media_type      TEXT NOT NULL,
  subtype         TEXT,                   -- schema.org @type for JSON-LD, or the list kind
  content_hash    TEXT NOT NULL,          -- sha256 hex of the bytes
  scope           TEXT NOT NULL DEFAULT '',
  body            TEXT,                   -- bytes as text when under the threshold
  r2_key          TEXT,                   -- bytes/{id} otherwise
  size            INTEGER NOT NULL,
  title           TEXT,
  preview_key     TEXT,                   -- preview/{id}/{variant}, or a stored image
  owner_id        TEXT NOT NULL,          -- person who first stored it
  shard           TEXT NOT NULL DEFAULT 'main',
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  deleted_at      TEXT,
  CHECK ((body IS NULL) <> (r2_key IS NULL)),
  UNIQUE (media_type, content_hash, scope)
);
CREATE INDEX entity_owner ON entity(owner_id, media_type, created_at);
CREATE INDEX entity_title ON entity(title COLLATE NOCASE);

-- External identifiers as URIs. Schemes decided for v1 and the second wave:
--   google-place:{id}  osm:{type}/{id}  gtin:{n}  asin:{id}  isbn:{n}
--   olwork:{id}  imdb:{id}  upc:{n}  isrc:{code}  https://... (canonical URL)
CREATE TABLE entity_alias (
  entity_id       TEXT NOT NULL REFERENCES entity(id) ON DELETE CASCADE,
  uri             TEXT NOT NULL,
  scope           TEXT NOT NULL DEFAULT '',
  created_at      TEXT NOT NULL,
  PRIMARY KEY (uri, scope),
  UNIQUE (entity_id, uri)
);

-- One person's split of a merge in global_override mode.
CREATE TABLE entity_override (
  person_id       TEXT NOT NULL,
  entity_id       TEXT NOT NULL REFERENCES entity(id) ON DELETE CASCADE,
  split_to        TEXT NOT NULL REFERENCES entity(id) ON DELETE CASCADE,
  created_at      TEXT NOT NULL,
  PRIMARY KEY (person_id, entity_id)
);

-- A relation between two entities, authored by one person, with attributes.
-- kind          from_id      to_id     position  attrs
-- member        collection   entity    order     {note}
-- beats         winner       loser     -         {collection_id, category, at}
-- status        saved        entity    -         {status: been|want|recommend|own}
-- comment       target       -         -         {body, parent_id}
-- reaction      target       -         -         {emoji}
-- follows       collection   source    -         {}        follow_collection
-- derived_from  copy         source    -         {}        provenance of a duplicate
-- Comments and reactions on an item address the member relation's id in
-- to_id with target_kind 'relation'.
CREATE TABLE relation (
  id              TEXT PRIMARY KEY,
  kind            TEXT NOT NULL,
  from_id         TEXT NOT NULL,
  to_id           TEXT,
  to_kind         TEXT NOT NULL DEFAULT 'entity' CHECK (to_kind IN ('entity','relation')),
  author_id       TEXT NOT NULL,
  via_client_id   TEXT,
  position        REAL,
  attrs           TEXT,                   -- JSON
  visibility      TEXT NOT NULL DEFAULT 'inherit' CHECK (visibility IN ('inherit','me')),
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE INDEX relation_from ON relation(from_id, kind, position);
CREATE INDEX relation_to ON relation(to_id, kind);
CREATE INDEX relation_author ON relation(author_id, kind, created_at);
CREATE UNIQUE INDEX relation_member_unique ON relation(from_id, to_id) WHERE kind = 'member';
