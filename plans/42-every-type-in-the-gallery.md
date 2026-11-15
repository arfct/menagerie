# Every type in the Gallery: one module each, and pages first

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): built. Contacts moved from `text/vcard` to JSON-LD ([43](43-vocabulary.md))._

_Plan 42. 2026-10-11. Proposed. Siblings: [04](04-entity-types.md) (the inventory and the rubric), [13](13-editors-and-renderers.md) (the registry and the four modes), [18](18-type-catalog.md) (the catalog), [20](20-tags-and-type-display.md) (type display), [27](27-recipes.md) and [12](12-marbles.md) (the two worked examples), [28](28-renderer-harness.md) (`defineRenderer`), [29](29-image-previews.md) (pictures at their source), [30](30-sections.md) (a section has its own view), [35](35-single-type-lists.md) (one type, said once), [38](38-canonical-pages.md) (`page` on an entity). Issues: [#121](https://github.com/arfct/menagerie/issues/121) (a link keeps its text), [#104](https://github.com/arfct/menagerie/issues/104) (good metadata on shared things), [#126](https://github.com/arfct/menagerie/issues/126) (paste on the cold Gallery)._

## Summary

The Gallery advertises twenty-one types. Five are supported (place, palette, recipe, product, marble); the rest are dimmed and say "Menagerie will learn to save these." This plan is the learning, in rank order, and every type lands the same way marbles and recipes did: one catalog entry, one registry line, one module in `renderers/src` built on `defineRenderer`, a resolver where the thing lives outside its bytes, and no product code that knows the type. The first and largest piece is the web page, which the product today reduces to a URL with a title: it becomes a thing with the page's own title, description, site, picture, and icon, drawn as a rich link everywhere, and, where the site allows it, shown in place in a frame. The rest follow by how much they give for what they cost: the four catalog types that one free lookup can find (books, films, music, apps), markdown for notes and prompts, palettes that can be made, routes on the map, sites that can be written, then contacts, fonts, configs, and the three small file formats. Wine waits.

## The shape of a type

What marbles (plan 12, then 13) and recipes (plan 27) settled is a checklist, and this plan applies it twenty times. A type is:

| Piece | Where | What it says |
|---|---|---|
| Catalog entry | `spec/catalog/types.json` | key, label, plural, icon, about, card fields, identity schemes, marks, display defaults, parent |
| Storage mode | `worker/src/entities/types.ts` | global, global with override, or personal; whether it is a public record |
| Registry line | `renderers/renderers.json` and `src/index.js` | the module, its modes (`one`, `many`, `preview`, `edit`), trust, the `many` view's word and icon, `make` |
| Module | `renderers/src/<type>.js` | `defineRenderer({ one, preview, many, edit })`; parsing as pure functions, tested in `renderers/tests` with `node --test` |
| Resolver | `worker/src/resolvers/<type>.ts` | only when the thing lives outside its bytes: a URL, a name, an identifier; tested with a fake `fetch` |
| Gallery model | `worker/app/lib/gallery/models/<key>.glb` | already there for all twenty-one |

Two rules carry over whole. **Bytes are the thing**: the body is a format a person could get back out and use elsewhere (JSON-LD, GPX, vCard, a font file, markdown), never a Menagerie-only record except where the thing exists only here (marbles, palettes, prompts). **The product never parses a body**: what a list row needs comes from the catalog's `describe()`, what a tile needs from the module's `preview`, what a page needs from the module's `one`. Where a type needs a word in the product (the view's name, the maker's verb), it goes in the registry line, not in a component.

Three things the checklist lacked, which the types below need:

- **Binary bodies.** `Renderer` fetches a thing's bytes as text. A font or a FIT file is not text. `params.bytes` (an `ArrayBuffer`) joins `params.body`, chosen by media type: `text/*`, `*json`, `*xml`, and `text/uri-list` arrive as `body`, everything else as `bytes`. One line in `Renderer.tsx`; the contract README gains a sentence.
- **The page on the params.** Plan 38 put `page` (URL, domain, site name, rating, count) on the entity. It reaches the module as `params.page`, the way `preview` does, so a module can draw a rating line or offer the page itself without reading bytes the product already read.
- **The Gallery reads the registry.** `GALLERY_TYPES.supported` is five hand-set booleans. It becomes derived: a type is supported when the registry has an entry for it beyond the `*/*` fallback (`lookup` gains `matched`, the key it hit), its card says "Make your first" when that entry has `edit`, "Save your first" otherwise. Lighting a type is then the registry line, as plan 13 meant.

## The order

### 1. Pages: the web page as a thing

**What is there.** A pasted URL that no resolver claims becomes `text/uri-list`: the body is the canonical URL, the title is `og:title` or the bare host and path, and the page's `og:image` becomes the preview. That is all that survives. The snapshot the Worker took (`pages/snapshot.ts`: description, site name, favicon, language, every `og:`, `twitter:`, `article:` field, the JSON-LD blocks, up to 24 images) sits in R2 for thirty days and is read by no one after the save; the description and the site's name reach the candidate's subtitle in the Add flow and nowhere after. The card renderer draws a `text/uri-list` body with the URL as its name. A collection of links is a grid of square tiles with the page's picture cropped square and the host under it. Of the twenty-one types this is the one every person will save most, and it is the thinnest.

**The thing is the page, not its address.** A saved link stores as `application/ld+json;WebPage`:

```json
{ "@context": "https://schema.org", "@type": "WebPage",
  "url": "https://www.theverge.com/…", "name": "…", "description": "…",
  "image": "https://…/og.jpg", "inLanguage": "en",
  "publisher": { "@type": "Organization", "name": "The Verge", "logo": "https://www.theverge.com/favicon.ico" },
  "datePublished": "2026-10-09", "author": { "@type": "Person", "name": "…" } }
```

Every field is read from the snapshot the link resolver already has: `name` from the title, `description`, `publisher.name` from `og:site_name` (else the host), `publisher.logo` from the favicon, `image` from the first ranked image, `datePublished` from `article:published_time`, `author` from `article:author` or `author`, `inLanguage` from `<html lang>`. Nothing new is fetched. The canonical URL and the URL as given stay the aliases, so identity is as it was (plan 04: a link is its canonical URL) and a page saved by two people is one row. The storage mode stays `global_override`.

The catalog gains `WebPage` under `CreativeWork`, key `link`, label "Link", plural "Links", icon `link`, card `["publisher"]` so `describe()` gives "The Verge" as the subtitle, marks Read later / Read, and `display: { view: "grid", ratio: "1.91 / 1" }`. `text/uri-list` keeps its entry with the same key, as notes and texts share `text`: an agent that posts a bare URL list still stores, still lists as a link, and still draws with the page module, which reads both bodies. No migration: rows stored as `text/uri-list` keep their type, and the module draws what they have.

One guard. Plan 18 kept `WebPage` out of the catalog on purpose, so a page's own `WebPage` JSON-LD block never becomes the thing on it when the page is really a recipe. That holds: the entry carries `"extract": false`, and the three extractors and the `ld` resolver skip types so marked. Only the link resolver makes a `WebPage`, and it runs last.

**The module, `page.js`.** Page-trusted; modes `one`, `preview`, `many` is not needed (below).

- `one`, inline: the page's picture across the top at its own ratio, under it the site line (favicon at 16 px, the site's name, the domain), the title, the description in full, the author and date where there are any, and "Open" as a link. The product's item dialog already has the title and the actions, so in `inline` display the module skips its own heading, as plan 28 asks. With `params.page.rating` (a canonical page that rates, plan 38) the rating line draws under the site line.
- `preview`: the picture with its ThumbHash under it, as the card renderer does; without a picture, the favicon at 48 px on the site's tint with the title under it. The square grid tile of a mixed collection crops the picture to a square, as every type's does; the wide tile of a Links collection shows it whole.
- `full` display (an ephemeral link, the standalone frame): the same, with the title as the heading.

**The page in place.** The second thing a person wants from a saved page is to read it. #121 asks for the page's text in the body; that is a different thing (a copy, with the copyright and the staleness that come with one) and stays open. What ships here is the page itself: a button on the `one` view, "Show the page", that puts an `<iframe>` of the URL in the module's box, sandboxed (`allow-scripts allow-same-origin allow-forms allow-popups`, no top navigation), `referrerpolicy="no-referrer"`, and asks the product for the height it needs (`resize` to 70 % of the viewport). Never on load, never in a grid, never in a preview: a frame runs the site with the reader's own cookies, so it is the reader's click that starts it.

Most big sites refuse to be framed (`X-Frame-Options`, or `frame-ancestors` in their CSP), and the browser gives the page no way to tell a refusal from a slow load. So the Worker tells it: when `ownSnapshot` reads a page it records whether the response allows framing (no `X-Frame-Options`; no `frame-ancestors` in `Content-Security-Policy`, or one that names `*`) as `embeddable` on the snapshot, and the link resolver carries it to a new column, `page_frame` (0, 1, or null for not known), beside plan 38's `page_*` columns. `pageOf` adds `embeddable` to the entity's `page`; the module shows the button only when `params.page.embeddable` is true. A page read through the fetcher (plan 39) or from a phone's `hint.page` has no headers and stays null, which means no button, which is right: a guess here costs the reader an empty box.

The product's CSP names `frame-src` as the render origin alone (`workers/app.ts`). It gains `https:`. The frame is cross-origin, so the site cannot reach the product's document; the sandbox keeps it from navigating the product's tab; the referrer policy keeps the collection out of the site's logs.

**The share of pages that allow it is not known.** Before the button is the default affordance, count it: the snapshot cache in R2 holds every page saved in the last month, and a one-off read of their headers says what fraction would show the button. If it is under a fifth, the button still ships (it costs nothing when hidden) but the plan does not promise it in copy.

**What the lists get.** Rows and cards read `describe()`: title, "The Verge" as the subtitle, the page line from plan 38 where there is a rating, the tags, the note. A list row's thumbnail is the page's picture when it has one and the type's icon when it has none (the favicon is too small to be a picture, and a 32-pixel icon hashed and sized to 640 would be a smear). The grid tile is the module's `preview`, so a page with no picture still gets a tile that says what it is.

Cost: the WebPage builder in `link.ts` and its test (a snapshot in, the body out; a page with no title; a page with no image); the catalog entry with `extract: false` and the extractor guard; `page.js` with a parser test; `page_frame` in migration 0014 and `embeddable` in the snapshot and in `pageOf`; `params.page` in `Renderer.tsx` and the README; the CSP line; the ratio `"1.91 / 1"` in the View settings; the spec's `Entity.page.embeddable`. Four days.

### 2. The four the catalog already describes: books, films, music, apps

**What is there.** The catalog has `Book`, `Movie`, `MusicRecording`, `MusicAlbum`, and `SoftwareApplication` with card fields and identity schemes (`isbn`, `olwork`, `imdb`, `isrc`, `upc`, `bundle`), the store lists them as global records, the card renderer draws them with the catalog's subtitle, and `sniffSubtype` already reads `isbn:` and `imdb:` hints. What is missing is the way in: no resolver finds a book by its name or a film by its link, so typing a title into a Books collection stores a link with a title. Agents fill these types today; people cannot.

**One lookup for four types.** Apple's Search API (`itunes.apple.com/search` and `/lookup`) answers books, films, albums, tracks, and apps by name or by id, needs no key, returns artwork at any size (`artworkUrl100` rewritten to 600), and gives an Apple id per result. One resolver, `apple.ts`, accepts a hint of any of the five subtypes with `text` (a name) or a URL on `apps.apple.com`, `music.apple.com`, `books.apple.com`, or `tv.apple.com`, and returns candidates as the catalog's JSON-LD with the fields `describe()` reads: `author`, `datePublished`, `isbn` where Apple gives one, `director` and `actor` are not in its film records (noted below), `byArtist` and `inAlbum`, `applicationCategory` and `operatingSystem`. Each candidate carries `apple:<id>` as an alias, a new identity scheme on `CreativeWork` so every descendant may carry it, and the catalog's own scheme where the record has it. Apple asks for about twenty calls a minute from one address, which a Worker shares with its neighbors: every query is cached in `BYTES` for a day, as the page snapshot is.

**Books also from Open Library.** Apple's book catalog is Apple's store; Open Library has everything with an ISBN, a cover per edition, and the work id that plan 04 wanted for "the paperback and the audiobook are one book". `openlibrary.ts` accepts an ISBN, an `openlibrary.org` URL, or a name, and returns `Book` candidates with `isbn:` and `olwork:` aliases and the cover from `covers.openlibrary.org`. The two run in order (Open Library first for books: it carries the identifiers that dedupe) and the first with candidates wins, as every resolver does.

**Films.** Apple's records carry the title, the year, a poster, and a store link, not the director. A `Movie` from Apple is a correct, thin record, which the card draws as "2001". For directors and `imdb:` ids the plan names TMDb (a key, free for non-commercial use, with attribution) as the next step, as an owner task, and does not block on it.

**Display.** Books and films are tall: `display.ratio` `"2 / 3"` on their entries, joining `"1.91 / 1"` as a new choice in the View settings ("Tall"). Albums stay square; apps square with `frame: false`, since an app's icon is already a rounded square. The card renderer's `preview` already draws the picture or the name; nothing per type.

**No `many` view.** A shelf of covers is the grid at the type's ratio. Plan 13 reserved `many` for views that need every item at once (pins, a tray); covers do not.

Cost: two resolvers with fake-fetch tests (a name, an id, a store URL, a cached repeat that fetches nothing); the `apple` scheme on `CreativeWork`; two ratios and two display lines; the Add field's placeholder for each ("Type a book's name, or paste its link"). Three days.

### 3. Markdown, for notes and prompts

**What is there.** `text.js` draws `text/markdown` as monospace text "until a markdown renderer lands". The product has a markdown-to-elements module (`app/lib/markdown.tsx`) that renderers cannot import, since `renderers/` depends on nothing in `worker/`.

**`markdown.js`.** A page-trusted module: a block parser (headings, paragraphs, lists, quotes, fenced code, rules, tables) and an inline one (emphasis, code, links, images at a web address) that produce `el` nodes, never HTML, with the same subset the product's own module reads so a note looks the same in a renderer and in a section header. `one` draws the document; `preview` the first heading or line as type on the tint, as `display.preview: "text"` already asks for notes; `edit` is a textarea with the drawing beside it, which makes notes the second type a person can make in the product (plan 13's maker, with `make: "Write"`). Registered for `text/markdown` in place of `text.js`, which keeps `text/plain`.

**Prompts.** The Gallery's "Prompts and agent configurations, ready to copy." A prompt is markdown with something around it: what it is for, which model, a name to call it by. It stores as `text/vnd.menagerie.prompt`, the project's own tree as palettes and marbles use: a markdown body with an optional YAML front matter block (`name`, `model`, `kind`: system, user, skill, agent; `tags`). The same module draws it, with the front matter as chips above and a Copy button that copies the body without the front matter, since that is what gets pasted into a model. The catalog entry (`key: "prompt"`, label "Prompt", icon `agent`, `display.preview: "text"`) is what makes it a type the Gallery can count and a collection can declare. Identity is the hash, storage global: two people who paste the same system prompt have the same thing. As built (plan 62, 1.7): storage is the writer's own scope; two people who paste the same prompt have two things.

Cost: the parser and its tests (the product's `markdown.tsx` tests say what to cover); the module in three modes; the prompt entry and the front matter reader. Two days.

### 4. Palettes that can be made, and a wall of them

**What is there.** `colors.js` draws `text/vnd.menagerie.colors` in `one` and `preview`. Plan 13 named palettes "the obvious second type" for `edit` and left it.

**`edit`.** A row of swatches, each a native color input and a text field for the value, with add and remove, and Shuffle for a palette from a seed, posting `draft` on every change; the Add composer's generic Make button opens it (`make: "Mix"`). **`many`**, "Wall": every palette's swatches in one field, each palette a row at its own width, so a collection of palettes reads as one sheet of color; `select` opens one. The catalog entry gains `display: { view: "many" }`, since a wall is what a palette collection is for, and the view menu offers Grid beside it as it does for places.

Cost: a day.

### 5. Routes on the map: trails and workouts

**What is there.** The catalog has `application/gpx+xml` (key `trail`, label "Route", icon `map`); the store lists it; the registry has nothing, so a GPX file draws as text. The map module draws places and takes `items`.

**`gpx.js`, pure.** Parses a GPX document (tracks, routes, waypoints) into a GeoJSON `FeatureCollection` of lines and points, with distance, climb, descent, and duration where the points carry times, as plain functions tested in `node --test` against three fixture files (a hike, a ride with timestamps, a file of waypoints only). The map module takes GPX bodies in `one` and in `items`: a line per route, the bounds fit to it, waypoints as pins; `many` draws every route in a collection on one map, which is what a trip's hikes want. The stats draw as a line under the map in `one` ("12.4 km · 640 m up · 3 h 10"). The map module already carries MapLibre, so this is parsing plus one layer type.

**Workouts are routes with times.** The Gallery's "Workouts, with the sets and the reps" is two things: a run or a ride is a GPX (or TCX, or FIT) with timestamps, which this proposal draws, with pace from the times; a lifting session has no route and no format anyone exports, and waits. FIT is binary and needs a parser the size of the GPX one; it comes when someone has a file, through `params.bytes`.

**No resolver.** AllTrails and Strava wall their exports behind a login; a GPX arrives as a file dropped on the Add field (`fileCandidate` already reads routes as text) or from an agent. The `describe()` subtitle stays empty for a GPX, since the catalog reads JSON only; the row shows the name and the module draws the numbers.

Cost: the parser and fixtures; the map module's line layer, bounds, and stats line; the registry line with `many: { label: "Map" }`. Two days.

### 6. Sites that can be written

**What is there.** `text/html` draws in the frame through `scripts/html.js`, a nested `srcdoc` iframe sandboxed again, which is right and stays. A frame-trusted type gets no `preview` and no `edit`.

**`edit` in the page, the drawing in the frame.** A site's editor is a textarea with the page beside it. The textarea is page code, the drawing is content: a `site.js` module, page-trusted, answers `edit` and `preview` only, and its `one` is left to the frame entry as today. The registry has one script per entry; it gains an optional second, `scripts: { edit, preview }` beside `script`, and `lookup` returns the entry whole so `Renderer` picks by mode (frame for `one`, page for the rest). The live drawing is not something a module can mount, so the composer's edit chrome mounts a frame `Renderer` under the module's box, fed the draft. That is one exception to "the renderer owns its whole UI", and it is the right one, since the alternative is a module that embeds content. `preview` is the title set as type on the site's tint, with the first `<title>` or `<h1>` read by a tag scan, never drawn.

Cost: a day, plus the second-script entry in `registry.js`, `Renderer.tsx`, and the registry test.

### 7. Contacts

**What is there.** The store lists `text/vcard` as personal; the catalog, the registry, and the Gallery's card know nothing of it. itty-bitty's `contact.js` draws a mecard and is the second script after the recipe worth porting the way plan 27 did.

**`contact.js`.** Parses vCard 3 and 4 (`FN`, `N`, `ORG`, `TITLE`, `TEL`, `EMAIL`, `URL`, `ADR`, `PHOTO` as a URL, `NOTE`) and draws a card: the photo or the initials, the name, the organization, then the numbers, addresses, and links as `tel:`, `mailto:`, and web links (`el` passes `mailto:` and web addresses today; `tel:` joins its link schemes, which is the one change outside the module). `preview` is the initials on a tint. `edit` is a form, so a contact can be made here (`make: "Add"`). A "Save contact" link points at the bytes route with the `.vcf` name, which a phone opens into its contacts. Catalog: `text/vcard`, key `contact`, label "Contact", icon `person`, `display: { preview: "icon", ratio: "4 / 5" }`, marks none but want. Storage stays personal: a contact is never shared by identity, and the same card saved twice by two people is two rows.

Cost: a day.

### 8. Fonts, as a specimen

**What is there.** The catalog has `font/*` (key `font`, specimen top-left); the registry and the store do not. A font is a binary file, which is why `params.bytes` is on the checklist.

**`font.js`.** `one` loads the bytes as a `FontFace`, adds it to the document's font set for the drawing's lifetime (removed in cleanup), and sets a specimen: the alphabet, figures, a pangram at three sizes, and the family name read from the file's `name` table with a small OpenType reader (a hundred lines; the table is simple). `preview` is "Aa" in the face. Storage global by hash. Identity for the Gallery's "family and foundry" waits for a resolver that knows them (Google Fonts by URL is the obvious first); the file is enough to be a thing.

Cost: a day and a half, the OpenType reader included.

### 9. Configs and code

**What is there.** The Gallery has "Terminal configs" and "Keyboard configs"; the inventory calls them text and JSON. A `.zshrc`, a `starship.toml`, a `karabiner.json`, a `settings.json` are files with media types of their own, and nothing in the product reads them beyond `text/plain`.

**`code.js`.** A page-trusted module for `text/x-shellscript`, `application/x-sh`, `application/toml`, `application/yaml`, `text/x-yaml`, `application/x-ini`, `text/css`, and `application/json` when the catalog knows no better: line numbers, wrapping off, a Copy button, a Download link to the bytes route with the file's name, and a language word read from the media type. No syntax highlighting: a tokenizer per language is more code than the rest of this plan and the product has no highlighter to share. Each media type gets a catalog entry with key `config`, label "Config", plural "Configs", icon `code`, `display.preview: "text"`, so a collection of dotfiles is a Configs collection and says so once. `application/json` keeps its own entry and `json.js`.

**Keyboards.** A keyboard layout as people trade them is keyboard-layout-editor JSON (`application/vnd.menagerie.keyboard+json` wrapping a KLE array, since KLE has no media type). `keyboard.js` draws the key grid from it, which is a hundred lines of CSS grid, and `preview` a small one. It is the lowest-ranked type in the rubric with a format anyone exports, and it ships after the rest.

Cost: a day for `code.js` and the entries; a day for the keyboard.

### 10. Three file formats: mail filters, searches, and what they teach

- **Mail filters** export from Gmail as an Atom feed (`application/atom+xml`, the `apps:` namespace). `filters.js` lists each rule as a row ("from: newsletters@ → archive, label Reading") and offers Download. Kept, not sent, as the rubric said; the module exists so the Gallery's promise is kept.
- **Searches** are OpenSearch descriptions (`application/opensearchdescription+xml`): a name, a template, an icon. `search.js` draws the three; and the thing's page emits `<link rel="search" type="application/opensearchdescription+xml" href="…/bytes">`, so a browser on that page offers to add the engine, which is the only way a web page can.
- Both are half a day each and ship last.

### What waits: wine

schema.org has no wine. A bottle is a `Product` with a producer, a vintage, and a grape, and the only sites that know bottles (Vivino, CellarTracker) have no open API and wall their pages. A wine saved today is a page from one of those sites, which proposal 1 draws well. A `Wine` entry in the catalog under `Product` with those three card fields costs an hour and gives agents a type to write; it lands with proposal 2 so the Gallery can count it. A resolver waits for a source.

## Views: mixed collections and collections of one type

Three rules already decide this, and the new types fit them without a new one.

- **A collection's view belongs to its type.** `defaultView` reads the collection's stored view, then its type's `display.view` from the catalog, then `many` when every item shares a `many` renderer, then grid when every item has a picture or a preview, else list. A Links collection opens as a wide grid, a Palettes collection as a wall, a Routes collection as a map, a Books collection as a tall grid, because each entry says so. A collection with no type gets `DEFAULT_DISPLAY`: square tiles, the module's `preview` in each.
- **A mixed collection is a list or a grid of cards, and each card is its type's preview.** No `many` view for a mix: a map cannot hold a palette. Each tile draws its own module's `preview`, so pages, books, and routes sit beside places in square tiles and the type line names each (plan 35). The ratio is the collection's, not the item's, so a mixed grid stays even.
- **A mixed collection that wants typed views has sections.** Plan 30 gave each section its own view and type: a trip is a Places section on a map over a Links section as a wall over a Recipes section as cards. The section's `many` is decided from its own items, as the page's is.

Two small changes make these rules hold for every type:

- `manyEntryFor` decides from the collection's declared type when it has one, so an empty Places collection opens on a map and an empty Palettes collection on a wall, which plan 15 left as a follow-up.
- The view menu's `many` entry takes its word from the registry (it does: "Map", "Tray"), so "Wall" for palettes and the map's "Map" for routes need no product change; and the two new ratios ("Wide", "Tall") join the Shape submenu, which a type sets by default and an owner may override, as plan 20 built.

## What not to copy

- **Reader views that copy the text.** Pocket and Instapaper keep the article. That is a copy of someone's work, stale the day it is made, and a different product. The frame shows the live page; #121 stays a question.
- **Per-type React components.** The product had `MarbleMaker` and `MarbleCover`; plan 13 removed them. Nothing in this plan adds a component that knows a type; where a type needs product chrome (the site editor's live frame), the chrome is generic and the module is asked.
- **A renderer per site.** A YouTube link, a tweet, a Spotify link each have an oEmbed. A page is a page here; the day one site's embed is worth its own module, it is a `WebPage` subtype with a resolver, not a change to `page.js`.
- **Syntax highlighting, FIT parsing, TMDb, a games catalog, wine.** Each is named above with what it waits for.

## Steelman: keep links as `text/uri-list`

The body is the URL and the row has the title and the picture; add `page_description` and `page_site` columns beside plan 38's and show them, and nothing about the type changes. Against it: the bytes stop being the thing. Export gives a URL and no description; an agent reading `/entities/{id}/bytes` learns nothing the row knows; `describe()` has no subtitle because there is no JSON to read; and the next page field (the author, the date, the language, an embed) is another column and another serializer line. JSON-LD `WebPage` is what the page's own markup would say about itself, every client can read it, and the row's columns stay for what changes after storage (the rating, the embeddability). The cost is one guard in the extractors, which is a line.

## Calibration

- **Certain.** Every piece in the checklist exists and has been used twice. The snapshot already holds every field the `WebPage` body wants. Apple's Search API and Open Library need no key. The four modes cover every type here; none needs a fifth. Sections already give a mixed collection typed views.
- **Gray.** The name of the page type in copy ("Link" in the catalog, "Bookmark" in the Gallery; this plan keeps "Link" and aliases the Gallery's key, as it does today). Whether `WebPage` is the subtype for everything or `og:type` should pick `Article`, `VideoObject`, `MusicRecording`; this plan says `WebPage` for all, since a refinement is a later resolver. Whether a prompt is its own media type or a note with a tag; its own type, so a collection can declare it. Whether the two-script registry entry for sites is cleaner than a page-trusted `site.js` that mounts a sandboxed frame for `one`; the two-script entry keeps "a page module never embeds content" absolute.
- **Not verified.** The share of saved pages that allow framing (measured from the snapshot cache before the copy promises it). Apple's rate limit under a shared egress address (the day's cache is the hedge). That the `apps:` namespace in Gmail's export has not changed since it was documented. Open Library's cover coverage for recent editions.

## What the build settled (proposal 1, pages)

- **No subtitle, the domain instead.** The plan said `card: ["publisher"]` so rows would read "The Verge". Every page already gets plan 38's page line (its domain, linked in the item view), and a page whose site has no name would have read "theverge.com" twice. The entry's card is empty; the renderer's `one` draws the site's name beside the domain where they differ.
- **`isKnown` honors `extract: false`.** The three extractors and the `ld` resolver already ask `isKnown`, so the guard is one condition there rather than a check in each; `resolve().known` reads false for WebPage, which nothing else read.
- **The frame answer settles after the response.** The candidate carries `embeddable` from the snapshot, but a client stores the candidate's `entity_input` in a later request, which has no snapshot. `schedulePage` runs for a WebPage as it does for a place: `applyCanonicalPage` reads the page's cached snapshot (fetched again only if the cache has gone) and writes `page_url`, `page_site`, and `page_frame` once; a row with an answer keeps it.
- **`lookup` says what matched.** The Gallery lights a type when the registry answered with the type's own entry (not `text/plain` or `*/*`); the five hand-set `supported` flags are gone.
- **Checked against real pages.** theverge.com and MDN refuse frames (`X-Frame-Options`), Wikipedia and a GitHub Pages site allow them; the Wikipedia article renders live in the item dialog on "Show the page" and the box grows to fit.
- **Not done here.** ~~`manyEntryFor` on a declared, empty collection~~ (built 2026-11-15: the declared type decides first, so an empty collection declared as Places opens on a world map beside the empty state; sections decide from their own things, plans/30); the share of pages that allow framing (measure from the snapshot cache); `og:type` refinements.

## What the build settled (proposals 2 to 10)

- **Listings carry the bytes a `many` view needs.** The API inlined bodies for JSON types only, so a palette or route collection had nothing for its Wall or Map. A small body now rides in a listing when the type is JSON or GPX, or its page renderer draws `many` (read from the registry, `inlinesBody` in `entities/routes.ts`). A route past the inline threshold (64 KB; many real exports) still stays off the collection map.
- **Books and films.** Open Library runs before Apple, both after places and recipes and before the page scrapers, so a store link is a lookup, not a snapshot. Apple's film search answers nothing under `media=movie` today; films search `media=all` filtered to feature films. Apple does give a film's director (`artistName`); the body leaves it out for now, one line to add. Every outside answer is cached a day in R2 (`resolvers/cache.ts`); failures are not. `apple:` ids are a scheme on CreativeWork. Wine is a catalog entry under Product with no store line yet, so it stores per person.
- **Text types.** Markdown and prompts share `markdown.js`; a prompt's title is its front matter `name`, and a new prompt opens with the front matter already written. Links in markdown accept http(s) and mailto in the parser itself. The seven config media types share the key `config`, which the Gallery shows as Terminal configs. Mail filters and OpenSearch descriptions parse with a small tag scanner (`xml.js`) so the parsers test under node; a dropped `.xml` is sniffed between them, and a `.json` keyboard-layout array becomes a keyboard. File typing moved to `app/lib/file-types.ts`.
- **Palettes and contacts.** The mixer's serializer writes a tab between color and name, the store's normal form, so a draft round-trips; Shuffle keeps the count. Renderer class names avoid the product's global `.chip` and `.card`. `el` passes `tel:`.
- **Routes.** A multi-segment track is one MultiLineString, so a paused recording does not draw a line across the gap; climb uses 3 m hysteresis; pace, not speed; miles for en-US, read in the drawing code only. A GPX waypoint is a pin carrying its route's id.
- **Sites and fonts.** `params.bytes` (an ArrayBuffer) carries non-text bodies. An entry may name `scripts: { edit, preview }`, and `scriptFor`/`trustFor` decide the host per mode; `html.js` became module-shaped so a draft updates the frame in place. `DraftDrawing` mounts a live frame under any editor whose `one` is frame-trusted, without naming a type. Fonts read their names from the OpenType `name` table; WOFF falls back to the title.
- **Not done.** Download links in `code.js`, `filters.js`, and contacts wait for a bytes URL on params (renderers do not know the thing's id); `<link rel=search>` on a search's page; WOFF names; a fonts resolver; mixed Saved grids still draw a site as its icon; TCX and FIT; no dark-theme or phone pass for routes.

## Reopens when
A type needs a fifth mode, or `many` for a mix. A site's embed is asked for more than its page. #121 is answered and a page carries its text. A source for wine or for lifting workouts appears. A `preview` tile needs the product's fonts and tokens inside the frame, which page trust was meant to avoid.

Twenty types, one checklist, pages first.
