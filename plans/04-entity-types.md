# Entity types and collection types: inventory and build order

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): per-type statuses were replaced by marks ([25](25-marks.md)); the type list is now the catalog's ([18](18-type-catalog.md)); a link is stored as a `WebPage` record ([42](42-every-type-in-the-gallery.md)); fonts and routes became links ([43](43-vocabulary.md))._

_Plan 04 of 06. 2026-09-21, amended 2026-09-22 to the entity-plus-relation storage model ([07](07-implementation.md), step 0). Amended 2026-09-28 ([08](08-design-notes-review.md)): `link` joins v1 as the fallback for any URL; event, file, and organization rows added. Siblings: [01](01-intent-and-strategy.md), [02](02-technical.md), [03](03-social-fabric.md), [05](05-brand-and-positioning.md), [06](06-agents-and-mcp.md)._

## Summary

Twenty entity types are scored on a five-input rubric. Places lead at 10, film and music tie at 9, color palette is fourth at 8, recipe and book tie fifth at 8. The owner set v1 as places, recipes, colors, and setups; the rubric supports three and ranks the fourth's parts. Setups are argued as a collection kind that introduces `product`. The second wave is undecided; the rubric says film and music.

## Type is media type; identity is content hash unless the bytes point elsewhere

An entity is typed bytes: a media type, with schema.org `@type` as sub-type for JSON-LD. Content hash is exact and free. A resolver exists only where the bytes refer to something outside themselves, and that resolver is the whole registry problem for that type. Where identity below reads "hash," normalization is the registry.

## Inventory

| Type | Identity | Form | Preview | Import | Sent because |
| --- | --- | --- | --- | --- | --- |
| place | Google Place ID; OSM id; name + coordinates | ld+json Place | map pin | Takeout CSV; a Google Maps shared list link (as built, #107); Apple Guides link | trip lists |
| restaurant | a place with a category | as place | map pin | as place | dinner recs |
| trail | OSM relation id; geometry hash | GPX | map line | AllTrails GPX | trip hikes |
| film | IMDb id | JSON | poster card | Letterboxd, IMDb CSV | year-end lists |
| book | ISBN, rolled to Open Library work | JSON | cover card | Goodreads CSV | reading lists |
| music | UPC, ISRC | JSON | cover card | Spotify export | year-end lists |
| product | canonical URL; GTIN or ASIN when derivable | URL + OpenGraph | OG card | pasted URL; Amazon order history | setups |
| app | bundle id / package name | JSON | icon card | Brewfile | setups |
| recipe | canonical URL + ingredient hash | ld+json Recipe | renderer exists | publisher JSON-LD, two fallbacks; Paprika | a week of dinners |
| wine | LWIN (coverage unverified) | JSON | label image | CellarTracker CSV | what to bring |
| color palette | hash of ordered colors, color space explicit | CSS Color 4 list | renderer exists | palette files, palette-site URLs | designers trade them |
| font | family + foundry | name + URL | specimen | OS listing | type pairings |
| link (was bookmark) | canonical URL | URL | OG card | browser HTML, Pocket; any pasted URL | link roundups; the fallback when no resolver claims a URL |
| event | hash of start, title, place | ld+json Event | text | ICS | invitations, which calendars already send |
| file | content hash; external URL as alias | the file, or a reference | icon card | cloud share links | manuals, PDFs |
| organization | website domain | ld+json Organization | text | none | none yet; waits for relationships |
| small HTML site | hash | text/html | the page, sandboxed | ephemeral links | existing use |
| contact | hash of fields | mecard | renderer exists | vCard | one at a time |
| prompt / agent config | hash | markdown | rendered markdown | the file | practitioners trade them |
| terminal config | hash | text | code block | dotfiles | setups |
| keyboard config | hash | JSON | key grid (none) | device export | one known user |
| workout | file hash | FIT, GPX | route map | Strava, Garmin | none beyond source |
| Gmail filter | hash | XML | text | XML export | kept, not sent |
| Chrome search | URL template | JSON | text | none | none observed |

Registry mode by identity: global for public identifiers and exact hashes (place, film, music, palette, HTML site, prompt, terminal, keyboard, workout); global with per-person override where identifiers split or match fuzzily (book, trail, product, app, recipe, wine, font, link); personal where nothing is sent (Gmail filter, Chrome search, contact). As built (plan 62, 1.7): what a person writes (markdown, plain text, HTML, prompts, and the config types) is personal, so two people's identical bytes are two rows; migration 0027 moved existing rows.

## Setups are a collection kind

Working assumption for the owner to confirm. The owner's description, "how I set up my home / network / life, with hardware, software choices and the detail," maps onto the primitives without a new one: the ordered list with notes is a collection entity with `member` relations carrying notes; hardware is `product`; software is `app`; the detail is config files. Stored as one entity, a setup hashes the whole arrangement and two people with the same monitor share nothing. As a collection, the monitor is one `product` row both reference, which is what dedup is for. The kind adds mixed-type items rendered by their own type, Saved statuses `own` and `want` on products, and hand order only. It breaks if a setup needs nesting an item list cannot hold.

`product` replaces gear: canonical URL after redirects and parameter stripping, OpenGraph title, image, and price, GTIN or ASIN when the page yields one. Retailer pages split by variant, so Identity scores 1.

## Collection kinds

Hand-ordered list (the unit of sharing). Saved: one implicit list per person with a per-type status. Ranked: order derived from stored pairwise answers within one type and category ([54](54-ranking-as-a-sort.md) proposes folding this kind into list, with Rank as a sort). Setup: a hand-ordered list of mixed-type items. Each is an entity of the list media type with the kind in `subtype`; a second-wave type (film, music, book) needs an alias scheme and a renderer, not a table. Collaborative and followed lists are a grant and an edge, not kinds. Build order: list and Saved first; setup is a flag and ships with `product`; ranked ships with the first wedge.

## Rubric

Five inputs, 0 to 2 each. Identity: public identifier or defining hash (2); splits or needs canonicalization (1); none (0). Preview: a renderer exists, generic or per-type (2); renders as raw text (1); needs one that does not exist (0). Import: documented export (2); partial (1); none (0). Viewed: recipients open it and no source already gives friends that view (2); read but the source serves it (1); kept, not sent (0). Ranked: natural (2); narrow (1); meaningless (0). Ties break on Identity, then Import. An existing renderer counts in Preview, not as a sixth input, because Preview measures the cost of showing the thing.

| # | Type | Id | Prev | Imp | View | Rank | Total |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | place | 2 | 2 | 2 | 2 | 2 | 10 |
| 2 | film | 2 | 2 | 2 | 1 | 2 | 9 |
| 2 | music | 2 | 2 | 2 | 1 | 2 | 9 |
| 4 | color palette | 2 | 2 | 2 | 1 | 1 | 8 |
| 5 | recipe | 1 | 2 | 2 | 2 | 1 | 8 |
| 5 | book | 1 | 2 | 2 | 1 | 2 | 8 |
| 7 | trail | 1 | 2 | 1 | 2 | 2 | 8 |
| 8 | prompt / agent config | 1 | 1 | 2 | 2 | 1 | 7 |
| 9 | product | 1 | 2 | 1 | 2 | 1 | 7 |
| 9 | app | 1 | 2 | 1 | 2 | 1 | 7 |
| 9 | wine | 1 | 1 | 1 | 2 | 2 | 7 |
| 12 | link (was bookmark) | 1 | 2 | 2 | 1 | 0 | 6 |
| 12 | small HTML site | 1 | 2 | 2 | 1 | 0 | 6 |
| 12 | file | 2 | 1 | 2 | 1 | 0 | 6 |
| 14 | event | 1 | 1 | 2 | 1 | 0 | 5 |
| 14 | terminal config | 1 | 1 | 2 | 1 | 0 | 5 |
| 14 | contact | 1 | 2 | 2 | 0 | 0 | 5 |
| 16 | font | 1 | 1 | 1 | 1 | 1 | 5 |
| 17 | keyboard config | 1 | 0 | 2 | 1 | 0 | 4 |
| 17 | Gmail filter | 1 | 1 | 2 | 0 | 0 | 4 |
| 19 | workout | 0 | 1 | 2 | 1 | 0 | 4 |
| 20 | Chrome search | 2 | 1 | 0 | 0 | 0 | 3 |
| 21 | organization | 1 | 1 | 0 | 0 | 0 | 2 |

Rank numbers above 12 are as first published; the three rows added 2026-09-28 sit where their totals fall.

## v1 against the rubric

Link is in v1 not on its score but as the fallback: any URL stores as a link entity aliased to its canonical URL before any resolver runs, so adding never fails, and a resolver that later finds the richer entity connects the two by `same_as` ([08](08-design-notes-review.md), items 1 and 2). Event's value here is as a property of a trip collection, not a collected thing, and that is where it should first appear. Places is first; restaurant is a category on the same id; trail ships inside it. Colors is fourth, lifted by an existing renderer. Recipes is tied fifth, lifted by publisher JSON-LD as a documented export and an existing renderer. Setups is a collection kind; its item types score 7, 5, and 4, and the owner ranked it on social pull. Film and music at 9 are passed over by decision and are the rubric's recommendation for the second wave.

## Steelman for books

Goodreads CSV is the widest export in the table, a cover card is generic, reading lists are already sent, and ranking is natural. The assumption that fails: ISBN identifies an edition, not a book. The paperback and the audiobook do not dedup until a work-level resolver exists. Books put the registry problem on day one and bring no renderer.

## Calibration

Gray: two unverified imports (AllTrails saved lists, LWIN coverage); Viewed is a judgment; recipe identity depends on `mainEntityOfPage`; the color renderer today shows one color in sRGB, so the palette row and color-space handling are extensions; CSS Color 4 as canonical is a working choice. Certain: restaurant needs no resolver of its own.

## Reopens when

A book export carries a work-level id. A source removes its export. Google Places terms change in a way a non-commercial project cannot meet. A setup needs structure an item list cannot hold. A renderer lands for a type scored 0 or 1 on Preview. The second-wave decision is taken.

Places, recipes, colors, and setups ship in v1 by decision; film and music are the argument for what ships next; every other type waits for a row to change.
