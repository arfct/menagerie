# Rank as a sort, ranked by several people

_Plan 54. 2026-11-01. Phases 1 to 3 built 2026-11-02; phase 4 built 2026-11-04. Siblings: [07](07-implementation.md) step 10 (ranking by comparison, built), [04](04-entity-types.md) (the ranked kind), [15](15-typed-collections.md) (what a collection holds), [22](22-comments.md) (opinions from people on a shared collection). Amends 04 and 07: ranking becomes a layer any typed collection can carry, not a kind of collection._

_As built 2026-11-15 ([62](62-review-and-next-steps.md) decision 7b): Everyone's is offered only on a shared collection and only to people who can rank there (comment role or more); anyone else asking for it gets the owner's order. It is computed from the people who ranked in the collection, and the menu names how many._

## Summary

Ranking today is a kind of collection: one person, the owner, places each thing by this-or-that questions, and the order is stored on the membership row in place of the hand order. This plan makes **Rank** a sort order that any collection holding one type can use, stores each person's placement in their own rows so the hand order is never touched, takes three things from Beli (a first tier question, "too close to call", undo), and lets everyone who can comment on a collection rank it too. The page then sorts by **my** rank, the **owner's**, or **everyone's**, and the owner picks which one the collection opens with.

## Prior art: Beli

Beli ranks restaurants by comparison and is the reference for how it should feel. Read from press descriptions of the app, not from using it; the score bands below are as commonly reported and unverified.

| Beli does | Here |
|---|---|
| A first tap puts the place in one of three tiers: "I liked it!", "It was fine", "I didn't like it" | Taken: the tier question, with the type's own words (plans/25 has per-type verbs) |
| Comparisons only against places in the same tier, with binary search | Taken: tiers cut the questions and make a 7 mean the same thing across people |
| A 0 to 10 score with one decimal, from where the place lands; each tier owns a band | Taken: bands 6.7 to 10, 3.4 to 6.6, 0 to 3.3 (Proposed, matching the reported ones) |
| "Too tough", skip, and undo on each question | Taken: too close to call, skip, undo |
| Friends' average score on a place; a predicted score for places you haven't been to | Average taken (everyone's rank); prediction left out (see What would reopen it) |
| Separate lists for restaurants, bars, coffee, bakeries | Already ours: a ranking is scoped to one collection of one type |

What's already here and stays: answers are stored raw (`beats`), the order is derived from them, bounds follow answers transitively, and an insertion takes at most ceil(log2(n + 1)) questions (plans/07 exit test). Phase 4 replaced "questions move between unplaced things at random" with merge insertion's order (below).

## Decisions (Proposed)

1. **Rank is a sort.** `ItemSort` gains `rank`. It's offered on any collection whose items share one type, declared or inferred (plans/15); a mixed collection doesn't offer it, because a bike can't be compared with a recipe. Choosing it shows the compare card for whatever the viewer hasn't placed.
2. **Each person's placement is their own row.** A `rank` relation per person and thing: `from_id` the collection, `to_id` the thing, `author_id` the person, `position` and `attrs.tier`. Hand order stays on the member row, so switching between By hand and Rank never loses either. `beats` rows already carry `author_id`; bounds read only the ranker's own answers.
3. **The ranked kind folds into list.** A migration turns each `ranked` collection into a `list` with `default_sort: rank`, copies `member.position` into the owner's `rank` rows, and sets the member positions to the old rank order, so both sorts start where the page was. Create's "Ranked, by comparison" choice becomes a list with Rank as its sort. The Details checkbox (PR #193) becomes a plain sort choice and its one-way warning goes.
4. **Tiers first, unless the collection implies one.** Placing a thing starts with three buttons ("Liked it", "It was fine", "Didn't like it"), then compares only within that tier. A collection can imply a tier (`rank_tier`, set in Details as "When ranking, everything here was"): a list of favourites implies liked, and the first question is skipped. The first thing in a tier takes the band's middle; a score is the band interpolated by position within the tier. Settled 2026-11-02: collections that were ranked before tiers imply liked, and their placements are liked.
5. **Per-question controls.** **Too close** records a tie (`beats` with `attrs.tie`) and places the thing just next to the one it tied with, ending the search. **Undo** deletes the ranker's latest answer; because bounds come from stored answers, nothing else needs reverting. **Skip** stays per thing.
6. **Who ranks: comment role and up.** A ranking is an opinion like a comment and changes nothing anyone else sees until they choose to look at it. Viewers can't rank; an outsider who wants to can duplicate the list (Proposed; Open 3).
7. **Three rank sources.** In View settings, Rank takes **Mine**, **Owner's**, or **Everyone's**. Mine shows only when the viewer has ranked anything. The owner's Save view picks the collection's default source; until set it's Owner's, which is today's behaviour.
8. **Everyone's is a shrunk mean of scores.** Each person's tier-anchored score for a thing, averaged, pulled toward the collection's mean by a prior worth two people: `score = (2·m + Σs) / (2 + n)`, where `m` is the mean score over all rankings in the collection, `s` each person's score, and `n` how many ranked the thing. A thing one person scored 10 in a collection with mean 6 reads (12 + 10) / 3 = 7.3; a thing five people scored 9 reads (12 + 45) / 7 = 8.1, so it sorts higher. The row shows the score and how many people it's from.
9. **Rankings are seen by name.** Whoever can see the collection can see each person's ranking (a person picker beside Mine/Owner's/Everyone's), as with comments. Answers to single questions are never shown.
10. **No bell, no feed.** Ranking writes `compared` activity, which neither the bell nor the feed tells.

## Aggregation: the options

| Method | Uses | For | Against |
|---|---|---|---|
| Mean of positions (Borda) | Each person's order | Simple, no tiers needed | A person's top of a weak list counts as much as the top of a strong one |
| Shrunk mean of tier-anchored scores (Proposed) | Scores with tiers | Explainable on the row ("8.1 · 5 people"); tiers make scores comparable; one keen ranker can't top the list | Needs tiers; ignores which pairs were actually asked |
| Bradley–Terry over pooled answers | Every `beats` row from everyone | Uses each answer directly; copes with people ranking different subsets | Iterative fit, harder to explain, sparse answers give unstable middles |
| Elo over pooled answers | Answers in time order | Online, cheap | Depends on answer order; built for players whose strength changes |

Bradley–Terry is the alternative to measure against once there is overlap to test on (What would reopen it).

## Speed

The card loads the viewer's whole ranking once (`GET /collections/{id}/ranking`: placements by tier, what's unplaced, their answers, and the things) and runs the search on the device with the same code the server runs (`worker/src/ranking/core.ts`). A tap draws the next pair from memory, with its pictures loaded when the ranking arrived; the answer goes to the server behind the tap, in order, and the server replays it and slots things where the card did. The list below reorders once the taps pause. Measured locally: under 1 ms from tap to the next pair after the first two (2.8 and 9.3 ms), and 7 to 10 ms for the one load.

## API

| Call | Change |
|---|---|
| `GET /collections/{id}?sort=rank&rank=mine\|owner\|everyone\|<handle>` | Items in that order; each item carries `score` for the source, `my_score`, and `ranked_by` (count) |
| `GET /collections/{id}/ranking/next?entity_id=` | The viewer's own search; `{ ask: "tier" }` before the tier is known |
| `POST /collections/{id}/ranking/tier` `{ entity_id, tier }` | Sets the viewer's tier for a thing; moving tiers drops its old position |
| `POST /collections/{id}/ranking/compare` `{ winner, loser, tie? }` | Records the viewer's answer |
| `DELETE /collections/{id}/ranking/last` | Undoes the viewer's latest answer |
| `DELETE /collections/{id}/ranking/items/{entity_id}` | Rerank: takes the thing out of the viewer's ranking and forgets their answers about it, so it is asked again (the item menu's **Rerank**) |
| `GET /collections/{id}/ranking` | The viewer's whole ranking, for a client that runs the search itself |
| `default_sort` `rank_mine \| rank_owner \| rank_everyone` | The source the collection opens with (folded into the sort, in place of a `default_rank` field) |
| `rank_tier` on the collection | The tier rankings here take without asking |

Role: comment and up for the ranking calls; read for the sorts. MCP tools follow the spec, so an agent ranks for the person it acts for.

## Phases and exit tests

1. **Rank rows and rank as a sort.** `rank` relation, per-author bounds, `sort=rank` on any one-type collection, the ranked-kind migration. Exit: on a list collection, ranking leaves the hand order identical; after migration every former ranked collection lists in the same order as before, under both By hand and Rank.
2. **Tiers, too close, undo.** Exit: a thing's questions are all within its tier, at most ceil(log2(t + 1)) for a tier of t; scores fall in the tier's band; undo followed by `next` returns the question undone.
3. **Several people.** Comment-role ranking, the three sources, the person picker, the default source as a `default_sort`. Exit: two people rank five things in opposite orders; Mine differs per person, Owner's matches the owner, Everyone's matches the formula on a fixture to one decimal.
4. **Bulk placement.** With eight or more unplaced things, ask some unplaced-against-unplaced pairs, so transitive bounds place several things at once. Exit: over 20 seeded runs of 20 unplaced things into an empty ranking, the mean number of questions is lower than placing them one at a time.
   - Built 2026-11-04 as merge insertion (Ford and Johnson) out of the existing pieces. `stepFor` given the tier's unplaced things pairs a thing that hasn't lost with another that has won as many rounds, while the tier is empty and holds eight or more (`BULK`); `pickNext` orders the card: pairs, then the thing that won most rounds, fewest questions left first, a loser waiting until its winner is placed. Measured by the exit test (`worker/tests/ranking.test.ts`, seeds 1 to 20, Fisher–Yates truths): **61.50 questions on average against 63.60 one at a time** (log2(20!) is 61.08). A scratch sweep of 300 runs per case gave 15.44 against 15.69 for 8 things, 29.13 against 29.85 for 12, and 61.32 against 63.44 for 20.
   - Pairs are only asked into an empty tier: into a tier that already holds things they cost more than they save (12 things into a tier holding one: 33.89 questions with pairs against 33.58 without, 300 runs). A tier whose first thing comes from the tier question is placed at once, as before, so bulk applies to collections that imply a tier and to the first fill of a ranking; every other case still finishes one thing's search before starting the next.
   - The per-thing API (`next`, MCP) stays one at a time. An answer between two unplaced things places neither and returns `{ done: false }`, on the card and the server alike, and undo now unplaces everything placed since the undone answer, since the card can place things after it by bounds it closed. `pickNext` takes under 1 ms for 30 unplaced things and about 4 ms for 200 with 1,000 answers (Node, measured once).

## Open

1. Settled: things placed before tiers are liked, and their collections imply liked.
2. Tier words per type: "Liked it / It was fine / Didn't like it" for now, Beli's; books and films may want their own (plans/25's per-type words).
3. Rankings from viewers of public or link-shared collections: no (Proposed); duplicate the list to rank it.
4. Whether the owner can hide Everyone's on their collection: no (Proposed); the default source covers it.
5. Ties at the top of Everyone's: break by more rankers, then the owner's order (Proposed).

## What would reopen it

- Shared collections where people rank mostly different subsets, so the shrunk mean ranks things on one person's word: measure Bradley–Terry against it on real answers.
- Requests for a predicted score on a thing you haven't ranked (Beli shows one); that needs taste similarity between people and is a plan of its own.
- People wanting a ranking across collections ("all my coffee"), which would scope rank rows by type and category instead of by collection.
