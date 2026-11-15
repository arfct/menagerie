# A migration rule: bookmark, counts, and a query-plan test; the mark key becomes a column

_Draft issue for [plan 62](../62-review-and-next-steps.md), phase 2, item 2.6. Not filed. Labels (proposed): ops, data-model. Citations follow plan 62: `IR` is the independent review, `DC` the design review, `ZO` the zoom-out review, `A` to `F` the drift batches; code is `file:line` at 629cd78. Every number is a proposal unless it is cited._

## Problem

Migrations so far have relied on production being nearly empty. Migration 0023 deletes rows with no backup step, and the unique-index expression for marks and hearts is repeated by hand in every writer's `ON CONFLICT` clause.

## Evidence

- The design review, finding 9 (DC:146-154): `worker/migrations/0023_hearts.sql`; the `ON CONFLICT` clauses in `marks/store.ts` and `hearts/store.ts` repeat the index expression.

## Needs a decision first

None.

## Proposed change

1. Plan 07 gains a migration rule: before a destructive migration on production, record a D1 Time Travel bookmark; record the row counts the migration is expected to change, before and after, in the PR; each new index gets a test that reads the query plan and fails when the index is not used.
2. The mark and heart key becomes a stored column written by one function, and the unique index is on that column. Writers conflict on the column, not on a repeated expression.
3. `docs/deploy.md` gets the commands.

## Exit test

```sh
cd worker && npx vitest run tests/migration-plan.test.ts tests/hearts.test.ts
grep -n 'ON CONFLICT' src/marks/store.ts src/hearts/store.ts    # each names the key column only
```

`migration-plan.test.ts` (new) runs `EXPLAIN QUERY PLAN` for the mark and heart upserts and the count query and fails when any does not use the unique index.

## Not in this issue

The restore drill itself (phase 6).
