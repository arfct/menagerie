# Hearts on a thing are per item, and `mark_things` stops taking `like`

_Draft issue for [plan 62](../62-review-and-next-steps.md), phase 2, item 2.1. Not filed. Labels (proposed): data-model, hearts. Citations follow plan 62: `IR` is the independent review, `DC` the design review, `ZO` the zoom-out review, `A` to `F` the drift batches; code is `file:line` at 629cd78. Every number is a proposal unless it is cited._

## Problem

Plan 61 says the same thing in two collections has two sets of hearts. For a heart on a thing the code stores one row per person and thing, so hearting it in a second collection moves the heart out of the first. Separately, the bulk marks tool still accepts `like` and writes a row nothing reads.

## Evidence

- A thing-on-an-item heart is keyed on the person and the entity (F:50, DC:43). Plan 61's exit test, two collections and two counts, is not met (F:50).
- `PUT /me/marks` (`mark_things`) applies `like` with no `item_id`; this is the row migration 0023 deletes, and the tool description still offers it (F:51).

## Decision

Decided: plan 62 decision 6, a heart belongs to the item in its collection (plan 61's decision 2).

## Proposed change

1. A heart on a thing in a collection is a row from the person to the item. "Things I liked" is derived from those rows through collections the viewer can open.
2. A migration re-keys existing like rows that carry an item; rows with none are counted and reported before anything is deleted (see item 2.6).
3. `mark_things` refuses `like`, as `PUT /entities/{id}/marks` already does, and its description says so.
4. Plan 61 gets an amendment note saying decision 2 now holds.

## Exit test

```sh
cd worker && npx vitest run tests/hearts-per-item.test.ts tests/hearts.test.ts tests/budget.test.ts
```

The new test is plan 61's own: one person hearts the same thing in two collections, and both counts read 1; unhearting in one leaves the other. `mark_things` with `like` answers 400.

## Not in this issue

Emoji beyond the heart and heart notifications (plan 62 decision 7). Removing the `like_item`, `like_comment`, and `react` aliases (phase 4).
