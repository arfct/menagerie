# 55. Link previews, gathered

Status: built 2026-11-02 (web), 2026-11-04 (iOS, Android).

Builds on plans/50 (anchors). Each thing's links are drawn the way Messages draws a link, and every thing with a page shows them, map places included, on a **Links** tab beside **Details** in the item view.

## Why

Before this, only 54 of 588 places in production had an anchor. The other 534 never got one because anchors were only synced when an item was saved through a path that read them. 494 of those 534 have a Maps link and 479 name their own website. The anchors list was also buried at the bottom of Details.

## What

- **Sources from the thing's own data.** `anchorsFromData` now takes the Maps page, every `sameAs` link the body names, aliases, and last the thing's own `url` (forced to https, without social and link-in-bio hosts).
- **Read on first open.** `GET /entities/{id}/anchors` (MCP `list_anchors`) reads links that are missing or a week stale, waits up to 3 s, and returns `syncing: true` when it needs longer. The client polls every 4 s, four times at most.
- **Better reads per source.** Wikipedia comes from its REST summary (lead text and thumbnail; link previews give it no description). IMDb's rating is parsed out of its preview title (`⭐ 9.3`).
- **Gathered view** (`app/lib/sources.ts`, `aggregateSources`). It holds:
  - **About:** the first description of 40 characters or more, in the order Wikipedia, Google Knowledge Graph, Open Library, the thing's own site, Yelp, IMDb, credited to its source.
  - **Ratings:** every source's rating, each on its own scale. Ratings are never averaged.
  - **Facts:** category (Google's when Maps gives one), address (linking to Maps), phone, website and runtime, each naming its source.
- **iOS.** `MenagerieKit/Sources.swift` ports `aggregateSources` (tested against the web's case), and the app's `ItemView` has the same Details and Links tabs, reading and polling `GET /entities/{id}/anchors` the same way.
- **Android.** `core/.../Sources.kt` ports `aggregateSources` with a JVM test, and `ItemActivity` has the same tabs, polling, and Add a link / remove.
- **Messages-style cards.** The picture runs across the top: each picture at its own ratio, held between 4:5 and 1.91:1 (cropped past either, a tall one from the top), and grids whole at theirs. A picture with no stored size starts at 1.91:1; the web reshapes it to its pixels once it loads. Below it a band shows the title, then the site with its rating. Cards without a picture get a link glyph.
- **Site icons.** The site line starts with the site's icon at 16 px. The API names it as `favicon_url`, Google's favicon service for the anchor's host at 64 px (`https://www.google.com/s2/favicons?domain=<host>&sz=64`), chosen over each page's own `<link rel=icon>` because it answers every host with one small PNG (586 to 2,314 bytes for the sources above) where a page's own `.ico` can run to 100 KB. Google answers a host it has no icon for with a 404 and a plain globe. The web, iOS and Android cards draw it; nothing is stored, so every existing anchor has one.

## Backfill

Built 2026-11-04 for the places that never got an anchor; opening a thing still syncs it as before.

- **What it does.** `backfillAnchors` (`worker/src/entities/backfill.ts`) walks every stored thing in id order and runs the same `syncAnchors` an open runs on each one whose data names anchors (`hasAnchors`) that are missing or a week stale (`anchorsBehind`). A thing already current costs two D1 reads and no outside fetch, so a run can start again from the beginning; the cursor lets it resume where it stopped.
- **Bounded batches.** `POST /admin/backfill/anchors?cursor=&limit=&dry=1` runs one batch and answers `{scanned, processed, failed, remaining, cursor}`. A batch syncs at most `limit` things (10 by default, 25 at most) and starts none after 20 s, one at a time. `dry=1` lists what is behind and fetches nothing. `worker/scripts/backfill-anchors.mjs` calls it until `cursor` is null and waits 3 s between batches (`--pause`). It retries a failed call three times and prints `--cursor` to resume with.
- **Who may call it.** Only a bearer equal to the `ADMIN_TOKEN` secret, which must be at least 32 characters. Any other caller, or every caller while the secret is unset, gets a 404. The route lives outside `/api`, so it is not in the spec and is not an MCP tool. The repo had no admin route, Cron Trigger or Queue before this. An operator route was chosen over a cron so nothing runs unless someone starts it and watches the counts.
- **What stays behind.** An anchor whose read fails keeps `fetched_at` empty. Every later run tries it again, as opening the thing does. A Maps page is read only through the page fetcher (plans/39). Locally, without `OG_FETCHER_TOKEN`, Maps anchors stay unread and so does any site that walls off the Worker.

Tested by `worker/tests/backfill.test.ts`, which uses a fake fetcher and covers the dry count, batches of 2 to the end, a second run with no fetches, the time budget, a week-old reread, and the token gate. On the local dev Worker it was run on 4 seeded places and one plain note:

| | Before | After |
| --- | --- | --- |
| Places with no anchor rows | 4 | 0 |
| Things with anchors | 0 | 4 |
| Anchor rows read | 0 | 4 of 6 |
| Behind (dry run) | 4 | 2 |

The two still behind are a Maps link and a site that refused the Worker, and neither can be read without the fetcher.

### Running it on production

From `worker/`, one statement per call.

1. Count before:
   ```
   npx wrangler d1 execute collections --remote --json --command "SELECT count(*) AS n FROM entity WHERE subtype = 'Place' AND deleted_at IS NULL"
   npx wrangler d1 execute collections --remote --json --command "SELECT count(*) AS n FROM entity WHERE subtype = 'Place' AND deleted_at IS NULL AND id NOT IN (SELECT entity_id FROM entity_anchor)"
   npx wrangler d1 execute collections --remote --json --command "SELECT count(DISTINCT entity_id) AS n FROM entity_anchor WHERE fetched_at IS NULL OR fetched_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-7 days')"
   npx wrangler d1 execute collections --remote --json --command "SELECT count(*) AS n FROM entity_anchor WHERE fetched_at IS NOT NULL"
   ```
2. Run it, after this change has deployed:
   ```
   export ADMIN_TOKEN=$(openssl rand -hex 32)
   echo "$ADMIN_TOKEN" | npx wrangler secret put ADMIN_TOKEN
   node scripts/backfill-anchors.mjs --origin https://menagerie.fyi --dry
   node scripts/backfill-anchors.mjs --origin https://menagerie.fyi
   ```
   The `--dry` total of `behind` is the exact count by the backfill's own rule. The SQL above approximates it. Stop the script at any time and rerun it with the `--cursor` it printed, or from the start.
3. Read back: run the four statements in step 1 again, then `--dry` again. Whatever is still behind is a link that could not be read. Take the secret off afterwards with `npx wrangler secret delete ADMIN_TOKEN`.

Unverified: the run on production. Whether a batch of 10 places stays inside the Worker's subrequest limit is also unmeasured. Each place makes about 3 to 6 outside fetches (its Maps page through the fetcher, its own site, a picture), so 10 places should use about 60, and `--limit` lowers the batch size if it doesn't fit.

## Not yet

- A way into the native item view from the iOS and Android apps' own screens: both open it only from `menagerie://e/{id}` (iOS also takes `/links` for the tab), and nothing links there yet.
