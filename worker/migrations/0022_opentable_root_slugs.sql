-- 0022_opentable_root_slugs (plans/56): OpenTable also links a restaurant at
-- the site's root (opentable.com/passionfish-pacific-grove). The opentable
-- row gains that rule; the value is printed by scripts/link-sources-sql.mjs
-- from src/entities/link-sources-seed.ts. Links kept as loose 'web' anchors
-- before this are upgraded when their thing is opened or by the backfill.
UPDATE link_source SET rules = '[{"host":"^(?:www\\.|m\\.)?(?<site>opentable\\.(?:[a-z]{2,3}|co\\.[a-z]{2}|com\\.[a-z]{2}))$","path":"^/r/(?<slug>[a-z0-9-]+)","flags":"i","lower":["slug"],"url":"https://www.{site}/r/{slug}"},{"host":"^(?:www\\.|m\\.)?(?<site>opentable\\.(?:[a-z]{2,3}|co\\.[a-z]{2}|com\\.[a-z]{2}))$","path":"^/restaurant/profile/(?<id>\\d+)","url":"https://www.{site}/restaurant/profile/{id}"},{"host":"^(?:www\\.|m\\.)?(?<site>opentable\\.(?:[a-z]{2,3}|co\\.[a-z]{2}|com\\.[a-z]{2}))$","path":"^/(?!(?:gift-cards|dining-rewards|privacy-policy|terms-of-use|cookie-policy|restaurant-owners)/?$)(?![^/]*-restaurants/?$)(?<slug>[a-z0-9]+-[a-z0-9-]+)/?$","flags":"i","lower":["slug"],"url":"https://www.{site}/{slug}"}]', updated_at = '2026-11-09T00:00:00.000Z' WHERE kind = 'opentable';
