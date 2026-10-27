# Single-type lists: the type said once

_Plan 35. 2026-10-09. Built. Issue [#105](https://github.com/arfct/menagerie/issues/105). Siblings: [20](20-tags-and-type-display.md) (the type line over a row), [15](15-typed-collections.md) (a collection's type, declared or inferred), [30](30-sections.md) (a section is its own list with its own type), [11](11-brand-and-shell.md) (the herbarium label)._

## Summary

Every row and card carries a line set as type above its name: the type, the viewer's mark, a score, a comment count (plans 20, 22, 25). In a collection of twelve recipes that line reads RECIPE twelve times, which says nothing the page's caption ("Collection · 12 recipes") has not said already. The rule: when every thing in a list is of one type, the rows leave the type out; the list says it once, in its header, where the header does not say it already. The moment a list holds two types, every row names its type again.

## The rule

- **One type, said once.** A list whose things all share one type label drops the type from each row's type line. The rest of the line (want, done, a score, "3 comments") stays, so a row still has its line and the rows keep their rhythm; the line is simply empty on a plain row. Nothing moves when a list goes from mixed to single or back.
- **Mixed, said on every row.** A list with two or more type labels names the type on every row, as today. Not only on the odd one out: a reader scanning a mixed list should not have to work out which rows are the default.
- **The header says it where it can.**
  - The collection page's caption already reads "12 recipes" when the collection has a type (declared, or the one type every item shares, plan 15). That is the header saying it.
  - When the list is a filtered view of the collection (Saved by type or mark, a tag), the caption counts what is loaded; it now names the shared type of those things too, "4 notes+", so a tag filter on a mixed collection that happens to leave one type still says which.
  - A section's header is the owner's prose (plan 30), which does not say the type. A single-type section gets a quiet count line in the type's label style under its header, "4 places", the same words the page caption uses. A mixed section gets no line; its rows say their types. (Changed 2026-10-25: no count line under a section; the things show what they are, and the page caption keeps the count.)
  - Search groups results by type already, with the plural as the group's heading; its rows drop the repeated type and show the thing's subtitle (plan 20) instead, where it has one.
- **Comparison is by label.** Two things are "one type" when their type labels (`typeLabel`, the word a row would show) are equal. A Places collection holding only restaurants is a single-type list of restaurants: the rows would all read RESTAURANT, so they read nothing, and the caption still says "3 places" because that is what the collection declares.

## What counts as the list

Each view decides from the things it draws, by the same pure function:

| View | The list | Decided from |
|---|---|---|
| List, grid | The collection's items, unfiltered | The collection's `types` from the server, which count every item on every page, so loading the next page never changes the answer |
| List, grid, filtered | What the filter leaves | The loaded items; a later page can bring another type, and the labels come back when it does |
| Map (many) | The side list beside the renderer | As list |
| Stack | Rows the stack draws as rows (things with no `one` renderer) | The section's or collection's items, as the view they sit in; a rendered thing carries its title as its caption and never a type |
| A section | That section's items alone | The loaded items in the section; a map section beside a recipe section is two lists, each decided on its own |
| Saved by type | One type by construction | Always single: the chip names the type |
| Search | One group per type | Always single: the heading names the type |
| Reorder, select | The same rows | As the view they sit in |

The Gallery is not a list of things but a field of types with counts; nothing changes there. The item dialog's meta line ("Recipe · host · stored 2 days ago") names the type because it is one thing out of context.

## As things are added

The answer is recomputed from whatever is in the list at render time. Add a recipe to a list of notes and every row names its type on the next paint, the new one and the old ones alike; remove it and the labels go again. There is no stored flag, no per-collection setting, and nothing for an agent to call: the API is unchanged.

## Steps

1. `sharedType(things)` in `app/lib/listing.ts`: the `TypeRef` every thing shares by label, or null for mixed or empty. `typeLine(item, showType)` moves beside it from `Cards.tsx`, pure. Tests in `worker/tests/listing.test.ts`: empty, one, same label across subtypes, mixed; the line keeps its mark, score, and comment count without the type.
2. `ItemCard` and `ItemListRow` take `showType`; the collection page computes it for the whole list, per section, and for the stack's rows; the caption names the shared type when filtered; a single-type section draws its count line.
3. Search rows drop the type under the heading.

## Not in this plan

A per-collection setting to always show or hide the type; hiding the type in the item dialog; a count line on mixed sections; the server reporting per-section type counts (sections decide from what is loaded).

## What the build settled

- **An empty line is kept.** A row's type line is the first of its three lines, and the drag handle, the selection tick, and the rank number are set to line up with the name on the second line. Dropping the element would move the name up on single-type lists and misalign them, and a list would shift as a second type arrived. The `div` stays and reads empty; cards and rows keep one caption height whatever the list holds.
- **The whole collection, not the first page.** For an unfiltered collection the server's `types` decides, so a mixed collection whose first forty things happen to be one type still names its types from the first paint; a section has no such count and decides from what is loaded.
- **Search rows got their subtitle.** With the type gone the row had one line; the catalog's subtitle ("Guy Gavriel Kay · 1990") takes its place, which plan 20 meant for list rows anyway.
