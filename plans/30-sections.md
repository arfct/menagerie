# Sections

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): this is plan 30; the header below says 29, which is [29](29-image-previews.md). Steps 1 to 6 are built._

_Plan 29. 2026-10-07. Proposed. Takes up what [04](04-entity-types.md) left as the breaking case ("a setup needs structure an item list cannot hold") and what [13](13-editors-and-renderers.md) and [27](27-recipes.md) made drawable (a thing at natural height, inline). Siblings: [15](15-typed-collections.md) (a collection's type), [20](20-tags-and-type-display.md) (display settings), [24](24-pages-and-people.md) (the member cursor), [28](28-renderer-harness.md) (`resize`)._

## Summary

A collection is one ordered list of things. Two uses want more than that and less than nesting: a trip plan, where days have their own things and a paragraph each; and a setup, "how I set up my home networking, with the products I use and some descriptions." Both are the same shape: an ordered list of **sections**, each with a prose header and its own ordered things, each shown its own way. The owner decided (2026-10-07) to build this into how every collection works rather than add a document kind: every collection has at least one section; a collection with one section is what a collection is today; the description was always the first section's header.

Sections are one level deep, carry prose only at their head, have their own view and type when they want them, are anchors on the collection's page and nothing more (no page, no grants of their own), and the Add composer can put a thing into a chosen section. Ranked collections keep one section for now.

## The model

- **A section** is `{ id, header, view?, display?, item_type?, item_subtype? }` in the collection's body, in `body.sections`, in order. `id` is a short random string that becomes the anchor (`/@dan/network#s-k3f9`); `header` is markdown, rendered as prose above the section's things, its first line as the section's title where one is needed (the anchor's label, the composer's section picker, the table of contents). `view`, `display`, and the type pair override the collection's for this section alone, falling back as plan 20 falls back: section, then collection, then the things' type.
- **A member belongs to a section** through a `section` column on `relation` (migration 0009: `ALTER TABLE relation ADD COLUMN section TEXT`, index on `(from_id, kind, section, position)`). `null` means the default section.
- **The default section** is the one a collection has when `body.sections` is absent or empty: it has no id, its header is `body.description`, its view is `body.default_view`, its things are the members whose `section` is null. Nothing existing changes shape; sections become real when the second one is made. When `body.sections` is present, its first entry is the default section (members with `section` null belong to it, and the migration that writes the array sets `section` on nothing), so an old client that never heard of sections still sees every item in one list and the description it always saw.
- **Description is derived.** `CollectionSummary.description` and the share page, OG tags, feed lines, and cards read the first section's header: its first paragraph, as plain text, cut at 280 characters. `body.description` keeps being written for a collection with no `sections` array; once the array exists, `description` writes go to `sections[0].header`. An agent that calls `update_collection(description)` gets the same result either way.
- **Order** is (section index, position, id). The plan 24 cursor becomes `"{section}:{position}:{id}"`, section empty for the default; a two-part cursor still parses as the default section, so an agent holding an old `next` is not broken. Pages run section by section; `next` crosses into the next section when one ends.
- **Prose** is the section header, nowhere else. The owner chose this (2026-10-07) over text blocks among the things: a paragraph belongs to a section, and a thing that wants a paragraph of its own has its margin note. Markdown members remain things a collection can hold, drawn by the text renderer like anything else.

## Views

A section's `view` is the existing `View` plus **`stack`**: every thing drawn by its own renderer in `one` mode with `display: "inline"` at the height it asks for ([28](28-renderer-harness.md)), its title as a quiet line linking to the item dialog, its margin note beside it. A setup's section of products in `stack` reads as "the products I use and some descriptions"; a trip's day as a map (`many`) above a `stack` of the restaurants. The `manyEntryFor` decision (every thing in the view shares a type with a `many` renderer) is made per section, which is what makes a map section beside a recipe section possible.

Amendment (plan [59](59-dreamcast.md)): the stack honours the Frames setting. With frames off, each drawing sits on the page's own background with no box or rounded corners; a type's catalog `display.frame` sets the default.

The toolbar's view switch acts on the section the reader is in; the collection's `default_view` stays as the default section's view and as the fallback for sections that set none.

## Moving and adding

- **`moveItems` gains `section`**: `POST /collections/{id}/items/move` with `to` the same collection and `section` the target section id (or null for the default), optionally `before` an item id for the position. Same route, same activity row, one more field. Dragging between sections in the web app and the `move_items` tool both use it.
- **`addItems` gains `section`** (and `update_item` for a single thing). The Add composer's target select gains a second level: a collection, then its sections when it has more than one, remembering the last pair the person used; on a collection page the composer offers that collection's sections and defaults to the one in view. `create_collection` takes `sections` so an agent can lay out a trip in one call; `update_collection` takes the array to rename, reorder, add, or remove sections. Removing a section that still holds things is refused unless the call says where they go: `remove_section: { id, things: "move" | "remove", to?: sectionId }` on `updateCollection`, which the web app asks about before sending ("Move its 4 things to Day 2, or remove them?"); an agent names its choice. Removing an empty section just removes it.
- **Editing a header** is in place on the collection page: click the prose, a markdown textarea, Save writes `update_collection`. A new section starts from "+ Section" at the foot, with an empty header and the previous section's view.

## What stays

Ranked collections keep one section (the comparison store is per collection and category; sub-rankings are a later question). Saved keeps one section (its per-type views are already synthetic sections of a kind, plan 15). Grants, follows, invites, comments, likes, and the feed are per collection, unchanged. Sections are not entities: no id in the entity table, no page, no share, no marks.

## API and tools

- `Section` schema; `sections` on `Collection`, `CollectionBody`, `createCollection`, `updateCollection`, with `remove_section` on the update; `section` on `Item`, on `addItems`, `moveItems`, `updateItem`; the three-part cursor documented on `getCollection`.
- MCP: `create_collection`, `update_collection`, `add_items`, `move_items`, `update_item` gain the fields; `get_collection` returns sections with their items grouped. No new tools.

## Steps

1. Migration 0009 and the `section` column; `body.sections` read and written in the store; description derived; the cursor and pages per section; `get_collection` grouped. Tests: a collection with no array reads as one section; the cursor crosses sections; description derives from the first header.
2. `addItems`, `moveItems`, `updateItem`, `create_collection`, `update_collection` with sections; tools regenerated from the spec; removing a section with things asks where they go.
3. The collection page draws sections: header prose, anchor, per-section view with the fallback chain, the toolbar acting per section; "+ Section", header editing.
4. The `stack` view.
5. The Add composer's section picker, and dragging between sections.
6. Export: JSON carries sections; CSV and GeoJSON gain a `section` column; markdown export (headers as written, each thing as its catalog subtitle and link), which is what a trip plan is for.

## Done so far

Steps 1 to 6. Of note:

- The section's place in the order is a `CASE section WHEN … END` built from the collection's array in every members query, so reordering sections rewrites no rows and a member whose section is gone falls into the default. Bounded by the spec's 100 sections.
- A section's anchor is its id (`s-k3f9mz`, made by the server), `s-default` for the one section a plain collection reports with no id.
- Headers render through `app/lib/markdown.tsx`, a small element-building markdown (headings, paragraphs, lists, quotes, inline marks, links) rather than a dependency, and never HTML.
- The composer takes `section` on `AddFlow`; each section's plus passes its own. Picking a section from the global Add is not built.
- Reorder mode groups rows under headers; a row moved under another header changes section (`reorder` with `section`).
- Per-section `many` is drawn (as built 2026-11-15): `manyEntryFor` (`app/lib/many.ts`) is asked of each section's own things, under the section's declared type or the collection's. A section with no view of its own takes the page's chosen view, else its many when it has one, as the page does; its View menu offers the many by its name (Map, Recipes, Wall, Tray). A map keeps the page's map box with the section's rows under it; other many views draw at their own height. Before this a section's view fell back to list when it would be `many`.

Left: a section picker in the global Add; a section's own `item_type` in the UI (the API takes it).

## Open questions

- **Collapsed sections** on long pages, and a table of contents at the top when there are more than three.
- **A section's cover.** The collection has `cover_entity_id`; a section may want one for the share card of its anchor. Not needed until anchors are shared.
- **Where ranked goes.** A ranked section inside a plain collection (the top five of the trip) is the obvious ask once sections exist; it needs the comparison store keyed by section.

## Not in this plan

Nesting below one level; sections as entities or with grants; text blocks among the things; sub-rankings; a document kind.
