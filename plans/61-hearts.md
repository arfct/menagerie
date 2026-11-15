# Hearts across the product

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): steps 1 to 5 are built. A heart on a thing is stored per person and thing, not per item as decision 2 says; [62](62-review-and-next-steps.md) lists it._

_Plan 61. 2026-11-10. Proposed, not built; revised the same day: hearts are given in a collection only, a Recast takes one per casting, and the heart is the default reaction with other emoji a switch away. Generalizes the like of [25](25-marks.md) (the heart is the like mark) and [22](22-comments.md) (likes on comments) into one heart for everything a person can point at, including parts of a thing's body. The first new case is a role in a Recast ([59](59-dreamcast.md), [60](60-recast-pictures-and-hearts.md)). Siblings: [21](21-marbles-as-currency.md) (credit to whoever added), [49](49-the-bell.md) (what the bell holds), [17](17-fast-by-default.md) (the trip budget)._

_As built 2026-11-15 ([62](62-review-and-next-steps.md) decisions 6 and 7a, #227, #223): decision 2 now holds for things too. A heart on a thing is a `like` row to the item (to_kind relation, to_id the item), so the same thing in two collections has two hearts; migration 0026 re-keys the old rows. A thing's like is read through items in collections the viewer can open, counts leave out people whose marks are Only me, `mark_things` takes no like, and the maker hears of a day's hearts in a collection as one bell line._

## Summary

The product has three hearts today, stored three ways. A heart on a thing is a `like` mark from the person to the entity, remembering the item it was given on. A heart on a comment is a `reaction` row with the fixed emoji `like`. An old `/reactions` call still sets any emoji on an item. Nothing else can be hearted: not a collection, not a person, not a part of a thing such as one role in a Recast.

This plan makes the heart one thing: **a `like` row from a person to something in a collection (an item, a part of an item, a comment, or the collection), carrying an emoji that is the heart unless the person switched it.** One table shape, one unique rule, one count query, one API call, one MCP tool, one component. Each surface that shows a heart (a card, a comment, a casting in a Recast) is that one heart pointed at a different target.

## Settled (read from the code, 2026-11-10)

- **Thing likes.** `relation` kind `like`, `from_id` the person's profile, `to_id` the entity, `attrs.item_id` the item it was given on; unique on `(from_id, to_id, kind)` (`relation_mark_unique`, migration 0008). Counted per item by `likeCountsQuery` (`worker/src/marks/store.ts`) through `relation_like_item`. Set by `PUT /collections/{id}/items/{item_id}/like` (`like_item`) and by `setMarks`. Logged as `verb: "liked"` on the collection (`worker/src/marks/apply.ts`). Shown by `LikeButton` (`Comments.tsx`) and `MarkToggles`.
- **Comment likes.** `relation` kind `reaction`, `from_id` the comment, `to_id` NULL, `author_id` the person, `attrs.emoji = "like"` (`setReaction`, `worker/src/comments/routes.ts`). Set by `PUT /comments/{id}/like` (`like_comment`). Counted per comment in the comments read.
- **Emoji reactions.** `PUT /reactions` (`react`) sets any emoji up to 16 characters on an item. No screen in `worker/app` calls it.
- **Collections and people are entities.** There is no collection table; a collection is an entity row, and so are a profile and a shared Person. A comment and an item are `relation` rows.
- **Entities are content-addressed.** Editing a thing makes a new entity and points the item at it (`replaceEntity`, `worker/src/collections/store.ts`); an item's id is stable across edits.
- **Who may like.** The comment role on the collection, for items and comments (plan 22).
- **A thing can exist outside every collection.** `create_entity` stores a thing on its own; it opens at `/e/{id}` and through an ephemeral link (`/i/{token}`), and the same bytes added to two collections are one entity with two items. A Recast made in the app is added to a collection as it is made; one made through the MCP is on its own until `add_items`.
- **Production holds almost no hearts yet** (read 2026-11-10): 1 `like` row, with no `item_id` (given from a thing's page), and 0 `reaction` rows. Moving them costs nothing.

## Decisions (Proposed)

1. **One heart: a `like` row.** `kind = 'like'`, `from_id` the person's profile, `author_id` the person, `to_id` and `to_kind` the target, and in `attrs`: `item_id` (the item it was given on, or the collection for a heart on the collection), `part` (decision 3, when it hearts a part), and `emoji` (decision 13; absent means the heart). Every heart and every reaction in the product is this row.
2. **Hearts are given in a collection, and only there.** A heart always has a collection: it is on an item, a part of an item, a comment, or the collection itself. Counts are per item: the same Recast in two collections has two sets of hearts.

   | Target | `to_kind`, `to_id` | Who may | Today |
   |---|---|---|---|
   | An item | `entity`, the thing; `item_id` the item | comment role on the collection | built |
   | A part of an item (a casting in a Recast) | `relation`, the item; `part` the key | comment role | new |
   | A comment | `relation`, the comment | comment role | a reaction row; moves (decision 6) |
   | A collection | `entity`, the collection; `item_id` the collection | anyone who can view it | new |
   | A person in a collection (a public figure or a profile kept as an item) | `entity`, the Person; `item_id` the item | comment role | built, as an item |

   A thing on its own (`/e/{id}`, an ephemeral link, a Recast an agent made and has not added) shows no hearts, as the thing page already shows none: the heart is drawn only by `LikeButton` in an item's view. `setMarks` stops taking `like`, and the one like on production with no `item_id` (set through it) is deleted by the migration.
3. **A part is named by the type, not by position.** The catalog entry gains `parts`: which array in the body holds heartable parts, and which fields make a part's key. For `DreamCast`: `{"parts": {"path": "roles", "key": ["characterName", "actor"]}}`, where a Person field contributes its `sameAs`, or its name when it has none. The key is a hash of those values. **Each casting is its own target**, so a person can heart as many castings in one Recast as they like. Reordering roles or editing another role keeps a heart; changing the actor in a role ends that casting's hearts, because the casting that was hearted is gone. A role with no `actor` is not a casting and has no heart.
4. **A part's heart points at the item, not the entity.** Because the entity changes on every edit and the item does not, a part heart is `to_kind = 'relation'`, `to_id` the item, `attrs.part` the key. The credit goes to whoever added the item.
5. **One per person per target.** The unique index becomes `(from_id, to_id, kind, coalesce(json_extract(attrs, '$.part'), ''))` for marks: one reaction per person on an item, on each casting, on a comment, on a collection. Switching emoji updates the row.
6. **Comment likes move to like rows.** A migration rewrites each `reaction` row to `kind = 'like'`, `from_id` its `author_id`'s profile, `to_kind = 'relation'`, `to_id` the comment, keeping its emoji (0 rows on production today). `PUT /reactions` and the `react` tool go: `/hearts` with an emoji does what they did.
7. **Makers can heart their own.** A person can heart an item they added, their own comment, their own Recast's castings, and their own collection. The count includes it.
8. **One count query.** `heartCounts(targets)` takes `(to_id, part?)` pairs and returns, per target, the count by emoji and the viewer's emoji if any, in one batched statement per page (`GROUP BY to_id, part, emoji`), through an index on `(to_id, kind, json_extract(attrs, '$.part'))`. The item serializer, the comments read, and the Recast's `RenderParams` all call it.
9. **One API call, one MCP tool.** `PUT /hearts` with `{ collection, target: { item | comment | collection: id }, part?, emoji? }` and `DELETE /hearts` with the same target (`heart`/`unheart`, scope `write:social`). The answer is the target's reactions (decision 14). `like_item`, `like_comment`, and `react` stay as aliases for one release, then go. Items, comments, and collections carry `reactions`; a Recast item carries `parts: { [key]: reactions }`.
10. **One component.** `Heart` (the current `LikeButton`) takes a target and draws decision 14's summary, used by cards, the item view, comments, and collection headers. A renderer draws its own hearts for parts from `RenderParams.parts` and posts `{ heart: { part, emoji } }` (`emoji: null` takes it back); the host calls the API and updates the params. A readonly view shows the summary with no control.
11. **Who sees a heart.** Counts are visible to whoever can see the collection. Who reacted, and with what, is visible to the collection's members, as comments are (plan 22).
12. **What a heart tells.** Each heart is logged as `verb: "liked"` on its collection with its emoji, and tells the person who added the item, wrote the comment, or owns the collection, unless that is the person who hearted. Hearts stay out of the bell (plan 49).

### Emoji: the heart by default, others a switch away

13. **The heart is the default emoji.** A tap on the heart sets it (no `emoji` in `attrs`); a second tap takes it back. A long press, or a right click, on the heart opens a picker; choosing an emoji replaces the person's reaction on that target with it, and choosing the one already set takes it back. One reaction per person per target, so switching never adds a second.
14. **What shows.** Before anyone reacts: the outline heart. After: the up to three most used emoji on the target, most used first, then the total, with the viewer's own emoji outlined as their choice; the control is the viewer's emoji when they have one, else the outline heart. In a Recast's casting row, the same at its smaller size.
15. **The picker.** A fixed row of six (♥ 😂 😮 😢 🔥 👏) and a "More" that opens the full emoji set through a search field. The six are a shortcut, not a limit: any single emoji grapheme up to 16 bytes is accepted by the picker, the API, and the MCP tool, as `react` accepts today; the server checks it is one grapheme (`Intl.Segmenter`).
16. **Every reaction is a like mark.** Any emoji says the person responded to it; "everything I liked" and friends' marks (plan 25) count every reaction, not only hearts. The emoji is how, not whether.

What emoji add over hearts alone, as work: `attrs.emoji` and its check (the API); `GROUP BY emoji` in the one count query (no new trip); the picker and the summary in `Heart`; the renderer's `emoji` in its message and its own small summary; the emoji in the activity line. No new table, index, or route.

## Steps

1. Decisions 1, 2, 5, 8 and 9: the index, `heartCounts`, `/hearts` with items, aliases for the old routes, `like` out of `setMarks`. Exit: the existing like tests pass through the aliases; a test hearts an item through `/hearts` and reads the same count from the item; a thing outside any collection shows no heart (screenshot).
2. Decision 6: comment likes move. Exit: migration counts before and after match on local data and, after deploy, on production; the comments tests pass.
3. Decisions 3, 4 and 10 for Recast castings. Exit: person A hearts two castings in B's Recast and B hearts a third; reordering the roles keeps all three; changing the actor in one ends its hearts; the same Recast in a second collection shows none of them; screenshot of the hearts in the Recast.
4. Collections (decision 2's new row) and the `Heart` component everywhere. Exit: a screenshot of a heart on a collection header and on a card, the same component.
5. Decisions 13 to 16: emoji. Exit: a tap hearts, a long press switches to 🔥, the summary reads 🔥 ♥ 2 with two people; a test that a second emoji replaces the first; screenshots at desktop and phone width.
6. Remove the aliases after one release.

## Open

None. Settled 2026-11-10: hearts are given in a collection only and counted per item; each casting in a Recast is its own target; makers can heart their own; a person is heartable as an item in a collection, not on their own; the picker shows a fixed six and takes any emoji.

## Not in this plan

- Ranking or sorting by hearts.
- Marbles or any credit beyond the notification (plan 21).

## Built

Steps 1 to 5; step 6 (removing the aliases) waits a release.

- Migration `0023_hearts.sql`: the mark index keys by `coalesce(json_extract(attrs, '$.part'), '')`, a count index on the anchor, `reaction` rows moved to `like` rows (the emoji kept, `like` read as the heart; an item reaction becomes the like mark with `item_id`, unless the person already liked the thing), likes with no item dropped. Proven on a fresh local D1 with production-shaped rows, on production's exported schema in sqlite3, and in `worker/tests/hearts.test.ts`.
- `spec/catalog/parts.js`: a type's `parts` (DreamCast: `roles`, keyed by `characterName` and `actor`, needs `actor`), keys as 16 hex digits of FNV-1a over the values; a Person counts by `sameAs`, else `name`.
- `PUT` and `DELETE /hearts` (MCP `heart`, `unheart`, `write:social`); emoji checked as one grapheme of at most 16 bytes. Items, comments and collections carry `reactions`; items of a type with parts carry `parts`. One batched count (`worker/src/hearts/store.ts`). `like_item`, `like_comment` and `react` are aliases on the same rows; `setMarks` refuses `like`.
- `Heart` in `worker/app/components/Heart.tsx` on item views, cards (summary), comments, and the collection header; long press or right click opens the six and More (search over Unicode 15.1 emoji, `worker/scripts/emoji-data.mjs`). The Recast renderer draws a heart per casting and posts `{ heart: { part, emoji } }` or `{ heart: { part, pick } }`; the host calls `/hearts` and hands back `params.parts`.

