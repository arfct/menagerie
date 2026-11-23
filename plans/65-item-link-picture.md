# A link's picture for one item

_Plan 65. 2026-11-19. Built 2026-11-19 (API, web). Builds on [38](38-canonical-pages.md) (an item's own picture), [50](50-anchors.md) (anchors), [51](51-cover-item.md) (the cover item), [56](56-link-sources.md) (recognized and unrecognized links) and [64](64-pictures-from-links.md) (a thing's picture from its links)._

## Why

A thing's picture comes from its primary link with a picture (plans/64), and it is the same in every collection that holds the thing. A collection's admin may want another of the thing's links to stand for it in their collection: the restaurant's own photo rather than the Maps one, the Wikipedia portrait rather than the Knowledge Graph collage. Pasting the picture's address (plans/38) works, but it loses the link: the picture doesn't follow the link when its page changes, and it has no blurred thumbnail.

## What

1. **The choice is the item's.** `PATCH /collections/{id}/items/{item_id}` (MCP `update_item`) takes `link`: the URL of one of the thing's links, as the Links tab lists it, or `null` to go back to the thing's own picture. It is kept in the item's `attrs` as `link`, so no migration. The thing, its anchors, and its picture in every other collection are unchanged.
2. **Admins choose it.** The picture is the collection's presentation, like the cover (plans/51), so it takes admin; an editor gets a 403. Saved counts: its owner is its admin.
3. **Unrecognized links may be chosen.** Plan 56 keeps a link no source recognizes from speaking for the shared thing, because anyone who holds the thing can add one and it would then show everywhere. Here the admin's choice shows only in their own collection, and an admin could already give the item any picture by its address (plans/38), so refusing a loose link's picture would protect nothing.
4. **Only a link with a picture.** A URL that isn't one of the thing's links, or a link with no picture, or one whose picture is known not to load (`image_hash = ''`, plans/64), is refused with a 400.
5. **One slot with the item's own picture.** The chosen link and an own picture (plans/38) are two ways to set the same thing, so the last one set wins: choosing a link clears `image`, and setting `image` clears `link`. Sending both is a 400.
6. **The blurred thumbnail.** When the chosen link's picture was never hashed (plans/64 hashes only the first link that loads), the choice fetches and hashes it once and keeps the hash on the link, so the item paints its blur before the picture arrives and keeps it if the picture fails. Locally and in tests without outbound fetches (`PREVIEW_FETCH=0`) it stays unhashed.
7. **Resolved on the server.** The item carries the chosen picture in the fields clients already draw: `image` (sized for a card) with `image_hash`, `image_width` and `image_height`, and `link` names the link in use. iOS, Android and the web draw `image` over the thing's picture already, so no client needs a release to show it. The same picture is the item's in the collection's mosaic (`previews`), as the collection's cover when the item is the cover (`cover_url`), and in the share image (`og.png`). The mosaic now uses the item's own picture (plans/38) the same way; before, only the cover did.
8. **When the link goes.** A choice whose link is removed, or whose picture is gone or found dead, lapses on read, as a cover does when its item leaves (plans/51): the item shows the thing's picture again, with no cleanup on each path. If the link comes back, so does the choice. When an unrecognized link is upgraded to its source's canonical link (plans/56), the choice follows it to the new URL.
9. **What it travels with.** Moving or copying an item (plans/52) carries the choice with its note and tags, as it carries the own picture; it applies wherever the thing has that link. Replacing the item's thing (plans/13) keeps the choice; it applies if the new thing has the link, which carrying the links (#229) usually makes so.

## Web

- **On the link.** A long press on a link card, or a right click, opens its context menu (plans/31). For an admin, on a link with a picture, its first row is "Use as this item's picture", or "Use the automatic picture" on the link in use, which goes back to the thing's own picture. The menu also holds Open link, Copy link and, where allowed, Remove link. The link in use is marked "This item's picture" under its card. The choice lives only on the link: there are no buttons on the card and no row in the item's menu.

## Not in this plan

- Choosing on iOS and Android: they show the chosen picture through `image`, and choosing waits for their item menus.
- Exports and the self-contained link (plans/02) carry no pictures today and are unchanged.
- An editor's choice. Editors can still set the item's own picture by address (plans/38), which replaces an admin's chosen link, as it replaced the shared picture before.
- An activity entry for the change; changing the own picture never had one.

## As built

- The resolution is one module, `worker/src/collections/picture.ts` (`itemPicture`, `chosenLinks`), read by the item list, the summary's mosaic and cover (a join on the member's `attrs.link`), and `og.png`. The item list makes one more statement only when an item on the page has a chosen link.
- The choice waits up to 1.5 s for the picture's hash and finishes it in the background past that.
- Checked on the local dev server with three links inserted into local D1 by hand (a Yelp link, the place's own site, and an unrecognized blog link, each with a picsum picture), since the local Worker doesn't read outside pages: choosing the site's link from the Links tab and from the item menu's chooser changed the item's card and the collection's mosaic, left the same place's card in another collection as it was, and hashed the picture on choosing.

## Tests

`worker/tests/item-link-picture.test.ts`: choosing a second link's picture changes the item's picture, hash and size, the mosaic and the cover in that collection, and not the thing's picture or the same thing's item in another collection; `null` resets; an unrecognized link may be chosen; a link that isn't the thing's, one with no picture, and one whose picture is dead are refused; a removed link falls back; an upgraded link keeps the choice; an editor is refused; setting `image` clears `link`.
