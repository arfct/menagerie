-- Search over a person's things, notes, and collections (issue #120, plan 62
-- item 4.3). Two FTS5 indexes, kept current by triggers so no write path has
-- to remember them:
--   entity_text  one row per entity, rowid = entity.rowid: its title, and the
--                words of its body that a person would search for (a
--                description, an address, an author; the whole text of a
--                text type). A collection is an entity, so its title and
--                description are here too.
--   note_text    one row per member relation that carries a note, rowid =
--                relation.rowid.
-- Neither index decides who may see a row; the query joins back to entity and
-- relation and keeps only what the viewer can reach (worker/src/search).
--
-- Rows changed: none. The two backfill INSERTs below copy the text of rows
-- that exist today into the new indexes; tests/search.test.ts runs them
-- against seeded rows.
--
-- D1 counts the rows a trigger writes (FTS5's shadow tables included) in
-- meta.changes, so a statement that deletes a member with a note reports
-- more than one change. Count deleted relations with RETURNING instead
-- (collections/store.ts, removeMembers and removeSectionMembers). Each
-- trigger runs only when the indexed text changes, to keep those writes few.
--
-- A later migration that rebuilds entity or relation (CREATE ..._next,
-- copy, rename) drops these triggers and renumbers rowids: it must recreate
-- the triggers and rerun the backfill.

CREATE VIRTUAL TABLE entity_text USING fts5(title, body, tokenize = 'unicode61 remove_diacritics 2');
CREATE VIRTUAL TABLE note_text USING fts5(note, tokenize = 'unicode61 remove_diacritics 2');

-- What of an entity's body is searchable: a collection's description and
-- section headers; a JSON-LD thing's description, other name, address, and
-- author; the text of a text type, to 20,000 characters. Bodies kept in R2
-- (r2_key) are not read; their title still is.
CREATE TRIGGER entity_text_insert AFTER INSERT ON entity BEGIN
  INSERT INTO entity_text (rowid, title, body) VALUES (
    new.rowid,
    coalesce(new.title, ''),
    CASE
      WHEN new.body IS NULL THEN ''
      WHEN new.media_type = 'application/vnd.menagerie+json' AND json_valid(new.body) THEN
        trim(coalesce(json_extract(new.body, '$.description'), '') || ' ' ||
             coalesce((SELECT group_concat(json_extract(value, '$.header'), ' ') FROM json_each(new.body, '$.sections')), ''))
      WHEN new.media_type = 'application/ld+json' AND json_valid(new.body) THEN
        trim(coalesce(json_extract(new.body, '$.description'), '') || ' ' || coalesce(json_extract(new.body, '$.alternateName'), '') || ' ' ||
             coalesce(json_extract(new.body, '$.address'), '') || ' ' || coalesce(json_extract(new.body, '$.author.name'), json_extract(new.body, '$.author'), ''))
      WHEN new.media_type IN ('text/plain', 'text/markdown', 'text/vnd.menagerie.prompt', 'text/uri-list') THEN substr(new.body, 1, 20000)
      ELSE ''
    END
  );
END;

CREATE TRIGGER entity_text_update AFTER UPDATE OF title, body ON entity
WHEN old.title IS NOT new.title OR old.body IS NOT new.body BEGIN
  DELETE FROM entity_text WHERE rowid = old.rowid;
  INSERT INTO entity_text (rowid, title, body) VALUES (
    new.rowid,
    coalesce(new.title, ''),
    CASE
      WHEN new.body IS NULL THEN ''
      WHEN new.media_type = 'application/vnd.menagerie+json' AND json_valid(new.body) THEN
        trim(coalesce(json_extract(new.body, '$.description'), '') || ' ' ||
             coalesce((SELECT group_concat(json_extract(value, '$.header'), ' ') FROM json_each(new.body, '$.sections')), ''))
      WHEN new.media_type = 'application/ld+json' AND json_valid(new.body) THEN
        trim(coalesce(json_extract(new.body, '$.description'), '') || ' ' || coalesce(json_extract(new.body, '$.alternateName'), '') || ' ' ||
             coalesce(json_extract(new.body, '$.address'), '') || ' ' || coalesce(json_extract(new.body, '$.author.name'), json_extract(new.body, '$.author'), ''))
      WHEN new.media_type IN ('text/plain', 'text/markdown', 'text/vnd.menagerie.prompt', 'text/uri-list') THEN substr(new.body, 1, 20000)
      ELSE ''
    END
  );
END;

CREATE TRIGGER entity_text_delete AFTER DELETE ON entity BEGIN
  DELETE FROM entity_text WHERE rowid = old.rowid;
END;

CREATE TRIGGER note_text_insert AFTER INSERT ON relation
WHEN new.kind = 'member' AND json_valid(new.attrs) AND coalesce(json_extract(new.attrs, '$.note'), '') <> '' BEGIN
  INSERT INTO note_text (rowid, note) VALUES (new.rowid, json_extract(new.attrs, '$.note'));
END;

CREATE TRIGGER note_text_update AFTER UPDATE OF attrs ON relation
WHEN new.kind = 'member' AND (CASE WHEN json_valid(old.attrs) THEN coalesce(json_extract(old.attrs, '$.note'), '') ELSE '' END)
  IS NOT (CASE WHEN json_valid(new.attrs) THEN coalesce(json_extract(new.attrs, '$.note'), '') ELSE '' END) BEGIN
  DELETE FROM note_text WHERE rowid = old.rowid;
  INSERT INTO note_text (rowid, note)
    SELECT new.rowid, json_extract(new.attrs, '$.note')
    WHERE json_valid(new.attrs) AND coalesce(json_extract(new.attrs, '$.note'), '') <> '';
END;

CREATE TRIGGER note_text_delete AFTER DELETE ON relation
WHEN old.kind = 'member' AND json_valid(old.attrs) AND coalesce(json_extract(old.attrs, '$.note'), '') <> '' BEGIN
  DELETE FROM note_text WHERE rowid = old.rowid;
END;

-- Backfill: the rows that exist today.
INSERT INTO entity_text (rowid, title, body)
  SELECT rowid, coalesce(title, ''),
    CASE
      WHEN body IS NULL THEN ''
      WHEN media_type = 'application/vnd.menagerie+json' AND json_valid(body) THEN
        trim(coalesce(json_extract(body, '$.description'), '') || ' ' ||
             coalesce((SELECT group_concat(json_extract(value, '$.header'), ' ') FROM json_each(body, '$.sections')), ''))
      WHEN media_type = 'application/ld+json' AND json_valid(body) THEN
        trim(coalesce(json_extract(body, '$.description'), '') || ' ' || coalesce(json_extract(body, '$.alternateName'), '') || ' ' ||
             coalesce(json_extract(body, '$.address'), '') || ' ' || coalesce(json_extract(body, '$.author.name'), json_extract(body, '$.author'), ''))
      WHEN media_type IN ('text/plain', 'text/markdown', 'text/vnd.menagerie.prompt', 'text/uri-list') THEN substr(body, 1, 20000)
      ELSE ''
    END
  FROM entity;

INSERT INTO note_text (rowid, note)
  SELECT rowid, json_extract(attrs, '$.note') FROM relation
  WHERE kind = 'member' AND json_valid(attrs) AND coalesce(json_extract(attrs, '$.note'), '') <> '';
