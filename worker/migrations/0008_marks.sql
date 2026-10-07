-- 0008_marks: what a person has with a thing (plans/25). Statuses and item
-- likes become marks: relation rows from the person to the thing, kind want,
-- done, own, or like, at most one of each per person and thing. A person's
-- marks show to their friends unless they choose otherwise.
ALTER TABLE person ADD COLUMN marks_visibility TEXT NOT NULL DEFAULT 'friends' CHECK (marks_visibility IN ('friends', 'me'));

-- A status was a row from the person's Saved collection; it becomes the mark it stands for, from the person.
-- Every status was written "me" by the code, never by a choice, so the moved marks follow the person's setting.
UPDATE relation
   SET kind = CASE json_extract(attrs, '$.status') WHEN 'been' THEN 'done' WHEN 'recommend' THEN 'like' ELSE json_extract(attrs, '$.status') END,
       from_id = (SELECT e.owner_id FROM entity e WHERE e.id = relation.from_id),
       attrs = CASE json_extract(attrs, '$.status') WHEN 'been' THEN json_object('times', 1, 'last_at', updated_at) ELSE '{}' END,
       visibility = 'inherit'
 WHERE kind = 'status' AND json_extract(attrs, '$.status') IN ('been', 'want', 'own', 'recommend');
DELETE FROM relation WHERE kind = 'status';

-- A like on an item was a reaction on the membership; it becomes a like of the thing, remembered with the item.
UPDATE relation
   SET kind = 'like',
       to_id = (SELECT m.to_id FROM relation m WHERE m.id = relation.from_id),
       to_kind = 'entity',
       attrs = json_object('item_id', relation.from_id),
       from_id = relation.author_id
 WHERE kind = 'reaction' AND json_extract(attrs, '$.emoji') = 'like'
   AND from_id IN (SELECT id FROM relation WHERE kind = 'member');

-- One of each mark per person and thing: the first row wins.
DELETE FROM relation
 WHERE kind IN ('want', 'done', 'own', 'like')
   AND rowid NOT IN (SELECT min(rowid) FROM relation WHERE kind IN ('want', 'done', 'own', 'like') GROUP BY from_id, to_id, kind);

CREATE UNIQUE INDEX relation_mark_unique ON relation(from_id, to_id, kind) WHERE kind IN ('want', 'done', 'own', 'like');
CREATE INDEX relation_like_item ON relation(json_extract(attrs, '$.item_id')) WHERE kind = 'like';
