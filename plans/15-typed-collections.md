# Typed collections: what a collection holds, said once

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): the chooser offers Saved first, ahead of type matches, following [40](40-share-sheet-saved.md) and [41](41-unified-save.md)._

_Plan 15. 2026-10-05. Siblings: [04](04-entity-types.md) (types, Saved with a per-type status), [10](10-urls-layout-structure.md) (Saved is a collection with type chips), [13](13-editors-and-renderers.md) (the many view infers a type from items). Decided with the owner's notes of 2026-10-05: show it in the collections list, prefer matching collections when saving, suggest the typed collection that does not exist yet, and treat Saved's types as synthetic collections._

## Summary

A collection has a type when its owner says so or when everything in it agrees. The type is one field pair on the collection (`item_type`, `item_subtype`, the first of which ranked collections already carry) and one derived fact in every summary (`type`, with where it came from). Saved is not retyped: its per-type views are synthetic collections, one per type the person has saved, listed beside the real ones and addressed by the chips that already exist. Saving a thing prefers the collections of its type and offers to create one when none exists. Nothing new is stored for the inferred case, and no table changes.

## The received design is a tag; the thesis is agreement

The received idea is a category label on a list: a tag the owner picks from a menu, shown as a badge. The thesis: **a collection's type is a claim about its members, so the members can make the claim themselves.** A list of twelve recipes is a recipe collection whether or not anyone said so; declaring it only matters when the list is empty or when the owner wants the type enforced in the interface (the suggestion, the sort, the many view on an empty list). So there are two sources and one field:

- `type_source: "declared"`: `item_type` and `item_subtype` are set. The pair is a media type and, for JSON-LD, the schema.org type, the same vocabulary `typeMeta` reads everywhere.
- `type_source: "items"`: every member shares one `(media_type, subtype)`. Computed from the same statement that counts members, so it costs nothing extra (plan 02's statement budget, re-earned in the latency work).
- `type: null`: mixed, or empty and undeclared.

Matching is by `typeMeta(...).key`, not by the raw pair, so a "Places" collection takes a Restaurant and a "Notes" collection takes plain text. That is the vocabulary the chips and the gallery already use.

## Decisions

### The summary says what a collection holds

`CollectionSummary` gains `item_subtype`, `type`, `type_source`, `types` (the histogram, most first), and `shared_with` (named people and groups holding a grant). `item_count` is the histogram's sum. The histogram is one `GROUP BY` over the member rows, replacing the bare count, so the list endpoints run the same number of statements they ran before.

### Saved's types are synthetic collections

The collections page lists, above the person's own collections, one card per type in Saved: "Recipes · 12", opening `/saved?type=application/ld+json;Recipe`. They are not rows; they are the chips plan 10 put on Saved, promoted to the list because that is where a person looks for "my recipes". The `type` filter on `GET /me/saved` accepts the full key (`media_type;Subtype`) as well as a bare media type, so the chip, the card, and the API agree. Saving to Saved lands in the right synthetic collection without choosing it: the snackbar says "Saved to Saved · Recipes" and links there.

### Saving prefers the type, then Saved, then the rest

The Add flow's chooser orders the editable collections: declared type match, inferred type match, Saved, everything else, each group in its usual order. The first match is preselected. When no real collection matches and the thing has a type, the list ends with "New Recipes collection": picking it creates a collection titled with the type's plural, declared with the type, and saves there in the same step. The same ordering is available to the share sheets and the extension through the summary's `type`; they adopt it in their own follow-ups.

### Declaring is a select, not a form

New collection and Edit collection get a "Holds" select: Anything, or one of the types the product names (`TYPE_OPTIONS` from the type vocabulary). Clearing it returns the collection to inference. Ranked collections keep requiring a type; the select is where it is set.

### Shared shows as shared

`visibility: "custom"` meant "grants to named people" and read as the word "custom" on a card. The card now says "shared with 3", from `shared_with`. The presets (link, friends, public) keep their words.

## Not in this plan

A collection type that constrains what can be added. Many views for an empty declared collection (the map for a new Places list) are a small follow-up in `manyEntryFor`. Per-type covers for the synthetic cards. Typed collections in the MCP tool descriptions beyond what the schema change gives for free.

## Steps

1. Spec and server: the four summary fields, `item_subtype` on input and patch, the histogram statement, the Saved type key. Exit: a declared collection and a homogeneous one both report a type with the right source; a mixed one reports none; a named grant counts in `shared_with`; `GET /me/saved?type=…;Recipe` filters by subtype.
2. Web: the card label, the Saved cards on the collections page, the chooser's order and the "New … collection" row, the Holds select on new and edit, the snackbar.
3. Clients: the extension, iOS, and Android choosers sort by `type` the same way (follow-up).

## Calibration

Certain: inference from the histogram is free, because the count statement already touched the rows. Gray: whether "Places" should take a Restaurant (decided yes, by `typeMeta` key) and whether the synthetic cards should sit above or below the real collections (above, because Saved is where most things go first). Not confirmed: that people want to declare types at all rather than let inference do it; the select is cheap and inference is the default.

## Reopens when

A type needs to constrain adds, a collection needs more than one type, or the histogram statement shows up in the latency numbers.
