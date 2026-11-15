# The cover item

_Plan 51. 2026-10-25. API built; UI to come. Siblings: [10](10-urls-layout-structure.md) (the cover mosaic), [24](24-pages-and-people.md) (picture shapes), [29](29-image-previews.md) (pictures referenced at their source), [38](38-canonical-pages.md) (an item's own picture)._

## Summary

A collection's picture is the mosaic of its first four things with pictures, so it changes whenever the order does. A person can now pick one item as the collection's cover instead. The cover then stands alone wherever the collection is drawn (the grid, the share sheet, the panel) and is its share image. Nothing else about the item changes.

## Decisions

- **One cover per collection, chosen by item.** `update_item` takes `cover: true` to make the item the cover, replacing any other, and `cover: false` to clear it if it is this item. The collection keeps `cover_entity_id` (already in the API, until now only used by the share image); `update_collection` can still set it directly, and `null` returns to the mosaic.
- **Only a thing in the collection.** Setting a cover that isn't a member is refused. A cover whose item leaves (removed, moved out, its section removed) lapses on read, with no cleanup on each path: the summary resolves the cover through the member row. Replacing an item's thing carries the cover to the new thing.
- **The item's picture, not only the thing's.** If the item has its own picture (plans/38), the cover is that; otherwise it's the thing's.
- **Alone, not first.** With a cover, `previews` holds just the cover, so every client that draws `previews` shows it filling the tile with no change. Leading a mosaic with it was the alternative; a single chosen picture is what "cover" means on a book or an album, and it reads at the small sizes the share sheet uses.
- **Admin chooses it.** The cover is the collection's own presentation, like its title, so it takes admin, as `update_collection` does. Editors still shape the mosaic by ordering.
- **Read back as `cover_item_id`**, beside `cover_url`, so a client can mark the cover in the item list.

## API

| Call | Effect |
|---|---|
| `PATCH /collections/{id}/items/{item_id}` `{ "cover": true }` | This item is the cover |
| `PATCH /collections/{id}/items/{item_id}` `{ "cover": false }` | No cover, if it was this item |
| `PATCH /collections/{id}` `{ "cover_entity_id": "<thing in it>" }` | The same by thing; `null` clears |
| `CollectionSummary.cover_item_id`, `cover_url`, `previews` | The chosen item, its picture, and the cover alone |
| `GET /collections/{id}/og.png` | Redirects to the cover's picture, or draws a drawn cover on paper |

MCP agents get `cover` on `update_item` from the spec.

## UI (next)

- Item menu: "Use as thumbnail" / "Remove as thumbnail", for admins. Built on the web 2026-11-02; iOS and Android still to do.
- A small mark on the cover item in the list and grid views, read from `cover_item_id`.
- Collection settings: the current cover with "Use mosaic" to clear.
- As built on the web (2026-11-15): the list and grid views mark the cover item with a small "Thumbnail" badge on its picture, read from `cover_item_id`; the collection's Details dialog shows the current thumbnail and, while one is chosen, "Use mosaic", which sets `cover_entity_id` to null.

## What would reopen it

- People asking for a mosaic that leads with a chosen item, or a cover from outside the collection (an upload just for the collection).
- Editors on shared lists wanting to set it.
