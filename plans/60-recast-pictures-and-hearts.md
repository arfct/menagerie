# Recasts: the people they name, as records

_Plan 60. 2026-11-10. Proposed, not built. Follows [59](59-dreamcast.md) (Dream Cast, shown as Recast) and builds the read-time half of [58](58-public-people-and-credits.md) decision 7 for the people a Recast names. Hearts on a Recast's roles are plan [61](61-hearts.md)'s, as one case of hearts across the product. Siblings: [29](29-image-previews.md) (previews and ThumbHash placeholders), [38](38-canonical-pages.md) (picture origins)._

## Summary

The actors in a Recast are not things today. Each is a Person node inside the Recast's body, and its `image` is a Wikimedia Commons `Special:FilePath` URL that the renderer loads as it is: the original file, with no ThumbHash and no link anywhere. This plan makes every actor a Recast names by id the shared Person record for that id, so the actor can be linked to and their picture is sized, hashed, and cached the way every other thing's picture is.

The Recast itself and its roles stay in the Recast's body. Nothing about a role becomes a record.

## Settled (measured 2026-11-10)

- **What a portrait costs today.** James Stewart's P18 through `Special:FilePath` with no width is 1,434,209 bytes; the same file at `?width=330` is 40,003 bytes. A Recast of Rope draws 19 portraits; a tile is 104 pixels wide (88 in the narrow layout, `--tile-w` in `dream-cast.js`).
- **Where the hash comes from for a thing.** `hashPreview` and `offerPicture` (`worker/src/entities/preview.ts`) fetch the picture sized to `CARD_WIDTH` (640), hash it, and keep `preview_src`, `preview_hash`, `preview_width`, `preview_height` on the entity row. `previewOf` hands out `preview_url` sized by `sizedImage` (`spec/catalog/images.js`, which knows Wikimedia's width steps). Renderers draw it with `cover(tag, src, hash)` (`renderers/src/picture.js`).
- **Why a Recast's people get none of it.** Plan 58 built only the write-time half of decision 7: `fill.ts` writes a picture URL into each Person node on save. Nothing resolves a body's `sameAs` on read, and no entity row stands behind a Person node, so there is no preview row to hash and no page to link to. The renderer (`renderers/src/dream-cast.js`, `face()`) draws `person.image` directly.
- **A shared Person has a page.** A record in `scope = ''` opens at `/e/{id}` (`worker/app/routes/e.$id.tsx`) like any thing.

## Decisions (Proposed)

1. **Sized URLs now.** The renderer asks for portraits and the poster through `sizedImage` at twice the width it draws them, measured from the tile. Wikimedia returns the resized file. Renderer only; it stands on its own and helps Recasts stored before the rest lands.
2. **The actors are shared Person records.** On save, every Person node in a Recast with a `wikidata:` or `imdb:` id (original and new actors, and the director) is found or created as the shared record for that id (plan 58 decision 1, `scope = ''`), and the picture the body carries is offered to that record with origin `data`. The existing pipeline sizes and hashes it once, for every Recast that names the person. A typed name with no id stays a name with initials.
3. **The body keeps the ids and names; the records are found by id on read.** The body is not rewritten to point at entity ids, so its export reads on its own (plan 59 decision 2). On read, the product looks up the records for the ids one body names, by alias, in one query.
4. **The renderer gets the people as records.** `RenderParams` gains `people: { [sameAs]: { id, preview } }`: each record's entity id and its `RenderPreview` (`preview_url`, `hash`, `width`, `height`). The renderer prefers `people[sameAs].preview` to the body's `image` and draws it with `cover()`, so a portrait shows its blur until it loads and stays blurred if it fails. The poster does the same from the stored film's preview.
5. **Each actor links to their record.** In `one` mode, an actor's portrait and name link to `/e/{id}`; the renderer posts `{ open: id }` (a new `RendererMessage` field beside `select` and `draft`) and the host navigates, as the renderer has no router of its own. In `edit` mode they do not link.
6. **The shared record's picture is the one the product keeps.** A body's `image` that differs from the record's (a picture the Recast's writer chose) is offered to the record and kept only by plan 38's ranking; the renderer draws the record's.

## Steps

1. Decision 1: sized portraits and poster in `dream-cast.js`. Exit: the Rope Recast's 19 portrait requests all carry a width and none returns the original file (network log); `npm test -w renderers` passes.
2. Decisions 2 to 4: records on save, `people` in `RenderParams`, `cover()` in the renderer. Exit: a test that saves a Recast naming nine ids and reads back a `people` map with an id and a hash for each; a screenshot with the network throttled shows nine blurred placeholders.
3. Decision 5: links. Exit: clicking James Stewart in the Rope Recast opens his record's page (screenshot).
4. A backfill for Recasts stored before step 2, shipped as code per the repo's backfill recipe and run on production after the user's go-ahead. Exit: the count of Person ids named in Recast bodies with no shared record reads 0 after the run (numbers before and after in the report).

## Open

1. **Directors.** Decision 2 includes `about.director`. The renderer does not draw directors today; making their records costs one more row each and gives later work (plan 58's index) the link.

## Not in this plan

- Hearts on roles: plan [61](61-hearts.md).
- A page listing every Recast that names a person: plan 58's general `sameAs` index.
