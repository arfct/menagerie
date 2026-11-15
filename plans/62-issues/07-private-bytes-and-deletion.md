# Private writing is personal scope, and deleting an account deletes its bytes

_Draft issue for [plan 62](../62-review-and-next-steps.md), phase 1, item 1.7. Not filed. Labels (proposed): privacy, data-model. Citations follow plan 62: `IR` is the independent review, `DC` the design review, `ZO` the zoom-out review, `A` to `F` the drift batches; code is `file:line` at 629cd78. Every number is a proposal unless it is cited._

## Problem

Markdown, text, HTML, prompts, and configs are deduplicated across everyone. Deleting an account keeps the bytes and clears the owner. A save answers `created: false` when someone else already stored the same bytes, which tells the second writer that the content exists.

## Evidence

- The design review, finding 6 (DC:98-106): user-written formats (`markdown`, `text`, `html`, `prompt`, configs) are deduplicated globally; account deletion clears `owner_id`, and no code sets `entity.deleted_at`.
- Plan 02 says deletion is `deleted_at` on the row ([02](../02-technical.md), Deletion).
- Account deletion was not covered by the independent review (IR:115).

## Needs a decision first

None for the rule. The list of formats that become personal scope is proposed below and confirmed in the PR.

## Proposed change

1. Formats a person writes (proposed: markdown, plain text, HTML, prompt, and the config types) are stored in the writer's scope, so two people's identical bytes are two rows.
2. Deleting an account deletes its personal-scope entities and their R2 objects; shared records it created stay.
3. `created` is true for the first save in a scope, whatever other scopes hold.
4. A migration moves existing rows of those formats into their owner's scope; counts before and after go in the PR.

## Exit test

```sh
cd worker && npx vitest run tests/delete-account-bytes.test.ts
```

The test (new): A and B each save the same markdown; both get `created: true` and different ids; A deletes the account; A's entity and its R2 object are gone and B's still reads.

## Not in this issue

R2 lifecycle rules for previews and exports (plan 08 item 7). Public-record types.
