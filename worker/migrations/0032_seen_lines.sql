-- 0032_seen_lines: the one-time lines and cards a person has seen (#127,
-- #128), as a JSON array of names: first_save, first_collection,
-- first_friend_request, save_anywhere. POST /me/seen adds to it.
--
-- The rule for rows already here: a person who has already passed a moment
-- has no use for its line, so it is marked seen. Someone with a thing in a
-- collection they own gets first_save; someone who owns a collection other
-- than Saved gets first_collection; someone another person has added to
-- their Friends gets first_friend_request. save_anywhere is never set here,
-- so everyone with a save sees the Save from anywhere card once. No row is
-- deleted, and no other column changes.
ALTER TABLE person ADD COLUMN seen TEXT NOT NULL DEFAULT '[]';

UPDATE person SET seen = (
  SELECT json_group_array(line) FROM (
    SELECT 'first_save' AS line WHERE EXISTS (
      SELECT 1 FROM relation r JOIN entity col ON col.id = r.from_id
       WHERE r.kind = 'member' AND col.owner_id = person.id AND col.media_type = 'application/vnd.menagerie+json')
    UNION ALL
    SELECT 'first_collection' WHERE EXISTS (
      SELECT 1 FROM entity col
       WHERE col.owner_id = person.id AND col.media_type = 'application/vnd.menagerie+json' AND coalesce(col.subtype, '') <> 'saved')
    UNION ALL
    SELECT 'first_friend_request' WHERE EXISTS (
      SELECT 1 FROM edge e WHERE e.to_id = person.id AND e.kind = 'friend')
  )
);
