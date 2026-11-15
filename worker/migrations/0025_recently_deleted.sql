-- 0025_recently_deleted: Recently deleted (plans/62, decision 4 and item 2.7).
-- Deleting a collection or removing an item moves its rows here for 30 days
-- (RECENTLY_DELETED_DAYS in src/trash/store.ts) instead of dropping them, so
-- the person, or an agent acting for them, can put them back. The rows leave
-- their own tables, so every read, feed, count, and search loses them at once
-- without a filter; restore copies them back. Purging, by hand in the web app
-- or by the daily cron after 30 days, drops them for good.
--
-- trash: one row per deleted collection or removed item. id is the
-- collection's id or the member relation's id, so a restore puts it back
-- under the same id. person_id deleted it; owner_id owns the collection it
-- belongs to. Either may restore or purge it.
--
-- trash_row: the rows that went with it, one per row, as a JSON object of
-- the row's columns, in the order they were taken.
--
-- This migration adds tables only; it changes and deletes no rows.

CREATE TABLE trash (
  id             TEXT PRIMARY KEY,
  kind           TEXT NOT NULL CHECK (kind IN ('collection', 'item')),
  person_id      TEXT NOT NULL,
  owner_id       TEXT NOT NULL,
  collection_id  TEXT NOT NULL,
  entity_id      TEXT,
  title          TEXT,
  deleted_at     TEXT NOT NULL
);
CREATE INDEX trash_person ON trash(person_id, deleted_at);
CREATE INDEX trash_owner ON trash(owner_id, deleted_at);
CREATE INDEX trash_collection ON trash(collection_id);
CREATE INDEX trash_deleted ON trash(deleted_at);

CREATE TABLE trash_row (
  seq            INTEGER PRIMARY KEY AUTOINCREMENT,
  trash_id       TEXT NOT NULL REFERENCES trash(id) ON DELETE CASCADE,
  tbl            TEXT NOT NULL CHECK (tbl IN ('entity', 'relation', 'access_grant', 'link_token', 'pending_grant', 'access_request')),
  data           TEXT NOT NULL
);
CREATE INDEX trash_row_trash ON trash_row(trash_id, seq);
