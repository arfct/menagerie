# Pictures from links

_Plan 64. 2026-11-19. Builds on [29](29-image-previews.md) (pictures referenced at their source, kept as a ThumbHash), [38](38-canonical-pages.md) (a place's Maps page and the picture ranks), [50](50-anchors.md) (anchors, and the primary anchor's picture offered at the `page` rank) and [56](56-link-sources.md) (link sources, recognized and unrecognized links)._

## Why

A thing with several links could show no picture while its links had pictures. On 2026-11-19, 9 shared places in production had no picture and a recognized link with one. Two causes:

- `syncAnchors` offered only the first anchor's picture, and skipped it when the first anchor was the Maps page, leaving that one to `applyCanonicalPage`.
- `applyCanonicalPage` read the Maps page with `canonicalPage(row)`, without the aliases. A place whose Maps page is named only by an alias (a pasted Maps link) passed the check in `syncAnchors`, which counts aliases, then returned early, so neither path offered the Maps photo. All 9 places had `page_url` null.

A link's card also showed nothing while its picture loaded, and dropped the picture when it failed.

## What

1. **The primary link with a picture.** `pictureFromLinks` walks the thing's recognized links in position order. The first whose picture fetches and hashes is the thing's picture, offered at the `page` rank, so a picture in the thing's own data, an upload, or a drawn cover still wins. A link with no picture is passed over. A picture that won't fetch is marked and the next link is tried. A picture that fetches but won't hash (an AVIF) is used only when no later link's picture hashes. Unrecognized links (`canonical = 0`) lend no picture, as before.
2. **The blurred thumbnail on the link.** That link keeps the picture's ThumbHash in `entity_anchor.image_hash` (migration 0033), and the API gives it as the anchor's `image_hash`. The web card paints it under the picture, fades the picture in over it, and keeps it when the picture fails. The thing's own `preview_hash` is set from the same fetch, so the thing's cover blurs the same way (plans/29). The picture is fetched once for both.
3. **Marks.** `image_hash` is null for not tried, `''` for a picture that would not fetch, and `~` for one that fetched and would not hash. Neither mark is shown as a hash. Reading the link again clears `''`, so a picture that failed once is tried again within a week (`ANCHOR_STALE_MS`), and a changed picture clears any hash.
4. **The Maps page by alias.** `applyCanonicalPage` takes the aliases, as `canonicalPage` and `syncAnchors` already do.
5. **When it runs.** On every sync (save, add again, the Links tab's first open), when a link is added and the thing is blank, and in the anchors backfill (plans/55), which now also visits a thing with a link picture that was never hashed. `pictureBehind` decides: a link has a picture to try, and the thing has no picture or that link's picture has no hash yet.

## Not in this plan

- The iOS and Android link cards read `image_hash` from the API but don't paint it yet; the thing's own picture and blur already reach them through `preview`.
- Pictures for things with no links are unchanged.

## Tests

`worker/tests/link-pictures.test.ts`: the dead-link fallback and the single fetch; the link's hash kept when the thing's own data names its picture; the AVIF fallback; unrecognized links; the dead mark cleared on a new read; a place whose Maps page is only an alias; the backfill finding and filling a blank thing.
