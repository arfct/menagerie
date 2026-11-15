# Writes to shared records: who may change what many people see

_Draft issue for [plan 62](../62-review-and-next-steps.md), phase 2, item 2.2. Not filed. Labels (proposed): data-model. Citations follow plan 62: `IR` is the independent review, `DC` the design review, `ZO` the zoom-out review, `A` to `F` the drift batches; code is `file:line` at 629cd78. Every number is a proposal unless it is cited._

## Problem

A place, film, book, or public person is one row that everyone who saved it sees. The first writer's bytes define it, any later writer can add aliases to it, a recognized link becomes part of its identity, and a read creates new shared rows. No plan says how a wrong shared row is corrected.

## Evidence

- `putEntity` returns the existing row for the same identifier (`worker/src/entities/store.ts:188-207`; IR:69); a later writer whose alias matches gets that row, with their aliases added (DC:69).
- A recognized anchor becomes an alias; plan 50 said an anchor is never an identifier and plan 56 allowed it (DC:70).
- `GET /entities/{id}/credits` is `x-scope: read` and creates one shared `Person` per cast member, owned by whoever read first (DC:73).
- No repair path exists in any plan; the `entity_override` table exists and no plan uses it (DC:72, DC:78).

## Needs a decision first

None to start; the correction path in step 4 is proposed as the smallest thing that works and may need its own plan if it grows.

## Proposed change

1. Aliases on a shared row come only from the server's own resolvers. Aliases a caller sends are kept on the caller's item, not the shared row.
2. Adding an anchor never changes a shared row's identity; plan 56 is amended.
3. The credits read writes its Person rows as the system, under a per-request budget, and is marked in the spec as a read that may create shared records.
4. A correction path: a per-person override through `entity_override` for what one person sees, and an operator route for the shared row itself.

## Exit test

```sh
cd worker && npx vitest run tests/shared-record-writes.test.ts tests/budget.test.ts
```

The new test: B saves a place A already saved, sending an extra alias; the shared row's aliases are unchanged. B adds a recognized link; the row's aliases are unchanged and the anchor is listed. A credits read creates Person rows with no person as owner. An override by A changes A's title and not B's.

## Not in this issue

`same_as` and merge (plan 08; plan 62 decision 8). Moderation of shared records by the community.
