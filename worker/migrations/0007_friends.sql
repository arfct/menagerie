-- 0007_friends: friends only, for people (plans/26). Following a person goes;
-- friendship implies it. Invite links widen to a person's friend link, whose
-- opener gets a friend request from the person; the table is rebuilt because
-- SQLite cannot change a CHECK in place.
DELETE FROM edge WHERE kind = 'follow';

CREATE TABLE invite_link_next (
  resource_kind   TEXT NOT NULL CHECK (resource_kind IN ('entity', 'person')),
  resource_id     TEXT NOT NULL,
  role            TEXT NOT NULL CHECK (role IN ('view', 'comment', 'edit', 'friend')),
  token           TEXT NOT NULL UNIQUE,
  created_by      TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  PRIMARY KEY (resource_kind, resource_id, role)
);
INSERT INTO invite_link_next SELECT resource_kind, resource_id, role, token, created_by, created_at FROM invite_link;
DROP TABLE invite_link;
ALTER TABLE invite_link_next RENAME TO invite_link;
