# Adding a thing by id must not republish someone else's private thing

_Draft issue for [plan 62](../62-review-and-next-steps.md), phase 1, item 1.4. Not filed. Labels (proposed): privacy, data-model. Citations follow plan 62: `IR` is the independent review, `DC` the design review, `ZO` the zoom-out review, `A` to `F` the drift batches; code is `file:line` at 629cd78. Every number is a proposal unless it is cited._

## Problem

A person who can see a thing through any collection can add that same row to a collection of their own by `entity_id`, and make that collection public. Revoking their access to the first collection does not remove it. A contact, a marble, or a friends-only profile can be republished this way, and the bytes route follows the same check.

## Evidence

- The design review, finding 3 (DC:52-59): `canSeeEntity` grants access through any collection that references the entity, and `add_items` writes such a reference for any entity the caller can see.
- Access is decided per collection, but access to a thing is the union of every collection that references it, and the people who write those references are not the people who own the thing (DC:59).
- Taken from the report; not re-checked for plan 62.

## Needs a decision first

None for the rule. Whether a personal-scope thing added by a non-owner is refused or copied is settled in the PR; the proposal is to copy, so the person's own collection keeps working.

## Proposed change

1. `add_items` by `entity_id` for a personal-scope thing requires that the caller owns it; otherwise the thing is copied into the caller's scope (new row, `derived_from` the original).
2. A profile `Person` cannot be added by anyone but its owner.
3. Shared records (places, films, books) are unchanged: adding by id references the one row.
4. Plan 02's ACL section gets the rule in one sentence.

## Exit test

```sh
cd worker && npx vitest run tests/republish.test.ts
```

The test (new): A shares a private collection holding a note with B; B adds the note by `entity_id` to a public collection; A revokes B; a signed-out caller cannot read A's entity id, and A's bytes are not served through B's collection.

## Not in this issue

A stable thing id with versions (DC:96), which needs its own plan. Cleaning up references already written in production; count them first and decide.
