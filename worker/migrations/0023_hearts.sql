-- 0023_hearts: one heart across the product (plans/61). Every heart and
-- every reaction is a `like` row from the person (their profile has their
-- id) to what they hearted: a thing on an item (to_kind entity, attrs.item_id
-- the item), a casting in a Recast (to_kind relation, to_id the item,
-- attrs.part the casting's key), a comment (to_kind relation, to_id the
-- comment), or a collection (to_kind entity, attrs.item_id the collection).
-- attrs.emoji is the emoji when the person switched from the heart; absent
-- means the heart. One per person per target and part.

-- The old rule (one per person, thing, and kind) would refuse a second
-- casting's heart on the same item, and the moves below, so it goes first.
DROP INDEX IF EXISTS relation_mark_unique;

-- A heart is given in a collection (decision 2): a thing's like with no item
-- (set from a thing's own page through setMarks) shows nowhere and goes.
DELETE FROM relation
 WHERE kind = 'like' AND to_kind = 'entity' AND json_extract(attrs, '$.item_id') IS NULL;

-- Reactions on items (PUT /reactions) become likes of the item's thing,
-- remembered with the item, keeping their emoji ('like' was the heart).
UPDATE relation
   SET kind = 'like',
       to_id = (SELECT m.to_id FROM relation m WHERE m.id = relation.from_id),
       to_kind = 'entity',
       attrs = CASE WHEN json_extract(attrs, '$.emoji') IS NULL OR json_extract(attrs, '$.emoji') = 'like'
                    THEN json_object('item_id', relation.from_id)
                    ELSE json_object('item_id', relation.from_id, 'emoji', json_extract(attrs, '$.emoji')) END,
       from_id = relation.author_id
 WHERE kind = 'reaction'
   AND from_id IN (SELECT id FROM relation WHERE kind = 'member' AND to_id IS NOT NULL);

-- Reactions on comments become likes of the comment (decision 6).
UPDATE relation
   SET kind = 'like',
       to_id = relation.from_id,
       to_kind = 'relation',
       attrs = CASE WHEN json_extract(attrs, '$.emoji') IS NULL OR json_extract(attrs, '$.emoji') = 'like'
                    THEN '{}'
                    ELSE json_object('emoji', json_extract(attrs, '$.emoji')) END,
       from_id = relation.author_id
 WHERE kind = 'reaction'
   AND from_id IN (SELECT id FROM relation WHERE kind = 'comment');

-- A reaction on anything else (its item or comment gone) has nothing to point at.
DELETE FROM relation WHERE kind = 'reaction';

-- One of each mark per person, target, and part: the first row wins, so a
-- moved item reaction gives way to a like the person already had on the thing.
DELETE FROM relation
 WHERE kind IN ('want', 'done', 'own', 'like')
   AND rowid NOT IN (
     SELECT min(rowid) FROM relation
      WHERE kind IN ('want', 'done', 'own', 'like')
      GROUP BY from_id, to_id, kind, coalesce(json_extract(attrs, '$.part'), ''));

CREATE UNIQUE INDEX relation_mark_unique ON relation(from_id, to_id, kind, coalesce(json_extract(attrs, '$.part'), '')) WHERE kind IN ('want', 'done', 'own', 'like');

-- The count (decision 8): hearts on a comment, a casting, or an item's
-- castings by target; relation_like_item (0008) covers items and collections.
CREATE INDEX relation_like_target ON relation(to_id, kind, json_extract(attrs, '$.part')) WHERE kind = 'like';
