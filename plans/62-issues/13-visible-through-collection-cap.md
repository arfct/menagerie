# Remove the cap of 25 in `visibleThroughCollection`

_Draft issue for [plan 62](../62-review-and-next-steps.md), phase 2, item 2.5. Not filed. Labels (proposed): bug, access. Citations follow plan 62: `IR` is the independent review, `DC` the design review, `ZO` the zoom-out review, `A` to `F` the drift batches; code is `file:line` at 629cd78. Every number is a proposal unless it is cited._

## Problem

A thing held in more than 25 collections can be hidden from someone entitled to see it, because the check looks at 25 of them in no fixed order.

## Evidence

- `visibleThroughCollection` (`worker/src/collections/store.ts:953-966`) checks at most 25 containing collections with no ordering (IR:72).

## Needs a decision first

None.

## Proposed change

1. Replace the loop with one query that joins the thing's member rows to the viewer's grants (direct, group, friends, public), so the answer does not depend on how many collections hold the thing.
2. Keep it inside plan 17's fixed number of D1 trips; add the case to the budget test.

## Exit test

```sh
cd worker && npx vitest run tests/visible-through-many.test.ts tests/budget.test.ts
```

The new test: a personal-scope thing sits in 30 private collections of its owner and one shared with B; B can read it whether the shared collection was created first or last.

## Not in this issue

Item 1.4, which changes who may write those member rows.
