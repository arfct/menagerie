# 55. Link previews, gathered

Status: built 2026-11-02 (web).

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
- **Messages-style cards.** The picture runs across the top: wide pictures at 1.91:1, tall ones at 4:5 or 1:1, and grids whole. Below it a band shows the title, then the site with its rating. Cards without a picture get a link glyph.

## Not yet

- iOS and Android.
- A backfill for production places. They fill in as they are opened.
