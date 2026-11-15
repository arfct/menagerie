# Place photos: a picture with every place candidate

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): a place's own website image is now the fallback, behind the canonical page's picture ([38](38-canonical-pages.md), [39](39-page-fetcher.md))._

_Plan 33. 2026-10-09. Built. Takes up [issue #106](https://github.com/arfct/menagerie/issues/106). Siblings: [02](02-technical.md) (Resolvers), [10](10-urls-layout-structure.md) (Fetching a URL, the snapshot), [29](29-image-previews.md) (a preview is its source URL and a hash), [06](06-agents-and-mcp.md) (what an agent gets back)._

## Summary

An agent imported about 226 places through MCP. Every candidate came back with a name, an address, a phone number, and a Maps link, and no picture, so the agent ran a second pipeline, scraping thumbnails and patching them on. The product already knows how to keep a picture it is handed: a candidate's `entity_input.image` becomes the thing's `preview_src` when it is added (plan 29), and the link, recipe, product, and JSON-LD resolvers all set it from the page snapshot. The place resolver never did, because its data comes from Google and not from a page.

This plan gives a place candidate the picture its own website names: the `og:image` (or the next best the snapshot ranks) at `websiteUri`, read through the page snapshot that `pages/snapshot.ts` already keeps for everyone. It costs nothing per call, carries none of Google's photo terms, and reaches a place through the same `entity_input.image` every other resolver uses, so `add_items` with `resolve` stores the preview in the same call. Google's own place photos are designed here and not built: they bill per image, must show an attribution, and their URLs are of unknown life.

## Decisions

### The website's image, through the snapshot

For every place the resolver returns, when it has a `websiteUri`, the Worker takes the page snapshot of that URL and keeps its first image. The snapshot is the one from plan 10: metadata only, fetched once per URL and cached in R2 for thirty days for everyone, guarded against internal addresses, every redirect hop checked. A snapshot that is a bot wall or an error page lends nothing (`usable`), so a Cloudflare challenge's logo never becomes a cafe's picture.

The image rides on `entity_input.image`, not in the JSON-LD body. The body stays Google's data as before, so a place's content hash and identity do not change when its site swaps its picture; and the plan-29 path (`schedulePreview` → `hashPreview`) already reads `entity_input.image` when the bytes name no image of their own. No new field: the issue asked for one, and the contract already had it, unused for places.

### Bounded, and never the reason a resolve fails

A search returns up to five places; each may have a site, and some sites are slow or gone. The website fetches of one resolve run three at a time under one budget of four seconds for the whole batch (`PHOTO_BUDGET_MS`, `PHOTO_CONCURRENCY` in `resolvers/places.ts`). Each snapshot fetch keeps its own five-second deadline and two-megabyte cap. When the budget runs out, the candidates go back with whatever pictures arrived; a site that is down, walled, or silent costs its place the picture and nothing else. A failure inside the fetch is caught at the candidate, so `resolve_entity` answers as it did before this plan, with the same candidates in the same order, plus pictures where there are any.

Repeats are cheap: the second person to resolve the same cafe reads the cached snapshot, and an import of 226 places fetches each site once.

### What a viewer and an agent see

- `resolve_entity`: a place candidate's `entity_input.image` is its website's image when one was found; absent otherwise. The tool's description says so, so an agent knows not to run its own scrape.
- `add_items` with `resolve` at clear confidence, or `create_entity` / `add_items` with the candidate's `entity_input`: the new row's `preview_src` is that URL, hashed behind the response, and `preview_url` serves it sized for a card. One step, not three.
- A place already stored matches by its `google-place:` alias and comes back as `entity_id` without `entity_input`, as before; its preview is whatever it has. Backfilling pictures onto the 18 stored places is not in this plan.

### Google's place photos: designed, not built

Option 1 of the issue. What it would take, so the decision can be made with the numbers in view:

- **Field mask.** Add `places.photos` to `FIELDS` (and `photos` to `DETAIL_FIELDS`). Each place returns up to ten `{ name, widthPx, heightPx, authorAttributions[] }`; the first is Google's choice.
- **The image URL.** `GET https://places.googleapis.com/v1/{photo.name}/media?maxWidthPx=640&skipHttpRedirect=true` answers `{ name, photoUri }`. `photoUri` is a `lh3.googleusercontent.com` URL; its life is undocumented and must be measured before it is stored as `preview_src`. If it expires, the card falls back to its ThumbHash (plan 29) and never to a broken image; if it is short-lived, the Worker would have to re-mint it on read, which plan 29's model does not do.
- **Cost.** The media request is the Place Photo SKU, billed per photo on top of the search or details call. At five candidates per resolve that is up to five photo requests per row of an import; the right shape is one photo for the top candidate only, or only after the website gave nothing (option 3).
- **Terms.** `authorAttributions` (display name, URI, photo URI) must be shown with the photo. That is a new field on the entity (`image_attribution` or a schema.org `creditText` in the body) and a line under the picture in `EntityDetail`, `ItemMode`, and the card, which no other preview needs today.
- **Where it would go.** `websiteImages` already returns a map by Place ID; a `googlePhoto(ctx, key, p)` fallback for places with none would slot in behind it, gated by a `PLACES_PHOTOS` var so the bill is opt-in.

The decision waits on a measurement: run a real import with this plan deployed, count the candidates with and without an image, and read the bill. Below about half coverage the fallback is worth its cost and the attribution work; above it, it is not.

## Steps

1. `websiteImages` in `resolvers/places.ts`: concurrency three, one budget, failures swallowed; every path through `resolve` (by ID, by Maps URL with an ID, by search) passes its places through it. `candidateFromPlace` takes the image.
2. The spec: `resolveEntity`'s description names the image and what `add_items` does with it; `EntityInput.image` and `Candidate.entity_input` say where a picture comes from. Generated types and the MCP tool list follow.
3. Tests in `worker/tests/place-photos.test.ts`: a place whose site has an `og:image` gets it, absolute; a place with no site, or a site with no picture, gets none and the rest of the batch is untouched; a site that is down or silent past the budget leaves its candidate without a picture and the resolve answering; `add_items` with `resolve` stores `preview_src` in the same call.

## Not in this plan

Google place photos and their attribution (designed above, gated on a measurement); pictures for the places already stored; a picture for an Apple Maps or OSM place with no website; choosing among a site's several images; retrying a site that was down.

## What the build settled

- **No new API field.** The issue asked for "an image with the candidate"; `Candidate.entity_input.image` was already in the spec and consumed by `settleItem`, so the change is the resolver setting it and the descriptions saying so. An agent reads the same field for a place as for a link.
- **The budget is a race, not a cancel.** `websiteImages` races the worker pool against a timer and returns what has arrived; a fetch still in flight finishes on its own (its snapshot deadline is five seconds) and, when it does, writes the cache for the next resolve. Cancelling it would throw that away.
- **The shared cache shows in tests.** A test that counted fetches saw one fewer than it expected because an earlier test in the file had cached the site's snapshot in R2. That is the behaviour an import depends on; the test now asserts that only the sites named were fetched, not how many times.
- **`add_items` is exercised end to end** through the API with `fetch` stubbed for the one call, since `settleItem` takes no fetcher; the row's `preview_src` and the served `preview_url` are read back in the same test.

## Reopens when

A real import reports coverage: if fewer than about half the place candidates come back with a picture, build the Google photo fallback above with its gate, the attribution line, and a measured `photoUri` lifetime.
