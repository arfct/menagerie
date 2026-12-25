/**
 * The collections a viewer reaches, as a CTE over ?1 (the viewer) and ?2
 * (the list media type). The same rules as roleFor, narrowed to a person's
 * own reach: collections they own; and, from an owner neither side has
 * blocked, collections granted to them by name, through a group, or to the
 * owner's Friends when the owner has them in Friends, and public collections
 * they follow. Search and GET /me/changes read it. Each kind of grant is
 * found from the person's own rows, so the cost follows what one person
 * reaches and not how many grants there are; the unary + keeps SQLite on the
 * index by principal instead of the primary key, whose kind every row shares.
 */
export const REACH = `reach(id) AS (
  SELECT id FROM entity WHERE owner_id = ?1 AND media_type = ?2 AND deleted_at IS NULL
  UNION
  SELECT c.id FROM (
    SELECT g.resource_id AS id FROM access_grant g
     WHERE g.principal_kind = 'person' AND g.principal_id = ?1 AND +g.resource_kind = 'entity'
    UNION ALL
    SELECT g.resource_id FROM group_member m CROSS JOIN access_grant g ON g.principal_kind = 'group' AND g.principal_id = m.group_id
     WHERE m.person_id = ?1 AND +g.resource_kind = 'entity'
    UNION ALL
    SELECT o.id FROM edge f JOIN entity o ON o.owner_id = f.from_id AND o.media_type = ?2
     WHERE f.to_id = ?1 AND f.kind = 'friend'
       AND EXISTS (SELECT 1 FROM access_grant g WHERE g.resource_kind = 'entity' AND g.resource_id = o.id AND g.principal_kind = 'friends')
    UNION ALL
    SELECT r.to_id FROM entity s JOIN relation r ON r.from_id = s.id AND r.kind = 'follows'
     WHERE s.owner_id = ?1 AND s.media_type = ?2 AND s.subtype = 'saved'
       AND EXISTS (SELECT 1 FROM access_grant g WHERE g.resource_kind = 'entity' AND g.resource_id = r.to_id AND g.principal_kind = 'public')
  ) x CROSS JOIN entity c ON c.id = x.id
   WHERE c.media_type = ?2 AND c.deleted_at IS NULL AND c.owner_id <> ?1
     AND NOT EXISTS (SELECT 1 FROM edge b WHERE b.kind = 'block'
       AND ((b.from_id = ?1 AND b.to_id = c.owner_id) OR (b.from_id = c.owner_id AND b.to_id = ?1)))
)`;
