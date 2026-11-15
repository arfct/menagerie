# An edit carries the editor's marks, heart, and anchors to the new row

_Draft issue for [plan 62](../62-review-and-next-steps.md), phase 2, item 2.3. Not filed. Labels (proposed): data-model. Citations follow plan 62: `IR` is the independent review, `DC` the design review, `ZO` the zoom-out review, `A` to `F` the drift batches; code is `file:line` at 629cd78. Every number is a proposal unless it is cited._

## Problem

Editing a thing writes a new entity and repoints one member row. The editor's marks, the item's heart, the anchors, the aliases, and the credits cache stay on the old row, so an edited thing looks unmarked and unlinked.

## Evidence

- The design review, finding 5 (DC:80-95): content addressing is used where a stable identity is needed, so edits leave edges behind.
- Plan 02: an entity is unique on `(media_type, content_hash, scope)` ([02](../02-technical.md)).
- Taken from the report; not re-checked for plan 62.

## Needs a decision first

None. This is the interim fix; the lasting one (a stable thing id with versions, DC:96) is out of plan 62.

## Proposed change

1. `replace_item_entity` and the edit path move, in the same batch as the repoint: the editor's own marks on the old row, the item's hearts if item 2.1 has not already keyed them on the item, and personal-scope anchors and aliases.
2. Other people's marks on the old row stay where they are; the old row is still theirs to see.
3. The cached credits are re-read for the new row on next open, not copied.

## Exit test

```sh
cd worker && npx vitest run tests/edit-carries-edges.test.ts
```

The test (new): a person marks a note `done`, hearts it in a collection, and attaches a link; they edit its body; the item still shows the mark, the heart, and the link, and the old entity id shows none of the editor's marks.

## Not in this issue

A stable thing id with versions. Edits to shared records (item 2.2).
