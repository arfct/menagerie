# Show and count a heart only where its collection is visible

_Draft issue for [plan 62](../62-review-and-next-steps.md), phase 1, item 1.5. Not filed. Labels (proposed): privacy, hearts. Citations follow plan 62: `IR` is the independent review, `DC` the design review, `ZO` the zoom-out review, `A` to `F` the drift batches; code is `file:line` at 629cd78. Every number is a proposal unless it is cited._

## Problem

A heart given inside a collection is shown and counted to people who cannot open that collection, and is counted even when the person set their marks to "Only me".

## Evidence

- `marksOnThing` reads every `like` on the entity with `visibility = 'inherit'` without checking which collection it was given in (DC:44).
- `heartCountsQuery` counts every `inherit` row and never reads `person.marks_visibility` (DC:45).
- `markedBy(personId, 'like')` returns comment ids, collection ids, and item-relation ids along with things (DC:46).
- Taken from the report; not re-checked for plan 62.

## Needs a decision first

None. This is plan 25's privacy rule and plan 61's "given in a collection" applied to reads. It does not wait on plan 62 decision 6.

## Proposed change

1. A heart is returned or counted for a viewer only when the viewer can open the collection it was given in.
2. Counts and names honor the hearter's marks setting.
3. The "liked" filter returns things only.

## Exit test

```sh
cd worker && npx vitest run tests/heart-visibility.test.ts tests/hearts.test.ts tests/budget.test.ts
```

The new test: A hearts a thing in a private collection; friend B, who cannot open it, sees no heart from A on the thing's page and a count that excludes it; with A set to "Only me", a collection B can open shows no heart from A; `liked` for A returns no comment or collection ids. The read budgets still pass.

## Not in this issue

Where a heart is stored (item 2.1). Whether a maker is told about every heart (plan 62 decision 7).
