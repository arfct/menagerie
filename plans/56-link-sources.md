# 56. Link sources, as data

Status: built 2026-11-07 (web, iOS, Android).

As built 2026-11-15 (#228): plan 50 holds over this plan's alias rule. An added or upgraded link no longer adds the identifier it names to the thing's aliases; the link is kept and listed, and a shared record's identity comes only from its first writer and the server's resolvers.

Builds on plans/50 (anchors) and plans/55 (link previews). The sites whose links an anchor keeps in a canonical form are rows in the `link_source` table, not code. Any web link can be added to a thing; a link no source recognizes is kept, shown to everyone marked **Unrecognized**, and upgraded once a source recognizes it. Adding a site needs no deploy.

## Why

`anchorSource` was one function with a branch per site, and `POST /entities/{id}/anchors` refused any link it didn't know. Adding Tripadvisor and OpenTable took a release and a migration that widened the `kind` CHECK. Links from other sites, and share links, were refused outright.

## What

- **`link_source` table** (migration `0021_link_sources`). One row per source:
  - `kind`, the anchor kind (`yelp`); `site`, its name.
  - `rules`, a JSON list. Each rule has a `host` and `path` regular expression with named groups, optional `query` parameters each with a pattern, optional `flags`, the canonical `url` template (`https://www.yelp.com/biz/{biz}`), groups to `lower`, and an optional `alias` template (`imdb:{tt}`) for the identifier the link names.
  - `types`, the subtypes it may anchor (`["Place"]`), or null for any.
  - `read`, how its page is read: a prewritten `reader`, a `title_rating` pattern (IMDb's `⭐ 9.3`), the `image_meta` tag whose picture comes first (`twitter:image` for Knowledge Graph pages), a `reject_title` pattern (Google's plain search page).
  - `rating_scale`, `about_rank` (where its description ranks for About; null for never), and `position` (the order sources are tried).
- **Seeded with all eight sources**: Google Knowledge Graph, Google Maps, Yelp, Tripadvisor, OpenTable, Wikipedia, IMDb and Open Library. `src/entities/link-sources-seed.ts` holds the same rows for a request served before the table is read; `scripts/link-sources-sql.mjs` prints the migration's INSERTs from it, and a test holds the table and the file equal.
- **What stays code.** Two functions a row can name, and adding a third takes a deploy:
  - `extract: "google-maps"` reads a Maps place's customer id, which Maps links carry in a dozen shapes, one of them a hex pair inside the `data=` blob that is converted to a 64-bit decimal (plans/38).
  - `reader: "wikipedia"` (the REST summary) and `reader: "google-maps"` (the place's remembered preview) read previews another way than the page's link preview.
  - Google's short links (`share.google`, `maps.app.goo.gl`) are expanded before matching, as before.
- **Any web link.** `POST /entities/{id}/anchors` keeps a link a source recognizes, for the thing's type, in its canonical form. Any other http or https link is kept as given (forced to https, without its fragment), `kind: "web"`, `canonical = 0`, with the person who added it. The 409 for a link that anchors another thing applies only to canonical links. A non-canonical link is shown to everyone, marked, and never speaks for the thing: About, Ratings and Facts skip it, and its picture isn't offered as the thing's.
- **`entity_anchor.canonical`.** 1 for a link in a source's canonical form and for the thing's own website; 0 for a loose link. The `kind` CHECK that listed the kinds is gone (SQLite rebuilds the table); a kind is any `link_source.kind`, or `web`. Existing rows carry over as canonical.
- **The API** adds `canonical`, `rating_scale` and `about_rank` to each anchor, so the clients take a new source's scale and rank without a release. The clients fall back to the old fixed values for an answer without them.
- **Admin routes.** `GET /admin/link-sources` lists them. `PUT /admin/link-sources/{kind}` writes one: the body is the source without its kind. `DELETE` takes one off. A write is refused when a pattern doesn't compile, is over 300 characters, or repeats a group that itself repeats (`(a+)+`, which could run for a long time on some links), when a template names a group no pattern captures, or when it names a function that doesn't exist. Each Worker re-reads the table at most once a minute, so a change reaches every Worker within a minute.

## Upgrades

A loose link is upgraded when a source recognizes the link as kept, or the address its page ends at after redirects, or the page's `rel=canonical`. The row takes the canonical URL and the source's kind, its preview is read again, and the identifier it names joins the thing's aliases. It is dropped if the thing already has that link, and left as it is if another thing does.

1. **On add.** The page is read at once, so a share or short link that redirects to a known source (a `yelp.to` link) is upgraded before the answer.
2. **On open.** `syncAnchors` re-matches each loose link against the sources as they are now, and when the link is a week stale, against where its page says it lives.
3. **When a source is added.** `POST /admin/backfill/anchors` now also takes things holding a loose link that a source now recognizes, so after `PUT /admin/link-sources/{kind}` one backfill run upgrades them all.

## Adding a source

```
curl -X PUT https://menagerie.fyi/admin/link-sources/letterboxd -H "authorization: Bearer $ADMIN_TOKEN" -H 'content-type: application/json' -d '{
  "site": "Letterboxd",
  "rules": [{ "host": "^(?:www\\.)?letterboxd\\.com$", "path": "^/film/(?<slug>[a-z0-9-]+)", "url": "https://letterboxd.com/film/{slug}/" }],
  "types": ["Movie"], "rating_scale": 5, "about_rank": 45, "position": 70 }'
curl -X POST 'https://menagerie.fyi/admin/backfill/anchors?dry=1' -H "authorization: Bearer $ADMIN_TOKEN"
```

## Tests

`tests/link-sources.test.ts`: the seed matches the table and validates; Tripadvisor and OpenTable links canonicalize; types gate sources; the admin route refuses a runaway pattern, an uncaptured group, `web`, and unknown functions; a loose link is shown marked to another person, upgraded by the backfill after a source is added with no deploy, and a source taken off stops matching; a share link that redirects to Yelp is upgraded on add.
