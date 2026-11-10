# Public people, credits, and types made from things

_Built 2026-11-09 on branch public-people: steps 1 to 4, with the changes under "As built"._

_Plan 58. 2026-11-09. Settled for building the same day: profiles and public figures share `Person`, told apart by scope; Person rows stored before this plan stay personal and unmatched. Split the same day from the first draft of the Dream Cast plan, so that the platform gains general pieces and Dream Cast ([59](59-dreamcast.md)) is a type built only from them. Siblings: [43](43-vocabulary.md) (the vocabulary and the Person/Contact split), [18](18-type-catalog.md) (the catalog), [13](13-editors-and-renderers.md) and [28](28-renderer-harness.md) (renderers and their modes), [25](25-marks.md) (profiles), [50](50-anchors.md) (anchors)._

## Summary

Four general pieces, each useful beyond any one type:

1. **Public people.** A `Person` is a public figure: one shared record each, found by a Wikidata or IMDb id. People someone knows stay `Contact`; users stay profiles.
2. **Wikidata as an identity.** `wikidata:Q…` is an identity scheme any catalog type may list, and a Wikidata resolver turns an item into a thing of the matching type.
3. **Credits.** One read, `credits`, answers who did what on any creative work (cast with characters, director, author, performers), from Wikidata and Wikipedia, with no key.
4. **Types made from things.** A catalog entry can say it is made from things of another class. The thing's menu then offers it, and the new type's own renderer, in `edit` mode, receives the source thing and its credits to fill a draft.

The rule this plan sets: **a new type built on these pieces needs no Worker or app code.** It is vocabulary terms, a catalog entry, one `TYPES` line, and a renderer module. Plan 59 is the first such type and the test of the rule.

## What already exists

- **Profiles are Person records.** `ensureProfile` (`worker/src/marks/store.ts`) writes each user's profile as `application/ld+json;Person` with the user's own id, `scope` set to that id, viewable by friends (plan 25).
- **Contacts are `Contact`,** personal, never merged with a Person (plan 43, Rename map). Plan 43 says `Person` stays global, but `TYPES` (`worker/src/entities/types.ts`) has no `Person` row, so any other Person body falls to the personal fallback.
- **The catalog's `Person`** reads "People: actors, authors, friends, anyone" and has no identity scheme (`spec/catalog/types.json`).
- **Renderers already make new things:** `edit` with no `body` means a new thing, and the module posts `{ draft }` back (`renderers/src/README.md`). The Add flow mounts any type's `edit` this way (`worker/app/components/AddFlow.tsx`).
- **No resolver reads Wikidata or Wikipedia,** and nothing fetches credits. Films come from Apple's search with no director and no cast (`worker/src/resolvers/apple.ts`).

## Measured

All on 2026-11-09, with throwaway scripts in scratch.

- **Wikidata calls entries items** (`Q…`), facts statements on properties (`P…`), with qualifiers. Types are items linked by "instance of" (`P31`) and "subclass of" (`P279`): human `Q5`, film `Q11424`, television series `Q5398426`, book `Q571`, album `Q482994`, song `Q7366`, video game `Q7889`, painting `Q3305213`. Credit properties: cast member `P161` with character role `P453`, director `P57`; ids: IMDb `P345`; picture: image `P18`.
- **Cast from Wikidata:** across 10 films (Rope, The Matrix, Casablanca, The Godfather, Knives Out, Rear Window, Parasite, Paddington, Star Wars, The Avengers), 251 cast members, 220 with a photo (`P18`); Rope 10 of 10. Character names are rare: Rope 0, Parasite 0, Casablanca 2 of 51.
- **Cast from Wikipedia:** 10 films (Rope, The Matrix, Knives Out, Casablanca, Parasite, The Godfather, Primer, Paddington, Rear Window, Everything Everywhere All at Once) all had a Cast section of `* [[Actor]] as Character` lines, 2 to 35 rows each, in credit order. Rope's 9 rows match its credits; its uncredited cameo is only in Wikidata. Cleaning needed: descriptions after a comma, bracketed glosses and templates, prose after the name (Casablanca); names with initials ("Mr. Henry Kentley") rule out cutting at a full stop. The IMDb id finds the article in two keyless Wikidata calls.
- **Character images:** Wikidata character items with an image: Star Wars 7, The Avengers 5, The Godfather 1, the other seven films 0 or 1. Those images are free Commons photos (a costume, a waxwork), rarely a film still. Wikipedia's character infobox images are non-free (`NeoTheMatrix.jpg`: "Fair use") and not reusable. IMDb answered a character page with a 202 bot check and has no public API.
- **OMDb** needs a key (1,000 requests a day free); its `Actors` field has names without characters. **TMDB** needs a key; not measured.

## Decisions (Proposed)

1. **A Person is a public figure.** `Person` gets a `TYPES` row, mode `global`, `publicRecord: true`, identity schemes `wikidata` and `imdb` (`nm…`). A Person is written only with one of those ids, found or created by a resolver; a Person body with neither is refused with a message pointing at `Contact`. The catalog's `about` becomes "Public figures: actors, authors, artists, with a portrait and what they are known for."
2. **Profiles stay Person records, told apart by scope.** A profile's `scope` is its user's id and it has no Wikidata id; a public figure's `scope` is `''`. The global rule (one row per id) applies to `scope = ''` only, so no profile is ever matched to a public figure, and `ensureProfile` is unchanged. A user who is also a public figure is two records; linking them is not in this plan.
3. **`wikidata:` is an identity scheme any type may list.** The catalog gives each type a `wikidata` class list (`Person`: `Q5`; `Movie`: `Q11424`; `TVSeries`: `Q5398426`; `Book`: `Q571`, `Q7725634`; `MusicAlbum`: `Q482994`; `MusicRecording`: `Q7366`; `VideoGame`: `Q7889`). The Wikidata resolver reads an item, picks the catalog type whose class its `P31` reaches through `P279`, and writes the body with the fields that type's card names. A pasted Wikidata or Wikipedia URL becomes a thing this way. Existing resolvers (Apple, Open Library, places) stay; Wikidata adds an alias to the rows they make where the ids match.
4. **`credits` is one read for any creative work.** `GET /entities/{id}/credits` (`x-mcp-tool: credits`, `x-scope: read`) answers `[{ role, characterName?, person: { name, sameAs }, uncredited?, order, source }]` with `role` one of `actor`, `director`, `author`, `performer`, `composer`. It reads Wikidata's credit properties for the work, adds character names from the English Wikipedia article's Cast section where the work is a film or series, and keeps Wikidata's people the article lacks. It finds or creates each person's Person. Cached in KV per work for 30 days. Character names are facts from the article, which is linked as the source.
5. **A type can be made from things of another class.** The catalog entry gains `"from": { "classes": ["Movie", "TVSeries"], "with": ["credits"] }`. A thing's menu (right click, long press) and page list "New <label>" for every type whose `from.classes` the thing's type reaches (`isA`). Choosing one mounts the new type's renderer in `edit` with no `body` and `params.from = { entity, credits }`; the renderer posts a `draft` as any new thing does. `with` names reads the platform runs first; `credits` is the only one in this plan.
6. **Renderers can ask for shared records.** In `edit`, a module posts `{ lookup: { class: "Person", q } }` and the harness answers through `update({ lookup: { q, results: [{ name, sameAs, image, description }] } })`, from the Wikidata resolver (`wbsearchentities`, filtered to the class's Wikidata classes). A chosen result is written into the draft as `{ "@type": "Person", "sameAs": "wikidata:Q…", "name": … }`; the record is created on save.
7. **References in bodies are resolved on read, and indexed later.** Any JSON-LD body may name a shared record with `sameAs`; the page view resolves those to the records for pictures and links, the way an IMDb id finds a film today. An index of every `sameAs` in every body (for "everything that names this person") is a separate later step for all types at once, never per type.

## Steps

1. **Person.** Decisions 1 and 2, the Wikidata resolver for people (name, portrait from `P18`, birth date, IMDb id). Exit test: `wikidata:Q102462` saved from two accounts is one row; a Person body with no id is refused; a vCard still stores as a `Contact`; a profile is untouched.
2. **Wikidata for every type.** Decision 3. Exit test: pasting `https://www.wikidata.org/wiki/Q109564` makes a Movie with the alias `imdb:tt0040746`, the same row Apple's search makes.
3. **Credits.** Decision 4. Exit test: `credits` for Rope returns its 10 cast members in credit order, 9 with Wikipedia's character names and the cameo from Wikidata; the parser's tests replay the 10 measured films' wikitext as fixtures.
4. **Made from, and lookup.** Decisions 5 and 6 in the catalog, the menu, the harness and `defineRenderer`. Exit test: a fixture type declared only in the catalog and a renderer, with `from` on `Movie`, appears in a film's menu and receives the film's credits.

## As built

What changed from the decisions above while building, and why:

1. **Decision 1: an id in the body counts.** A Person is accepted with a `wikidata:` or `imdb:nm…` id as an alias or as the body's `sameAs`; the body's id becomes an alias. A body written from a lookup result (decision 6) carries `sameAs` and nothing else, so it must save. Existing tests that stored Person rows without ids now store Contacts.
2. **Decision 3: how an item finds its type.** One SPARQL query (`P31/P279*`) against the catalog's classes, the most specific type first. The Wikidata resolver runs before every other resolver, since a Wikidata or Wikipedia link names its item exactly, and it also takes `imdb:nm…` ids (a person, found by `P345`). An item of no catalog type gives nothing, so the link resolver keeps it as a link. Step 2's exit test said the Wikidata row is "the same row Apple's search makes": Apple's rows carry `apple:` ids, not `imdb:`, so the two meet only when the row has an `imdb:` id (an IMDb anchor, or a save through this resolver). Books get no `isbn:` alias from Wikidata (P212 is hyphenated and per edition).
3. **Decision 4: the cache is in R2, not KV.** The Worker has no KV binding; credits are cached in `BYTES` under `cache/credits/…` for 30 days, the way resolvers cache a day, rather than adding a binding for one read. A work is found by its `wikidata:` alias, else by its `imdb:tt…` id through Wikidata's search, which then adds the `wikidata:` alias to the row. A work with neither (an Apple-only film) answers an empty list. `person` also carries `image`, the Person's Commons portrait, so a card needs no second read. A character Wikidata names (`P453`) fills in where the article names none. Rope's cameo row has no `characterName` (absent, not an empty string). The parser cuts a role at a comma, an en or em dash, a semicolon, or a colon set off by spaces, and at a full stop that ends a sentence (the word before it is not an initial or a title from a fixed list), which drops Casablanca's prose and keeps "Mr. Henry Kentley" and "L. B. "Jeff" Jefferies". Lines with no " as " (Rear Window's cameo note) are not rows; a heading or lead-in that says "uncredited" marks the rows under it.
4. **Decision 5: the offer needs an editor.** "New <label>" (the catalog label as written) is offered only when the registry gives the type a renderer with `edit`, since that is what it opens. It opens `/add?make=application/ld+json;<Type>&from=<thing id>`. The thing in `params.from.entity` carries its body when it has text, its aliases, and its picture.
5. **Decision 6: the product answers from `GET /lookup`** (`lookupRecords`, no MCP tool: agents have `resolve_entity`). Under `defineRenderer`, `port.lookup(class, q)` posts the same message and resolves with the results; the harness hands an answer to the handle's `lookup` (or `update`) and never redraws for it.
6. **Decision 7 is not built.** Nothing resolves a body's `sameAs` to the shared records on read yet; renderers draw the `image` a body carries. Lookup and credits write the portrait into the body, so Dream Casts made in the editor have pictures; one written by hand with ids and no images shows initials.

## Open

1. **TMDB** for portraits and fuller casts. Proposed: not needed; Wikidata has portraits for 220 of the 251 measured cast members.

## Reopens when

- A second type needs a read beyond `credits` in `from.with`: the list of reads becomes a registry rather than a fixed name.
- Wikipedia's Cast sections stop parsing for enough works that people notice: TMDB with a key becomes the character source.
