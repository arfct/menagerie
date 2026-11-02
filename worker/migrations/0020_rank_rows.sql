-- 0020_rank_rows (plans/54): rank becomes a sort with each person's
-- placement in their own `rank` relation (from the collection to the thing,
-- by the person, with a position and attrs.tier). Ranked collections become
-- lists that open sorted by the owner's rank, keeping the order they had both
-- by rank and by hand, and imply the liked tier for the places already made.

CREATE UNIQUE INDEX relation_rank_unique ON relation(from_id, to_id, author_id) WHERE kind = 'rank';

-- The owner's placements, from the member rows that had a place.
INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, position, attrs, visibility, created_at, updated_at)
SELECT 'rank-' || r.id, 'rank', r.from_id, r.to_id, 'entity', e.owner_id, r.position, '{"tier":"liked"}', 'inherit', r.created_at, r.updated_at
FROM relation r JOIN entity e ON e.id = r.from_id
WHERE r.kind = 'member' AND r.position IS NOT NULL AND e.subtype = 'ranked' AND e.media_type = 'application/vnd.menagerie+json';

-- Things not yet placed get hand positions after the placed ones.
UPDATE relation SET position =
  (SELECT coalesce(max(r2.position), 0) FROM relation r2 WHERE r2.kind = 'member' AND r2.from_id = relation.from_id)
  + (SELECT count(*) FROM relation r3 WHERE r3.kind = 'member' AND r3.from_id = relation.from_id AND r3.position IS NULL AND r3.id <= relation.id)
WHERE kind = 'member' AND position IS NULL
  AND from_id IN (SELECT id FROM entity WHERE subtype = 'ranked' AND media_type = 'application/vnd.menagerie+json');

UPDATE entity SET
  subtype = 'list',
  body = json_set(
    CASE WHEN json_extract(body, '$.default_view') = 'ranked' THEN json_remove(body, '$.default_view') ELSE body END,
    '$.default_sort', 'rank_owner',
    '$.rank_tier', 'liked'
  )
WHERE subtype = 'ranked' AND media_type = 'application/vnd.menagerie+json';
