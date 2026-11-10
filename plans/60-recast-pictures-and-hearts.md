# Recasts: the people they name, as records

_Plan 60. 2026-11-10. Built 2026-11-10 on branch recast-people, steps 1 to 3 and the code for step 4 (not yet run on production; see Built). Follows [59](59-dreamcast.md) (Dream Cast, shown as Recast) and builds the read-time half of [58](58-public-people-and-credits.md) decision 7 for the people a Recast names. Hearts on a Recast's roles are plan [61](61-hearts.md)'s, as one case of hearts across the product. Siblings: [29](29-image-previews.md) (previews and ThumbHash placeholders), [38](38-canonical-pages.md) (picture origins)._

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

## Built

Steps 1 to 3 and the backfill's code are on branch `recast-people`; the production run of step 4 waits for the user's go-ahead. What differs from the decisions above:

1. **Decision 1: 250, not 208.** `sizedImage` rounds a width down to a Wikimedia step, so twice the 104px tile (208) would ask for 120. The renderer asks 250 for portraits (`PORTRAIT_WIDTH`) and 336 (the 330 step) for the poster. Verified in the browser: every Wikimedia request carries a width.
2. **Decisions 2 and 3: where the records are made.** Not in `putEntity` (it has no `ctx`) but beside `schedulePreview` at its four call sites (`POST /entities`, add by `entity`, add by resolved `entity_input`, replace an item's entity), through `savePeople` (`worker/src/entities/recast-people.ts`). Record rows are made inside the request in batches of 4 under a 6 s budget and a cap of 80 people a save; the picture fetch and hash go to `ctx.waitUntil`. Ids left over (cap, budget, a failure) are made by the next save of the Recast or the backfill. The record is made from what the Recast carries (`@type`, `sameAs`, `name`, `image`) with no Wikidata read; an existing record (found by the body's id as an alias, so also one made by `credits`) is reused and offered the picture with origin `data`. A record found only under the person's other id scheme (a Recast naming `imdb:nm…`, a record with only `wikidata:Q…`) is not matched and a second record is made; the Wikidata resolver's two-alias records match either. A node with an id and no name is skipped.
3. **Decision 4: a read of its own.** `RenderParams.people` is built by the page, not the server: `GET /entities/{id}/people` (`getEntityPeople`, no MCP tool; spec and generated files updated) answers `{ people: { [sameAs]: { id, preview } } }` from one alias query per 90 ids (`recordsFor`), and `PageRenderer` fetches it beside the body for a DreamCast in `one` and `preview` modes. The film itself (`about.sameAs`) is in the same map when a Movie or TVSeries record is stored, which is how the poster takes the stored film's preview. The renderer draws with `cover()`; a portrait with no hash falls back to initials when it fails to load, one with a hash stays blurred. Not wired for a frame-trusted Recast (none exists).
4. **Decision 5.** `RendererMessage.open`; `PageRenderer` navigates to `/e/{id}` with the router. The portrait and the name are one `a.hit` with a real `href` (middle click works). Preview and `edit` do not link.
5. **Open 1, directors:** included; each costs one record.
6. **Step 4, the backfill.** `POST /admin/backfill/recast-people?cursor=&limit=&dry=1` (operator route, plan 55's gate) and `worker/scripts/backfill-recast-people.mjs --origin <url> [--dry] [--limit N] [--cursor C]`. A Recast is behind when a person it names has no record, or has one with no picture kept though the Recast carries one. Each call returns `{scanned, processed, failed, remaining, cursor, unrecorded, created}`. The exit's count is one statement (`UNRECORDED_PEOPLE_SQL`, `worker/src/entities/backfill-recast-people.ts`), the same the route returns as `unrecorded`:

   ```sql
   SELECT count(DISTINCT j.value) AS n FROM entity e, json_tree(e.body) j
   WHERE e.subtype = 'DreamCast' AND e.media_type = 'application/ld+json' AND e.deleted_at IS NULL AND e.body IS NOT NULL
   AND j.key = 'sameAs' AND j.type = 'text' AND (j.value LIKE 'wikidata:Q%' OR j.value LIKE 'imdb:nm%')
   AND (j.path LIKE '%.originalActor' OR j.path LIKE '%.actor' OR j.path LIKE '%.director' OR j.path LIKE '%.director[%]')
   AND NOT EXISTS (SELECT 1 FROM entity_alias a JOIN entity p ON p.id = a.entity_id WHERE a.uri = j.value AND a.scope = '' AND p.subtype = 'Person' AND p.deleted_at IS NULL)
   ```

   Production run, after deploy and the user's go-ahead: `wrangler d1 execute collections --remote --json --command "<the statement on one line>"` (before), `openssl rand -hex 32 | npx wrangler secret put ADMIN_TOKEN`, `ADMIN_TOKEN=… node worker/scripts/backfill-recast-people.mjs --origin https://menagerie.fyi --dry`, the same without `--dry`, the count again (0 expected), then `npx wrangler secret delete ADMIN_TOKEN`. Per-batch subrequest use is unmeasured until the first real batch; a Recast with 19 new people is about 19 picture fetches plus D1 writes, so the default limit of 10 Recasts may be too many for one call (the 20 s budget stops it first; lower `--limit` if a call fails).

Verified: `worker/tests/recast-people.test.ts` (Rope's 19 ids saved, 19 records, ids and hashes read back; a second Recast shares records and fetches nothing; a typed name makes no record; the backfill's dry run, batches of one, second run fetching nothing, and the token gate); `renderers/tests/dream-cast.test.mjs` (sizing and preference). Locally against live Wikimedia: a Rope save took 0.75 s, 19 of 19 people had records with hashes, the Recast's portraits all drew from sized URLs, clicking James Stewart opened his record at `/e/{id}`, and with Wikimedia blocked every tile showed its blur (`recast-people-shots/` in scratch). Step 2's "network throttled" check was done by blocking Wikimedia, which shows the same placeholders and the failure case together.

Not done: the production backfill; a poster for a film with no stored record has no hash, so a failed poster is removed and leaves its column empty (as before this plan).
