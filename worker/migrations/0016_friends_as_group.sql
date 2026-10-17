-- 0016_friends_as_group (plans/48): adding someone to Friends is one
-- person's act. A friend edge from A to B already meant "B sees what A
-- shares with friends"; it no longer waits for its partner. Every open
-- request becomes the add its sender asked for (they meant to share), and
-- the request kind is no longer written.
INSERT OR IGNORE INTO edge (from_id, to_id, kind, created_at)
  SELECT from_id, to_id, 'friend', created_at FROM edge WHERE kind = 'friend_request';
DELETE FROM edge WHERE kind = 'friend_request';

-- When the person last looked at who shares with them: newer adds count on Sharing.
ALTER TABLE person ADD COLUMN sharing_seen_at TEXT;
-- Who sees a new collection when its maker doesn't say: only them, or their Friends.
ALTER TABLE person ADD COLUMN default_visibility TEXT NOT NULL DEFAULT 'private' CHECK (default_visibility IN ('private', 'friends'));
-- Whether "added you to Friends" also comes by email (once per person who adds).
ALTER TABLE person ADD COLUMN friend_emails INTEGER NOT NULL DEFAULT 1 CHECK (friend_emails IN (0, 1));
