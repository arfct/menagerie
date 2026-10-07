-- 0010_retire_friend_links: a friend link is now the person's profile
-- address with its token (plans/26, 2026-10-07), and the old /i/{token}
-- form is not kept. The links made before are retired; a person gets a
-- fresh one the next time they copy it.
DELETE FROM invite_link WHERE resource_kind = 'person';
