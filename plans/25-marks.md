# Marks: what a person has with a thing

_Plan 25. 2026-10-06. Proposed, not built. Replaces the per-type status of [04](04-entity-types.md) and [18](18-type-catalog.md). Siblings: [03](03-social-fabric.md) (who sees what, the friend score), [15](15-typed-collections.md) (Saved and its type chips), [21](21-marbles-as-currency.md) (recommendations as earning), [22](22-comments.md) (likes on items), [24](24-pages-and-people.md) (Person as a type, Friends)._

## Summary

Today a person holds one status on a thing: been, want, recommend, or own, picked from a set the type allows. It reads oddly for three reasons. The four aren't one question: you can have been somewhere, want to go again, and recommend it, all at once. The words don't fit most types: a book you've read shows as "own", a recipe you've made as "been", a person as "want". And recommend says the same thing the heart on an item now says.

The fix is to stop treating these as one choice and treat them as what they are: a few separate relationships a person can have with a thing. Each is a yes or no, on or off independently. The product, the API, and agents know a small fixed set of them, so "everything I want" and "everything I've done" work across every type. Each type supplies only the words: a place says Been and Want to go, a book says Read and Want to read, a recipe says Made and Want to make.

This plan calls them **marks**. Four kinds: **want**, **done**, **own**, and **love**. Love is the heart.

## What a status is today

- One row per person and thing, `relation` kind `status`, from the person's Saved collection to the entity, with `attrs.status` holding one of four words. Setting it adds the thing to Saved. Clearing it removes the row.
- The catalog's `statuses` field picks which words a type offers: places and events `been, want, recommend`; works, products, and games `own, want, recommend`; people `want, recommend`.
- Friends read it in three places: the overlap between two friends (pairs of statuses), the friends map (who saved a place, with what status), and the thing's social summary.
- The ranking prompt uses `been` to decide what a person can rank.
- Separately, a like on an item (plan 22) is a `reaction` row on the membership, counted per item.

The Saved collection stands in for the person in the `status` row because a relation's `from_id` must be an entity and a person isn't one. That stand-in is why setting a status forces the thing into Saved.

## The four marks

Each answers a different question, which is why they're independent.

| Mark | The question | Kind of fact | Typical words |
|---|---|---|---|
| **want** | Do you mean to? | Intent, about the future | Want to go, Want to read, Want to make |
| **done** | Have you? | Experience, about the past | Been, Read, Watched, Made, Played |
| **own** | Do you have it? | Possession, about the present | Own, Have, Use |
| **love** | Would you vouch for it? | Endorsement, for others | the heart |

What they have in common, and what the code relies on:

- **The kinds are fixed.** Code, filters, the API, and agents speak `want`, `done`, `own`, `love`. A type can't invent a fifth. That keeps "everything I want" one query and one tool argument across books, places, and fonts.
- **The words are the type's.** The catalog says what each kind is called for the type, and whether the type has it at all. A place has no `own`; an image has no `done`.
- **Each is on or off by itself.** No mark excludes another, with one convenience: marking something done clears want, because finishing is usually how a want ends. Want can be set again afterwards, and want together with done reads as "again": Want to go again, Want to read again.
- **They belong to the person, not to a list.** A mark follows the thing everywhere it appears. A note, a tag, or a comment belongs to an item in one collection. That's the line between marks and the other layers.

### Why not tags, comments, or likes

- **Not tags.** Tags are shared by everyone who edits a collection and describe the item in that collection: "fantasy", "brunch". "Read" is about you, not the book, and it shouldn't change when someone else edits the list.
- **Not comments.** Comments are conversation anchored in a list. A mark is a fact about you that friends can filter and count.
- **Love is the like.** The heart on an item and "recommend" both say "this is good, I'd send you here". Two controls for one meaning is the confusion the owner noticed. The heart becomes the love mark: a person-to-thing relationship, remembered with the item it was given on so the person who added it gets the credit plan 21 wants. An item's count shows the loves given on that item. A thing's own page shows all of a person's friends who love it. Likes on comments stay reactions on comments: they're about the remark, not the thing.

## Words, per type

The catalog's `statuses` list becomes a `marks` object. For each kind it gives the words, or `null` when the type doesn't have it. Fields merge up the schema.org chain like `display` does (plan 20): a type sets only what differs from its parent.

```json
"Book": {
  "marks": {
    "want": { "label": "Want to read" },
    "done": { "label": "Read", "verb": "read" },
    "own":  { "label": "Own" }
  }
}
```

- `label`: the toggle's text and the filter's name ("Read · 14").
- `verb`: how Friends and activity say it, past tense: "Ty read Tigana". Defaults to the label in lower case.
- `again`: the label when want and done are both on, defaulting to the want label plus "again".

The proposed words, as a starting point:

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
| Font | Want | none | Own |
| Marble | Want | none | Own |
| Person | none | Met | none |
| Link | Read later | Read | none |
| Image | none | none | none |

Two follow from the table. A person gets Met and the heart, and nothing else: "want" a person reads badly, and owning one worse. Software's own reads "Use", which is what a setup collection (plan 04) is made of: the tools you use.

## The cross-type words

Where marks span types, the product uses the root words: **Want**, **Done**, **Own**. Saved's filter row reads "Want · 31", "Done · 112". Once a type chip narrows it, the type's words take over: Books, then "Want to read · 9", "Read · 40". Friends and activity always use the type's verb, so a mixed feed still reads naturally: "Ty went to Canlis", "Ty read Piranesi".

## Data

A new table, because a mark is a relationship between a person and a thing, and the `relation` table can only start at an entity.

```sql
CREATE TABLE mark (
  person_id      TEXT NOT NULL,
  entity_id      TEXT NOT NULL,
  kind           TEXT NOT NULL CHECK (kind IN ('want', 'done', 'own', 'love')),
  attrs          TEXT,            -- done: { times, last_at }; love: { item_id }
  via_client_id  TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  PRIMARY KEY (person_id, entity_id, kind)
);
CREATE INDEX mark_entity ON mark (entity_id, kind);
```

- The primary key makes "one of each kind per person and thing" a rule of the table, not of the code.
- The entity index serves the friend questions: which friends have been here, who loves this.
- **done** remembers how often and when: `times` and `last_at`. The first version shows "Been 3 times, last in May" and offers "Again". Full dates per visit wait for a reason.
- **love** remembers the item it was given on, for the count on that item and the credit to whoever added it.

The `status` relation rows and the item `reaction` rows (likes) move into marks once, in the migration: been becomes done, want stays want, own stays own, recommend becomes love, and an item like becomes love with that item. The old rows go.

### Saved

Saved stops being where statuses live and becomes only what it looks like: the things you've kept. Marking a thing still keeps it in Saved, so everything you've marked is findable in one place, as today. Removing a thing from Saved asks whether to forget its marks too, and says which ("You've been here and love it").

## Who sees marks

Marks are about you, so they follow your choice, not a collection's grants:

- **Friends see them by default.** That's what makes "friends who've been here" and a wish list work.
- **One setting, "Who sees your marks": friends, or only you.** No per-mark switch in the first version.
- **Loves shown on an item** are visible to whoever can see the item: the count, and the names of people the viewer may see. A love given inside a private collection stays inside it.
- Agents read and write marks with the `read` and `write:collections` scopes, as statuses today.

## API and tools

- `GET /entities/{id}/marks`: the viewer's marks on a thing, `{ want, done: { times, last_at } | null, own, love }`.
- `PUT /entities/{id}/marks`: set any of them, `{ want?: boolean, done?: boolean, own?: boolean, love?: boolean, item_id? }`. Done set while already done adds a time; `item_id` names the item a love was given on. Answers the marks after the change.
- Items, Saved, and the thing's page carry the viewer's `marks`, read in the same single round as statuses are today (plan 17's budget doesn't move).
- The catalog's type carries `marks` with every field filled, so a client or agent never guesses the words.
- **One MCP tool, `set_marks`,** with the same arguments as the PUT. The tool's reply gives the type's words, so an agent can say "Marked Tigana as read".
- `get_saved` gains a `mark` filter, which replaces `status`.
- `set_status` and `PUT /entities/{id}/status` stay for one release as aliases that map to marks: been to done, recommend to love. Then they go.
- The activity verb `marked`, with `attrs.kind`, replaces `status`. Friends tells it with the type's verb.

## How it reads

- **Item dialog.** Under the picture, the type's marks as toggles in one row: [✓ Read] [Want to read] [Own]. The heart and the comment button stay at the end of the tags row, as now. Turning done on a second time asks "Again?" and counts it.
- **Lists.** A row or card shows the viewer's done and want marks as a small word in the type line: "BOOK · READ". Nothing for own or love, to keep the line short.
- **Saved.** Filter chips across the top: Want, Done, Own, Loved, each with a count. With a type chosen, the chips take the type's words.
- **Collections page.** The synthetic Saved cards (plan 15) can include the obvious wish lists, "Want to read", "Want to go", when they have at least three things in them.
- **Friends.** "Ty read Piranesi" and "Ty wants to go to Canlis" join the runs. A thing's page lists friends by mark: "Been: Ty, Sam · Wants to go: Ana".
- **Ranking.** The ranked-list prompt picks from what you've done, as it picks `been` today, and now works for books, films, and games too.

## Steps

1. **Catalog.** Add `marks` to the catalog schema, the resolver (merging up the chain), and the words in the table. Keep `statuses` derived from it for one release. Tests for the merge and for every listed type.
2. **Table and migration.** The `mark` table, the move of status and like rows, and the removal of the old rows. A test runs the migration against seeded statuses and likes.
3. **API.** The marks routes, `marks` on items, Saved, and thing pages, the aliases, the `mark` filter, the `marked` activity, and the friend reads (overlap, friends map, social summary) on the new table. The budget test holds.
4. **Tools.** `set_marks`, the `get_saved` filter, and the alias for `set_status`. The skill and the ChatGPT submission name the new tool.
5. **Interface.** The toggles in the item dialog, the heart as love, Saved's chips, the type-line word, and the Friends sentences.
6. **Settings.** "Who sees your marks", and the question when something leaves Saved.
7. **Remove** the aliases and `statuses` after a release.

## Open questions

1. **Love as the heart.** This plan merges recommend into the item heart. The alternative keeps a separate Recommend toggle and leaves the heart as applause for the person who added the item. Merging is simpler and matches how people use hearts. It does mean hearting a pick in a friend's list puts the thing on your own loved list.
2. **Done clears want.** Proposed as the default. Some types might not want it: a recipe you've made and want to make again. The "again" label covers that case, so the rule holds everywhere.
3. **Dates.** Only times and last date in the first version. A full diary of visits, reads, and plays is a feature of its own.
4. **Progress states.** "Reading", "Watching", "Playing" are a fifth kind of fact, about now. Left out: they're the most-asked and least-kept thing in every tracker. If they come, they come as a done with a start date and no end.
5. **People.** Met and the heart only. Should a public figure get "Seen" (live, in person) instead of Met? The catalog could tell them apart by a `Person` subtype, but there isn't one yet.

## Not in this plan

Ratings or stars (ranking covers order), reviews (a note does that), shared wish lists for gifting (plan 21 covers gifting marbles; gifting things is later), and marks on collections themselves (following covers that).
