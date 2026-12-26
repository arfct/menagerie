# Dream Cast: a film's cast, recast

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): the Summary's "touches nothing else in `worker/`" no longer holds; the Worker code the type needed is listed under "Built" here and in [60](60-recast-pictures-and-hearts.md)._

_Plan 59. 2026-11-09. Settled for building the same day: the name is Dream Cast, and the view is three rows (original portraits, character names, replacement portraits). The first type built only on plan [58](58-public-people-and-credits.md)'s pieces; it absorbs the first draft of plan 58 (Dream Cast), whose platform parts moved there. Siblings: [43](43-vocabulary.md) (Artifact types), [13](13-editors-and-renderers.md) (renderer modes). Built (steps 1 and 2) on branch `dream-cast-type` the same day: the type and the renderer, ahead of plan 58's platform pieces; see Built below for what differs from this plan._

## Summary

A Dream Cast is a person's recasting of a film: each character, the actor who played it, and the actor they would cast now. It is a thing like a recipe or a palette: kept, put in collections, shared, exported, made by an agent. Choosing "New Dream Cast" on a film fills in the original cast, so the work left is choosing the new actors.

It is built as data and one renderer. The pull request that adds it touches `spec/vocab/`, `spec/catalog/`, one line of `TYPES`, `renderers/`, and their tests, and nothing else in `worker/`. If it needs more, plan 58 is missing a piece, and that piece goes into plan 58 for every type.

The requested output, for one film:

```
Recast of Rope (1948), directed by Alfred Hitchcock.

Character — Original actor → My recast
Rupert Cadell — James Stewart → Bradley Whitford
Brandon Shaw — John Dall → Armie Hammer
Phillip Morgan — Farley Granger → Josh O'Connor
Mr. Henry Kentley — Cedric Hardwicke → William H. Macy
Mrs. Anita Atwater — Constance Collier → Meryl Streep
Kenneth Lawrence — Douglas Dick → Timothée Chalamet
Mrs. Wilson — Edith Evanson → Carol Kane
David Kentley — Dick Hogan → Ryan Phillippe
Janet Walker — Joan Chandler → Margaret Qualley
Man Walking in Street (uncredited) — Alfred Hitchcock → (not recast — original kept)
```

That text is the type's plain-text export, and the exit test reproduces it byte for byte.

## Settled

- The name is **Dream Cast** (label "Dream Cast", type `DreamCast`). The Sega trademark was raised and the name kept.
- The view is a horizontal row of the original actors' portraits, the character names in a row below, and the replacements' portraits in a row below that.

## Decisions (Proposed)

1. **Its own Artifact type, not a collection.** `artifact:DreamCast`, a subclass of `schema:CreativeWork`, stored as `application/ld+json;DreamCast`, mode `personal`, `publicRecord: false`: two people's recastings of Rope are two things. A collection of people with notes loses the pairing of character, original and recast, and cannot export the format above. People keep collections of Dream Casts like collections of anything.
2. **The body names the work and the people by id, and keeps the names.**

   ```json
   {
     "@context": "https://types.artifact.com/context.jsonld",
     "@type": "DreamCast",
     "name": "Rope, recast",
     "about": { "@type": "Movie", "sameAs": "imdb:tt0040746", "name": "Rope", "datePublished": "1948",
                "director": { "@type": "Person", "sameAs": "wikidata:Q7374", "name": "Alfred Hitchcock" } },
     "roles": [
       { "@type": "Recast", "characterName": "Rupert Cadell",
         "originalActor": { "@type": "Person", "sameAs": "wikidata:Q102462", "name": "James Stewart" },
         "actor": { "@type": "Person", "sameAs": "wikidata:Q352180", "name": "Bradley Whitford" } },
       { "@type": "Recast", "characterName": "Man Walking in Street", "uncredited": true,
         "originalActor": { "@type": "Person", "sameAs": "wikidata:Q7374", "name": "Alfred Hitchcock" } }
     ]
   }
   ```

   Character names are text in each role (`characterName`); a character is not a record. A role with no `actor` keeps the original. `roles` is ordered (`artifact:ordered`). The `sameAs` ids resolve on read to the shared Movie and Person records (plan 58, decision 7) for the poster and portraits; the names make the export read on its own. A typed name with no match stays a name with no `sameAs`. New terms: `DreamCast`, `Recast`, `roles`, `originalActor`, `uncredited`; `characterName` and `actor` are schema.org's (`PerformanceRole`). Nothing about the body is film-only: `about` may be any work that has a cast.
3. **The catalog entry does the wiring.** Label "Dream Cast", plural "Dream Casts", icon `person`, ratio 1 / 1, card `about` and `roles`, no marks, a shape and the Rope example, and `"from": { "classes": ["Movie", "TVSeries"], "with": ["credits"] }` (plan 58, decision 5). That one field puts "New Dream Cast" on every film and series.
   The card is square, not 2 / 3: the preview draws three rows (portrait and name, character, portrait and name) over four columns, and each portrait is a 4 / 5 tile a quarter of the card wide, so the rows need about 0.85 of the card's width in height. A 2 / 3 card would leave the tiles a third of their height or the columns too narrow for a name; 1 / 1 fits the three rows with the names on one line each.
4. **The renderer is the whole interface.** `renderers/src/dream-cast.js`, four modes:
   - `edit`: from `params.from.credits` (actors only, in order) a table of character, original actor, and a field per row whose suggestions come from `lookup` for `Person` (plan 58, decision 6); an empty field keeps the original. Rows can be added, removed and reordered. It posts `draft` on each change.
   - `one`: three aligned rows, one column per role in billing order, scrolling sideways together when they overflow: the original actors' portraits on top, the character names in the middle, the replacements' portraits below. Each portrait carries the actor's name under it. A kept role shows the original's portrait again in the bottom row, dimmed, labelled "kept". A person with no portrait gets their initials on a tile of the same size. The work's title, year and director head the rows.
   - `preview` (the card): the same three rows for the first four roles, smaller, no heading; the card's title carries the name.
   - Text export: exactly the format in the summary.
5. **Agents use the general tools.** `credits` on the film, then `create_entity` with a Dream Cast body that the shape validates. No Dream Cast tool.
6. **No relations of its own.** _(Amended, proposed: plan [60](60-recast-pictures-and-hearts.md) makes the actors shared Person records; plan [61](61-hearts.md) lets each role be hearted, keyed by character and actor, with no record of its own.)_ Finding every Dream Cast that names a person waits for plan 58's general index of `sameAs` references (decision 7).

## Steps

Depends on plan 58 steps 1, 3 and 4.

1. **Type.** Vocabulary terms, catalog entry, `TYPES` line, `npm run build -w spec`. Exit test: `checkBody("DreamCast", ropeExample)` returns no problems; `create_entity` through MCP stores it.
2. **Renderer.** The four modes. Exit tests: the Rope fixture's text export equals the summary's block byte for byte; screenshots of `preview`, `one` and `edit` in light and dark; the focus audit at desktop and 390 × 844 shows nothing moves.
3. **End to end.** A headless run from a saved Rope through "New Dream Cast" to a saved Dream Cast, read back through the API. The diff of steps 1 to 3 touches only the paths the summary names.

## Built

- **An agent can write one from the MCP alone.** Tested by an agent that had only the MCP server. Its first run had to guess the poster field and how to keep a role. Fixes: the catalog's `shape.notes` (new) gives each property its meaning in the type, which `get_type_schema` shows in place of the vocabulary's general comment, so `about` (the id, the poster `url`), `actor` (leave it out to keep a role), and `characterName` (empty for a cameo with no name, now optional) say how to write them. The example is The Maltese Falcon, not Rope. The server's instructions give the order: find the film, store it, read `credits`, write the body. `/lookup` is the MCP tool `lookup`. `imdb:tt…` finds a film not yet stored, through Wikidata. A Wikidata name kept only in `mul` (Meryl Streep, Q873) is read as the English name, so such people are no longer named by their id or dropped from credits.

- **Named Recast, drawn without a card.** The type's label is Recast (plural Recasts) in the catalog, the vocabulary, and the registry; its class stays `DreamCast` and its key `dream-cast`, so stored things and links are unchanged. The text export opens "Recast of Rope (1948), …". The registry flag `bare` (new) marks a drawing that is its own surface: in `one` mode, in a stack or on its own page, it has no card behind it, whatever the collection's frame setting.

- **Set the poster with a link.** The editor has a "Poster" field under the film: paste the film's page (IMDb, Wikipedia, TMDB, a studio page) or an image link. It is stored as the work's `url`; a new link drops the old `image`. On save, fill (`worker/src/entities/fill.ts`, `posterFromLink`) reads the page through the snapshot path (`fetchSnapshot`: guarded fetch, the relay for walled pages, a 30-day cache) and takes its first https preview image (og:image, twitter:image, JSON-LD image), or the link itself when it answers as an image. A link someone gave outranks the stored film's picture and Wikidata's P3383, and works for a film typed by name with no id.

- **Find the film by name, import its cast.** A Dream Cast begun with no film (New, then Dream Cast) has a "Film or series" field that searches the host's lookup for both classes the type is made from (`Movie`, then `TVSeries`). Choosing a result posts `{ from: { class, sameAs } }` (new in the renderer contract, `FromRequest`); the host resolves the id (`POST /entities/resolve`, which finds a stored film by its Wikidata or IMDb id), stores it when new, and answers `params.from` with the reads the catalog's `from.with` names, here the credits. The editor redraws as if made from that film: the work with its poster, every role with its original actor. Text with no pick stays a name, as before. Lookup answers now carry the `class` they were asked for.

- **Poster under the heading, at the left.** `about.image` is the work's poster: copied from the film the Dream Cast is made from (its body's image, else its picture), and drawn as a 2:3 portrait, cropped to fill, left of the three rows; the title and the director span both, above them. Wikidata bodies for works take the poster property (P3383) before the image (P18).
- **Who recast it, under the poster.** "Recast by {maker}" sits under the poster, centred in its width, in 14px italic. Without a poster it stays after the director on the heading's line.
- **Sent as a link.** The item's action row has Share, for every item in a collection (not Saved, which only its owner can open): the system share sheet where the browser has one (Messages among its targets on iPhone, iPad and Mac), else the address copied. A collection open by link sends the item's address with the link's key (`/@{handle}/{slug}/e/{title-slug}-{entity}?key=…`, plans/68). The item's page carries the preview Messages draws: the thing's title, "Recast by {maker}. Rope (1948), directed by Alfred Hitchcock", and the poster (`itemShareHead` in `worker/app/lib/meta.ts`). A collection that is private or for Friends gives no preview, because the preview is fetched signed out.
- **No row labels.** The three rows carry no Original, Character, Recast labels; the order says it.
- **No empty description.** A collection with no description draws none; its owner gets "Add a description" beside the name while editing it, the way a section's title offers one (plans/30), and in Details.
- **No stack caption.** The renderer entry has `titled: true` (new in the registry: the drawing shows the thing's own name), and the stack view draws no caption under a titled drawing.
- **Narrow: one role per line.** Under 600px of width (a container query, so a narrow column counts too), the heading, then the poster under it at the full width, then each role as the original and the recast side by side, filling the width, with the character's name below. The drawing reports its height, so the stack grows to fit and the page scrolls.

- **Shown in full by default.** The catalog entry's display is `view: stack` and `frame: false`: a collection of Dream Casts draws each one whole, at full width, on the page's own background, and the card has no tinted frame. The stack view now honours the Frames setting (plans/30), so any collection can turn the box off, and Frames shows in View settings for Stack.

Steps 1 to 3. Step 3 was run on a local dev server with plan 58 merged in: a saved Rope (alias `imdb:tt0040746`) offers "New Dream Cast" in its context menu; choosing it opens the editor filled from live `credits` (9 characters from Wikipedia, the uncredited cameo from Wikidata, with portraits); a Dream Cast stored through the API draws as the card and as the three rows in the item view. Saving from the editor's own Save button was not driven; the store was exercised through the API. Steps 1 and 2 were first built before plan 58's pieces landed. What the branch holds:

- **Type.** `artifact:DreamCast` (a `schema:CreativeWork`), `artifact:Recast` (a `schema:StructuredValue`), `roles` (ordered), `originalActor`, `uncredited` in `spec/vocab/types.json`. `characterName` was not in the vendored slice of schema.org, so `npm run vocab:schemaorg -w spec` was run once Recast's shape named it; the slice gained that one property and nothing else. The catalog entry is `DreamCast` with key `dream-cast`, all three marks null, a 1 / 1 card, the shape `name, about, roles[]: {characterName, originalActor, actor, uncredited}`, the full Rope example (ten roles; every person's Wikidata id checked with `wbsearchentities` and its description), and `from`. A `Recast` entry (abstract) carries the role's shape. `TYPES` gained the one line. The catalog's validator and the type checker accept `from` as it is, so no validation was added for it.
- **Renderer.** `renderers/src/dream-cast.js`, registered for `application/ld+json;DreamCast` with `one`, `preview` and `edit` (label "Dream Cast", make "Recast", so the Add composer offers it too; with nothing to start from it asks for the work's name and starts with no roles). `renderers/build.mjs` bundled only one-word module names; it now takes hyphenated names too, with `pin-icons.js` kept out as before.
- **Text export.** No per-type export hook exists: `GET /entities/{id}/export` answers `link`, `json` and `native`, and nothing in `renderers/` is asked for text. The module exports a pure `toText(body)`, tested byte for byte against the summary's block; wiring it to an export format is a plan 58 gap (below).
- **Tests.** `renderers/tests/dream-cast.test.mjs` (the export, the draft from a credits fixture shaped as decision 4 of plan 58 answers, kept roles, the registry) and a Dream Cast case in `spec/vocab/vocab.test.mjs`.

Deviations from the decisions above:

1. Ratio 1 / 1, not 2 / 3 (decision 3, with the reason there).
2. Mode `one` labels its three rows (Original, Character, Recast) in a narrow first column, so the top and bottom rows read without a legend.
3. In `edit`, the recast field shows the picked person's portrait (or initials) in a small tile beside it, and an empty dashed tile while the text is a name only or empty. Rows reorder with up and down buttons, not drag.

Plan 58 gaps found (each is for every type, not for Dream Cast):

1. **A type's own text export.** The export route needs a way to ask a type for text: a `text` export format that calls a renderer module's `toText(body)` where the module has one, or the same function exported for the Worker beside the renderer (as `palette/body.ts` is). Dream Cast's `toText` is ready for either.
   As built (2026-11-15): a registry entry with `text: true` names a script that exports `toText(body)`; `renderers/src/text-export.js` holds those, and `GET /entities/{id}/export?format=text` (`export_entity` with `text`) serves the result as UTF-8 plain text, or 400 for a type without one. The item menu shows "Export as text" where the type has one.
2. **Overlays in `edit`.** The harness sizes the product's box to the drawing's height; the suggestion list is positioned over the rows below the field, so for the last rows it reaches past the drawing. Whether the product's box clips it is not checked; the host should let an edit drawing overflow its box, or the harness should count overlays in the height it posts.
3. **Types for `from` and `lookup`.** Closed by plan 58's branch: `from` on the catalog `Entry`, and `params.from`, `params.lookup` and `port.lookup` in `renderers/src/index.d.ts`.

## Open

1. **Character images.** Wikidata has an image for a few characters, mostly in franchises (Star Wars 7 of 15 character items, The Avengers 5 of 23, five of ten measured films none). Proposed: not in this plan; a role can gain an optional character `sameAs` later without a body change.
2. **Seeing friends' Dream Casts of the same film.** Possible through `about.sameAs`. Proposed: with plan 57's thing page.

## Not in this plan

- Suggesting recasts from a model.
- A share image beyond the card.
