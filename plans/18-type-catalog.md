# The type catalog: lightweight types, inherited, with their identifiers

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): per-type statuses were replaced by marks ([25](25-marks.md)); fonts became `Typeface` links ([43](43-vocabulary.md)); the catalog now holds many more types ([42](42-every-type-in-the-gallery.md), [43](43-vocabulary.md), [58](58-public-people-and-credits.md), [59](59-dreamcast.md))._

_Plan 18. 2026-10-06. Decided with the owner on 2026-10-06, prompted by an agent adding Game Boy Advance games that the product did not know: they rendered as raw JSON, carried no identifier, and could not type a collection. Siblings: [04](04-entity-types.md) (the inventory and rubric), [06](06-agents-and-mcp.md) (what an agent reads), [13](13-editors-and-renderers.md) (the registry), [15](15-typed-collections.md) (what a type means for a collection)._

## Summary

One catalog file describes every type the product knows: its name, icon, statuses, the fields its card shows, the identifiers that make two saves of the same thing one row, and its parent in schema.org's tree. A type is "supported" when it has an entry or an ancestor with one; a full renderer, a resolver, a maker, or a gallery model is extra work a type earns later and registers in the same entry. Every surface that used to keep its own table (the vocabulary, the renderer fallback, the chooser, the gallery copy, the page extractors in three clients, the agent-facing descriptions) reads the catalog, and agents are told which identifiers are valid before they add, when they add, and when they get it wrong.

## The received design is a table per layer; the thesis is one entry per type

Today "supporting" a type means editing five files: the vocabulary's label table, the registry, the gallery's copy, the extractors' known-type lists, and the spec's alias description. None of them know about the others, so a VideoGame got a label and nothing else. The thesis: **a type is a description, and the layers are views of it.** The description lives in `spec/catalog/types.json`, next to the OpenAPI document, because it is part of the product's contract with clients and agents. A small resolver (`spec/catalog/index.js`, plain ES module with a type declaration, the same shape as `agent-connection`) answers every question a layer asks: what is this type called, what does it inherit, which identifiers may it carry, is it a kind of that.

## Inheritance is schema.org's tree, one parent each

Every entry names its schema.org parent. Lookups walk up: the nearest entry that declares a field wins (label, plural, icon, about, statuses, card, ranked); identifiers accumulate up the chain, nearest first; "is a" is ancestry. Declaring `Game` once gives VideoGame, BoardGame, and VideoGameSeries an icon and statuses; declaring `Place` once makes a Restaurant a place for every collection typed Places, which replaces the hand-written rule the vocabulary carried.

schema.org gives some types two parents; the catalog picks the one that matches how people collect it and names it, so Restaurant is a Place, not an Organization. The resolver refuses a cycle and a parent with no entry, and the catalog test runs both checks, so a typo fails the build rather than looping at runtime.

Undeclared types stop being orphans: the catalog also carries the parent of every schema.org type the product is likely to meet, as `parents`, so an agent's `BoardGame` lands on Game without an entry of its own. Media types that are not JSON-LD (palettes, marbles, links, notes, routes) are entries too, keyed by media type, with no parent.

## The entry

```
"VideoGame": {
  "parent": "Game",
  "card": ["gamePlatform", "publisher", "datePublished"],
  "identity": [
    { "scheme": "nintendo", "label": "Nintendo product code", "pattern": "^AGB-[A-Z0-9]{4}(-[A-Z]{3})?$", "example": "nintendo:AGB-BPEE-USA" },
    { "scheme": "igdb", "label": "IGDB id", "pattern": "^\\d+$", "example": "igdb:1020" }
  ]
}
```

Everything else comes from `Game` (key, label, plural, icon, statuses, about, ranked) and `CreativeWork` (`wikidata:`). A canonical `https://` URL is valid for every type.

## What reads it

- **The vocabulary** (`worker/app/lib/types.ts`): `typeMeta`, `statusesFor`, `TYPE_OPTIONS`, `sameType` by ancestry.
- **The registry**: a bare `application/ld+json` entry pointing at the card renderer, so every JSON-LD type renders as a card with the catalog's fields under its name; the per-type entries (recipe, map, product) stay as overrides.
- **The gallery**'s card copy.
- **The extractors**: the share page, the extension, and the HTML resolver pick JSON-LD nodes whose type the catalog knows, by ancestry, instead of three hand-kept lists.
- **The chooser and the type bias** (plan 15), unchanged in code and wider in reach.
- **The server**: an alias whose scheme the entity's type does not declare, or whose value fails the pattern, is refused with a message naming the valid schemes and an example. `add_items` and `create_entity` return `warnings` when a type with declared identifiers arrives without one. `GET /api/types` and the MCP resource `collections://types` serve the resolved catalog, and the skill, `/llms.txt`, the alias description, and the `import_from` prompt say to read it before adding a type for the first time.

## What a lightweight type does not get

A resolver that searches an outside catalog by name, a maker, a many view, a gallery model. Each is registered in the entry when it arrives (`renderer`, `maker` in the registry; a model in the gallery), so the catalog stays the index of what exists.

## Steps

1. The catalog, the resolver, and its tests: entries for the nine types the vocabulary names plus Game and VideoGame, the parents table, inheritance and identity rules, cycle and missing-parent checks.
2. The vocabulary on the catalog, with `sameType` by ancestry. The chooser, typed collections, and the Holds select follow.
3. The bare JSON-LD card with catalog fields; the gallery copy.
4. The server: alias validation with teaching errors, warnings on adds, `/api/types`, the MCP resource, the spec text, the skill and guide.
5. The three extractors on the catalog.

Exit: a VideoGame saved by an agent with `nintendo:AGB-BPEE-USA` renders as a game card, dedupes against a second save with the same code, types a Games collection, and an agent that sends `steam:12345` gets back the three schemes it may use.

## What was built, 2026-10-06

All five steps, on one branch. `spec/catalog/types.json` holds entries for Thing and CreativeWork (abstract), Place, Restaurant, Recipe, Product, SoftwareApplication, Movie, Book, MusicRecording, MusicAlbum, Event, Game, VideoGame, and the non-JSON-LD media types, plus a parents table of about ninety schema.org types. `spec/catalog/index.js` resolves with inheritance and answers `isA`, `isKnown`, `sameType`, `checkAlias`, and `listTypes`; `npm test -w spec` runs its tests. The vocabulary, the card renderer, the gallery copy, the share page, the extension, and the HTML candidate pickers read it. `GET /api/types` and the MCP resource `collections://types` (and the `list_types` tool) serve it. An alias outside the type's identifiers is refused with the valid ones named; a thing of a type with identifiers saved without one gets a `warnings` line; and a save whose identifier already names a record of the same type in the same scope returns that record, which replaces the old "alias conflict" report (the entity tests changed accordingly). The registry in `worker/src/entities/types.ts` keeps each type's storage mode and lost its own alias-scheme list, which the catalog now owns.

Deviations: an undeclared type with an abstract nearest ancestor (a WebPage, an Article) is not "known", so a page's own JSON-LD block never becomes the thing on it; the Nintendo code pattern accepts any three-letter system prefix (`AGB-`, `NTR-`, `CTR-`), not only Game Boy Advance. Not done: a resolver that searches a games catalog by name, so text typed into a Games collection still saves as a link with a title; and the storage mode (global or personal) still lives in the registry rather than the catalog, so a video game is per person until the registry lists it.

## Calibration

Certain: inheritance by nearest entry and identity by union are enough for the nine types and the games; no type needs multiple parents for how people collect it. Gray: whether the Nintendo product code's region suffix should be part of identity (kept optional, so `AGB-BPEE` and `AGB-BPEE-USA` are different aliases; an agent that knows the region should send it). Not confirmed: that every agent reads tool descriptions before its first call; the warning on the response is the backstop.

## Reopens when

A type needs two parents for real, a field needs per-type rendering the card cannot express, or the catalog grows past what one file reads well.
