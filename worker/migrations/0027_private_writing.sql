-- What a person writes is theirs (plans/62, item 1.7; issue #225).
--
-- Markdown, plain text, HTML, prompts, and the config types (shell, TOML,
-- YAML, INI, CSS, keyboard layouts, mail filters, search descriptions) move
-- from the shared scope '' to their owner's personal scope, as new saves of
-- them now are (worker/src/entities/types.ts).
--
-- The rule, for rows of those types in scope '':
--   * a row with an owner moves to scope = owner_id, and its aliases with it;
--   * a row with no owner (owner_id '', left by an account deleted before
--     this change) stays in scope '', since there is no one to give it to;
--   * a row whose owner already holds the same bytes in their own scope
--     stays where it is, so the unique (media_type, content_hash, scope)
--     rule cannot be broken;
--   * an alias that already names another of the owner's things stays with
--     that thing, and the moving row's copy of it is dropped.
-- No row is deleted. References other people hold to a moved row stay; the
-- read rule (worker/src/collections/store.ts, referenceHolds) decides what
-- they show. Running it twice changes nothing the second time.
--
-- Counts, before and after, on production (read only):
--   SELECT media_type, subtype, scope = '' AS shared, count(*) FROM entity
--   WHERE media_type IN ('text/markdown','text/plain','text/html','text/vnd.menagerie.prompt','text/x-shellscript','application/x-sh','application/toml','application/yaml','text/x-yaml','application/x-ini','text/css','application/vnd.menagerie.keyboard+json','application/atom+xml','application/opensearchdescription+xml')
--      OR (media_type = 'application/ld+json' AND subtype = 'Prompt')
--   GROUP BY 1, 2, 3

UPDATE OR IGNORE entity_alias
SET scope = (SELECT e.owner_id FROM entity e WHERE e.id = entity_alias.entity_id)
WHERE scope = '' AND entity_id IN (
  SELECT e.id FROM entity e
  WHERE e.scope = '' AND e.owner_id <> ''
    AND (e.media_type IN ('text/markdown','text/plain','text/html','text/vnd.menagerie.prompt','text/x-shellscript','application/x-sh','application/toml','application/yaml','text/x-yaml','application/x-ini','text/css','application/vnd.menagerie.keyboard+json','application/atom+xml','application/opensearchdescription+xml')
      OR (e.media_type = 'application/ld+json' AND e.subtype = 'Prompt'))
    AND NOT EXISTS (SELECT 1 FROM entity d WHERE d.media_type = e.media_type AND d.content_hash = e.content_hash AND d.scope = e.owner_id)
);

DELETE FROM entity_alias
WHERE scope = '' AND entity_id IN (
  SELECT e.id FROM entity e
  WHERE e.scope = '' AND e.owner_id <> ''
    AND (e.media_type IN ('text/markdown','text/plain','text/html','text/vnd.menagerie.prompt','text/x-shellscript','application/x-sh','application/toml','application/yaml','text/x-yaml','application/x-ini','text/css','application/vnd.menagerie.keyboard+json','application/atom+xml','application/opensearchdescription+xml')
      OR (e.media_type = 'application/ld+json' AND e.subtype = 'Prompt'))
    AND NOT EXISTS (SELECT 1 FROM entity d WHERE d.media_type = e.media_type AND d.content_hash = e.content_hash AND d.scope = e.owner_id)
);

UPDATE entity
SET scope = owner_id
WHERE scope = '' AND owner_id <> ''
  AND (media_type IN ('text/markdown','text/plain','text/html','text/vnd.menagerie.prompt','text/x-shellscript','application/x-sh','application/toml','application/yaml','text/x-yaml','application/x-ini','text/css','application/vnd.menagerie.keyboard+json','application/atom+xml','application/opensearchdescription+xml')
    OR (media_type = 'application/ld+json' AND subtype = 'Prompt'))
  AND NOT EXISTS (SELECT 1 FROM entity d WHERE d.media_type = entity.media_type AND d.content_hash = entity.content_hash AND d.scope = entity.owner_id);
