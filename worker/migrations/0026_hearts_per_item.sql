-- 0026_hearts_per_item: a heart belongs to the item, in its collection
-- (plans/61 decision 2, plans/62 decision 6). A heart on a thing on an item
-- was a like row to the thing (to_kind entity) remembering the item in
-- attrs.item_id, so the unique index (person, target, kind, part) allowed one
-- per person and thing, and a heart in a second collection moved it out of
-- the first. It becomes a like row to the item (to_kind relation, to_id the
-- item, attrs.item_id the item too), so the same index now holds one per
-- person and item, and the same thing in two collections has two hearts.
-- Hearts on parts, comments, and collections already point at their target
-- and are not touched.

-- Rule 1. When one person has two such rows naming the same item (a heart on
-- a thing before an edit repointed its item to the new thing, and another
-- after), the last written is kept and the older ones go: re-keyed, they would be
-- the same heart twice.
DELETE FROM relation
 WHERE kind = 'like' AND to_kind = 'entity'
   AND json_extract(attrs, '$.item_id') IS NOT NULL
   AND json_extract(attrs, '$.item_id') != to_id
   AND rowid NOT IN (
     SELECT max(rowid) FROM relation
      WHERE kind = 'like' AND to_kind = 'entity'
        AND json_extract(attrs, '$.item_id') IS NOT NULL
        AND json_extract(attrs, '$.item_id') != to_id
      GROUP BY from_id, json_extract(attrs, '$.item_id'));

-- Rule 2. A heart on a thing whose item still exists is re-keyed to the item,
-- keeping its emoji, visibility, and dates. Whatever the item holds now (an
-- edit may have repointed it) is what the heart is on, as its count already
-- was. A collection's own heart (attrs.item_id is the collection itself) is
-- not a heart on a thing and stays.
UPDATE relation
   SET to_kind = 'relation',
       to_id = json_extract(attrs, '$.item_id')
 WHERE kind = 'like' AND to_kind = 'entity'
   AND json_extract(attrs, '$.item_id') IS NOT NULL
   AND json_extract(attrs, '$.item_id') != to_id
   AND json_extract(attrs, '$.item_id') IN (SELECT id FROM relation WHERE kind = 'member')
   AND NOT EXISTS (
     SELECT 1 FROM relation h
      WHERE h.kind = 'like' AND h.from_id = relation.from_id AND h.to_id = json_extract(relation.attrs, '$.item_id')
        AND json_extract(h.attrs, '$.part') IS NULL);

-- Rule 3. A heart on a thing whose item is gone shows and counts nowhere,
-- before this migration and after. It is left in place, not deleted, for
-- plan 62 item 2.6 to count and report before anything removes it. No read
-- uses a like row to a thing any more.

-- Heart notices (plans/62 decision 7a): one per maker per collection per day,
-- with the day's tally kept on the notice as JSON (day, people, people_count,
-- hearts). Null for every other notice.
ALTER TABLE notification ADD COLUMN attrs TEXT;
