# Marks: what a person has with a thing

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): plan 61, named below as proposed, is built. Step 7, removing the `set_status` aliases, has not happened; it is in [62](62-review-and-next-steps.md)._

_Plan 25. 2026-10-06, revised 2026-10-07. Decided and built 2026-10-07. Replaces the per-type status of [04](04-entity-types.md) and [18](18-type-catalog.md). Takes up [08](08-design-notes-review.md) D (a person as an entity in the graph) and E (typed edges), from the owner's September design notes. Siblings: [03](03-social-fabric.md) (edges, grants, the seam), [15](15-typed-collections.md) (Saved), [17](17-fast-by-default.md) (the trip budget), [21](21-marbles-as-currency.md) (recommendations as earning), [22](22-comments.md) (likes), [24](24-pages-and-people.md) (Person as a type, Friends)._

_Amended by plan [61](61-hearts.md), proposed: the like becomes the one heart for every target, including parts of a thing and collections, with a part in its unique rule._

## Summary

Today a person holds one status on a thing, picked from been, want, recommend, and own. It reads oddly for three reasons. The four aren't one question: you can have been somewhere, want to go again, and recommend it, all at once. The words don't fit most types: a book you've read shows as "own", a recipe you've made as "been", a person as "want". And recommend says what the heart on an item now says.

The design notes describe the product as "a graph of typed things" where "relationships connect them", and make a person a node in that graph. A status is exactly such a relationship: a person, a thing, and a kind. So this plan stops treating the four as one choice and makes them **marks**: typed edges from a person to a thing, each on or off by itself, in the `relation` table beside membership, comparisons, and comments. There are four kinds, **want**, **done**, **own**, and **like**, and the kinds are fixed so that "everything I want" is one question across every type. Each type supplies only the words: a place says Been and Want to go, a book says Read and Want to read, a recipe says Made.

The first version of this plan proposed a side table. The graph is the better home, and this revision shows it costs nothing in trips, needs no join, and gives marks a privacy rule the side table would have had to invent.

## What a status is today

- One row per person and thing, `relation` kind `status`, from the person's Saved collection to the entity, `attrs.status` one of four words. Setting it adds the thing to Saved; clearing it deletes the row. The Saved collection stands in for the person because a relation has to start at an entity and a person isn't one. That stand-in is why a status drags the thing into Saved, and why the overlap, the friends map, and the thing's social summary each start by finding a friend's Saved collection.
- The catalog's `statuses` field picks which words a type offers.
- A like on an item (plan 22) is a `reaction` row on the membership row, counted per item. Recommend and the like say the same thing twice.

## The four marks

| Mark | The question | About | Typical words |
|---|---|---|---|
| **want** | Do you mean to? | the future | Want to go, Want to read, Want to make |
| **done** | Have you? | the past | Been, Read, Watched, Made, Played, Met |
| **own** | Do you have it? | the present | Own, Have, Use |
| **like** | Would you vouch for it? | others | the heart |

- **The kinds are fixed.** Code, filters, the API, and agents speak `want`, `done`, `own`, `like`. A type can't add a fifth. That keeps "everything I want" one query and one tool argument.
- **The words are the type's.** The catalog says what each kind is called for the type, or that the type doesn't have it. A place has no own; an image has none at all.
- **Each is on or off by itself.** One convenience: marking something done clears want, because finishing is how a want usually ends. Want set again afterwards reads as "again".
- **They belong to the person, not to a list.** A mark follows the thing wherever it appears. A note, a tag, or a comment belongs to an item in one collection.

**Why not tags, comments, or likes.** Tags are shared by everyone who edits a collection and describe the item there. Comments are conversation. A mark is a fact about you that friends can filter and count. The heart *is* a mark: "recommend" and the item's like both mean "this is good, I'd send you here"; two controls for one meaning is the confusion the owner noticed. A like is remembered with the item it was given on, so the person who added that item keeps the credit plan 21 wants. Likes on comments stay reactions on comments; they're about the remark.

## Words, per type

The catalog's `statuses` list becomes a `marks` object, merged up the schema.org chain like `display` (plan 20).

```json
"Book": { "marks": { "want": { "label": "Want to read" }, "done": { "label": "Read", "verb": "read" }, "own": { "label": "Own" } } }
```

`label` is the toggle and the filter; `verb` is how Friends tells it in the past tense ("Ty read Tigana"), defaulting to the label in lower case; `again` is the label with want and done both on, defaulting to the want label plus "again".

| Type | want | done | own |
|---|---|---|---|
| Thing (default) | Want | none | none |
| Place | Want to go | Been (went to) | none |
| Restaurant, café | Want to try | Been (went to) | none |
| Event | Want to go | Went | none |
| Book | Want to read | Read | Own |
| Movie | Want to watch | Watched | Own |
| TV series | Want to watch | Watched | none |
| Music | Want to hear | Heard | Own |
| Game | Want to play | Played | Own |
| Recipe | Want to make | Made | none |
| Product | Want | none | Own |
| Software | Want to try | none | Use |
| Font, Marble | Want | none | Own |
| Person | none | Met | none |
| Link | Read later | Read | none |
| Image | none | none | none |

Where marks span types, the product uses the root words, **Want**, **Done**, **Own**: Saved's chips read "Want · 31", "Done · 112". With a type chosen, the type's words take over. Friends and activity always use the type's verb, so a mixed feed still reads: "Ty went to Canlis", "Ty read Piranesi".

## The graph

**A person is a node.** Each account gets one `Person` entity (the type plan 24 added), with **the same id as the account's `person` row**. Ids are ULIDs from one generator in one space, and nothing links the tables by key, so sharing the id is free, and it is what makes everything below a single lookup: a person's marks are the rows whose `from_id` is their id, with no mapping from account to node. The entity is visible to the person's friends by default (decided 2026-10-07), as a collection shared with friends is, and public only when the person publishes it; its body is the profile's public part; the account, handle, avatar, and sign-ins stay in the social tables. That keeps plan 03's seam: no query joins a social table to an entity table, because the person's id is already in hand before the entity query runs.

**A mark is an edge.** A `relation` row with `kind` one of `want`, `done`, `own`, `like`, `from_id` the person, `to_id` the thing, `to_kind` entity, `author_id` the person, `via_client_id` the agent if one wrote it. `attrs` holds what the kind needs: done keeps `{ times, last_at }`; like keeps `{ item_id }`, the membership it was given on. A new partial unique index makes "one of each kind per person and thing" a rule of the table:

```sql
CREATE UNIQUE INDEX relation_mark_unique ON relation(from_id, to_id, kind) WHERE kind IN ('want', 'done', 'own', 'like');
CREATE INDEX relation_like_item ON relation(json_extract(attrs, '$.item_id')) WHERE kind = 'like';
```

**People can be things.** Because a person is a node, "met" is a mark on a person, and a person's page can be liked like anything else. Later relationships from the notes, works-at, manufactured-by, inspired-by, are more rows of the same shape, which is what plan 08 E said: the vocabulary grows as something needs a kind.

### Performance

The reads that matter, against the indexes the table already has (`relation_from (from_id, kind, position)`, `relation_to (to_id, kind)`, `relation_author`) plus the two above:

| Read | Statement | Index | Trips |
|---|---|---|---|
| The viewer's marks on a page of items | `from_id = me AND to_id IN (…)`, one per 90 ids, in one batch | `relation_from` | the same one round `statusesFor` takes today; the four kinds come back together |
| Like counts per item on a page | `kind = 'like' AND json_extract(attrs,'$.item_id') IN (…)` grouped, in the same batch | `relation_like_item` | replaces today's reaction count, same round |
| Friends who marked a thing | `to_id = X AND kind IN (…) AND from_id IN (friends)` | `relation_to` | one, after the friend list (which is social, read first, as the overlap does today) |
| A friend's wants or dones (the friends map, the overlap) | `from_id IN (friends) AND kind = ?` | `relation_from` | one per 90 friends; today's version first finds each friend's Saved collection |
| Everything I want, across types | `from_id = me AND kind = 'want'` | `relation_from` | one |

So the per-page budget in `tests/budget.test.ts` doesn't move: a mark read is the status read, and a like count is today's like count. The friend reads lose a step, because there is no Saved collection to find. Writes are one upsert and one activity row, as today. The side table would have needed the same two indexes and the same statements, and either a join or a second lookup to turn a friend's account into their marks; the shared id removes that.

Two things to keep an eye on:

- Marks can accumulate: a person with thousands of dones still reads by `(from_id, kind)`, which is indexed, and the filters page by cursor like everything else (plan 24).
- The expression index on `attrs` is new here. SQLite supports it and D1 runs SQLite; the test for the migration checks the query plan uses it.

### Privacy

Three rules, and they come from the design notes' line that discovery never implies access.

1. **A mark never reveals a thing.** A friend sees your mark on a thing only where they can already see the thing: on its page, in a collection they can open, on the friends map among global places. The query that lists "friends who've been here" runs on a page the viewer has already been allowed to open, so it adds no new check. The feed is the one place a mark could surface a thing on its own, so a `marked` activity entry shows only if the thing is global or the viewer can reach it through a collection they can see (`visibleThroughCollection`, which `resolve` already uses); the feed caps what it checks at a page.
2. **Your marks are yours to show.** Each row carries `visibility`, the column the table already has: `inherit` means "as my setting says", `me` means only you. One setting, "Who sees your marks", friends or only you, is the default every `inherit` row follows, so changing it later changes everything at once with no rewrite, and a single mark can be narrowed to `me` from the thing's page. (The column's check allows exactly these two values today, so no table rebuild.) Friends see the fact of a done, never `times` or `last_at`; those are yours.
3. **A like is as visible as the item.** A heart given on an item in a collection shows to whoever can see that collection: the count and, among the names, only people the viewer may see. A heart given with `me` doesn't count. A thing's own page sums the likes the viewer may see across the items they can see, which is the same visibility-filtered backlink the notes describe, and the count the notes warn about (a global count leaking private existence) is never shown.

Agents read and write marks as the person, with the `read` and `write:collections` scopes, as statuses today; the mark's visibility is the person's default unless the call says `me`.

## Saved

Saved stops being where statuses live and becomes what it looks like: the things you've kept. Marking a thing still keeps it in Saved, so everything you've marked is findable in one place. Removing a thing from Saved asks whether to forget its marks too, and says which ("You've been here and like it").

## Migration

One migration, run once:

1. For every account, a `Person` entity with the account's id, personal scope, body `{ "@type": "Person", "name": display_name }`. New accounts get theirs in `findOrCreatePerson`.
2. Status rows: `from_id` becomes the Saved collection's owner, `kind` becomes the mark (been → done, want → want, own → own, recommend → like), `attrs` becomes `{}` or `{ times: 1 }`, `visibility` stays as it is (`me` rows stay private).
3. Item likes: each `reaction` row on a membership becomes a `like` from its author to the membership's entity with `attrs.item_id`, `visibility` inherit. Duplicate likes of the same thing from two items keep the first and drop the rest, and the test counts them.
4. The two indexes.
5. The old `status` rows and item `reaction` rows are gone after 2 and 3; reaction rows on comments stay.

## API and tools

- `GET /entities/{id}/marks`: the viewer's marks, `{ want, done: { times, last_at } | null, own, like: { item_id } | null, visibility }`, and `friends: [{ person, kinds }]` for the marks the viewer may see.
- `PUT /entities/{id}/marks`: `{ want?, done?, own?, like?, item_id?, visibility? }`, each a boolean to set or clear; done while already done adds a time. Answers the marks after the change.
- Items, Saved, and the thing's page carry the viewer's `marks` in the one round statuses take today.
- The catalog's type carries `marks` with every field filled, so clients and agents never guess the words.
- **One MCP tool, `set_marks`**, the PUT's arguments; its reply gives the type's words so an agent can say "Marked Tigana as read". `get_saved` gains a `mark` filter replacing `status`. `set_status` and the status route stay for one release as aliases (been → done, recommend → like), then go.
- The activity verb `marked`, with `attrs.kind` and the resource the thing, replaces `status`. Friends tells it with the type's verb.

## How it reads

- **Item dialog.** Under the picture, the type's marks as toggles in one row: [✓ Read] [Want to read] [Own]. The heart and the comment button stay at the end of the tags row. Done a second time asks "Again?" and counts it. A small lock on the row sets "only me" for that thing. (Changed 2026-10-25: who sees marks is set only in Settings; the lock shows only on a thing already kept private, and tapping it returns the thing to the setting. Unlabeled on a phone, the per-thing switch read as noise.)
- **Lists.** A row or card shows done and want as a word in the type line: "BOOK · READ". Nothing for own or like, to keep the line short.
- **Saved.** Chips: Want, Done, Own, Liked, each with a count; with a type chosen, the chips take the type's words.
- **Collections page.** The synthetic Saved cards can include the wish lists, "Want to read", "Want to go", once they hold three things.
- **Friends.** "Ty read Piranesi" and "Ty wants to go to Canlis" join the runs. A thing's page lists friends by mark: "Been: Ty, Sam · Wants to go: Ana".
- **People.** A person's page shows Met and the heart, and the people who've met them that the viewer may see.
- **Settings.** "Who sees your marks": Friends (the default) or Only me.
- **Ranking.** The ranked-list prompt picks from what you've done, as it picks been today, and so works for books, films, and games.

## Steps

1. **Catalog.** `marks` in the schema and the resolver, the words in the table, `statuses` derived from it for one release. Tests for the merge and for every listed type.
2. **People as nodes.** The Person entity at sign-up and the backfill; `GET /people/{handle}` says whether the profile is published.
3. **Migration and store.** The index, the moves, the removal; `marksFor` replacing `statusesFor` in the same round; the migration test runs against seeded statuses and likes and checks the plans of the two new queries.
4. **API.** The marks routes, `marks` on items, Saved, and thing pages, the friend reads (overlap, friends map, social summary) on the graph, the aliases, the `mark` filter, the `marked` activity with its visibility check in the feed. The budget test holds.
5. **Tools.** `set_marks`, the `get_saved` filter, the alias. The skill and the ChatGPT submission name the new tool.
6. **Interface.** The toggles, the heart as like, Saved's chips, the type-line word, the Friends sentences, the lock, the setting, and the question when something leaves Saved.
7. **Remove** the aliases and `statuses` after a release.

## Open questions

1. **Like as the heart.** This plan merges recommend into the item heart. The alternative keeps a Recommend toggle and leaves the heart as applause for the person who added the item. Merging is simpler and matches how people use hearts; it does mean hearting a pick in a friend's list puts the thing on your own liked list.
2. **The default visibility.** Decided 2026-10-07: friends. Only-me by default would make the social reads empty until each person opts in; the per-row `me` and the one setting are the escape hatches.
3. **Done clears want.** Decided 2026-10-07: done clears want everywhere, and want can be set again afterwards; with both on it reads "again" (Want to make again). Clearing is the default on finishing, not a bar on wanting more.
4. **Dates.** Times and last date only. A diary of visits is a feature of its own.
5. **Progress.** "Reading", "Watching", "Playing" are a fifth fact, about now. Left out as the most-asked and least-kept thing in every tracker; if they come, as a done with a start and no end.
6. **Publishing the Person entity.** Private until the person says otherwise. What publishing shows, and whether a published profile is the same page as `/@handle`, is plan 08 D's second half and waits.

## Not in this plan

Ratings or stars (ranking covers order), reviews (a note does that), shared wish lists for gifting (plan 21), marks on collections (following covers that), and the other typed edges from the notes (works-at, manufactured-by), which get the same rows when a resolver needs them.

## What the build settled

- **The profile is made when needed.** New accounts get theirs at sign-up (`findOrCreatePerson`); existing accounts get theirs the first time they set a mark. Marks never depend on it existing, because they key on the person's id either way, so no backfill of every account was needed. It is visible to friends through a `friends` view grant on the entity.
- **Moved statuses follow the person's setting.** Every status row had been written with visibility `me` by the code, never by anyone's choice; carrying that over would have made all existing marks private and the friends default meaningless, so the migration sets them to `inherit`.
- **Who shares marks is read with the friends.** The feed reads friends and their `marks_visibility` in one statement (both social tables), and the overlap and a thing's marks read the setting before any mark; the trip budget holds.
- **A like has one home.** One like per person and thing, remembered with the item it was last given on; hearting the same thing in another list moves it there. An item's heart is filled when the viewer's like is on that item, and its count is the likes given on it that aren't private.
- **Saved's mark filter** narrows the page it loaded, like its type filter; a short page continues by its cursor. The chips count what is loaded.
- **The friends map and a thing's social page** were never built. Their operations stayed in the spec, still shaped by statuses, and were advertised to agents as `friends_map` and `place_page` with no route behind them; they left the spec on 2026-11-08 (plan 06). Friends' marks on one thing are `GET /entities/{id}/marks`.
- **Comment likes stay reactions on comments.** Only likes on items became marks.

