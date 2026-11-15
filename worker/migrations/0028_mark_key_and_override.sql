-- 0028_mark_key_and_override. First (plans/07, the migration rule; #232): the key that makes a
-- mark or a heart one per person, target, and part becomes a column,
-- mark_key, instead of the expression every writer repeated in its
-- ON CONFLICT clause. The column is generated from the row, so no writer
-- sets it and none can set it wrong: the part of a heart on a casting, ''
-- for any other mark, and NULL for rows that are not marks (members,
-- comments, ranks), which the index leaves out. A change to what the key
-- holds is a change to this one expression. A heart per item needs none:
-- since 0026 a heart on a thing is a like row whose to_id is the item, so
-- (from_id, to_id, kind, mark_key) is one heart per person and item, and the
-- same thing in two collections has two.
--
-- Rows changed: none. The new unique index holds exactly what the old one
-- held (from_id, to_id, kind, and the part, for want, done, own, and like),
-- so no existing row can collide; the index is swapped, nothing is deleted.
ALTER TABLE relation ADD COLUMN mark_key TEXT
  GENERATED ALWAYS AS (CASE WHEN kind IN ('want', 'done', 'own', 'like') THEN coalesce(json_extract(attrs, '$.part'), '') END) VIRTUAL;

DROP INDEX IF EXISTS relation_mark_unique;
CREATE UNIQUE INDEX relation_mark_unique ON relation(from_id, to_id, kind, mark_key) WHERE mark_key IS NOT NULL;

-- A person's own title for a shared record (#228): the correction that
-- changes what one person sees. entity_override (0001) was unused; a row
-- whose split_to is its own entity_id overrides fields and splits nothing.
-- Rows changed: none (the table is empty and the column is new).
ALTER TABLE entity_override ADD COLUMN title TEXT CHECK (title IS NULL OR length(title) <= 300);
