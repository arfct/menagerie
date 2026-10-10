# Same-name places: telling branches apart

_Plan 32. 2026-10-10. Built. Takes up what [06](06-agents-and-mcp.md) filed from the agent's week of imports (#108): same-name places are where imports go wrong quietly. Siblings: [02](02-technical.md) (Resolvers), [06](06-agents-and-mcp.md) (per-input `results`, `same_as`), [18](18-type-catalog.md) (a place's identifiers)._

## Summary

A name alone can be two places. Chun Yang Tea in Tribeca and in Sunset Park, the two Win Sons, Diner and Diner 24: in one import two list entries for two branches of one bakery resolved to the same place and collapsed into one item. The agent-feedback work (plan 06, 2026-10-10) made the collapse visible, with `add_items` reporting the second as a `duplicate` of the first; it did not stop the first from being wrong. Until now the places resolver gave the first hit of a text search 0.95 when its name matched exactly, and `add_items` stored anything at 0.9 or above whose runner-up trailed by 0.1, so a name that matched two branches was stored as whichever Google ranked first, without a word.

The rule now: **a name that matches several places is never stored from the name alone.** The resolver marks every hit that shares a display name with `same_name` (how many) and holds all of them at 0.6, under the auto-add line, so `add_items` hands them back as `unresolved` choices and `resolve_entity` shows them as what they are. What the caller has apart from the name goes into the search and settles it: a street address (`hint.address`, which a Takeout row has) that matches one branch's own, or a point (`hint.near`) that is clearly nearer one branch than the next. A neighborhood (`hint.neighborhood`) goes into the search too, which is usually enough for Google to return the right branch alone; when it still returns both, they are still a choice. An import of a list with same-name places therefore resolves each row to its own branch given a locality, or asks, and never merges two branches without saying so.

## Decisions

- **Mark, don't drop.** Every hit that shares its name stays in the candidates, with `same_name: N` on each, so an agent or the Add composer can show the branches by address and let the person pick. Dropping the siblings would make the first look sure again. (Owner's issue, 2026-10-10.)
- **One confidence for the whole group.** Same-name hits are capped at `SAME_NAME_CONFIDENCE`, 0.6, whatever their rank, rather than spaced out below 0.9. Spacing them (0.6, 0.5, 0.4) would read as a preference, and there is none; the runner-up rule in `settleItem` would still ask, but the number would lie.
- **The locality is verified, not trusted.** Putting the address into the text query biases Google toward the right branch; it does not stop Google from returning both. So the address a caller gives is also checked against each hit's `formattedAddress`: a street number in the hint must appear, with a word of the street; a hint without a number ("Brooklyn, NY") must appear whole, which two branches in one borough both satisfy, so neither is singled out. The branch that matches alone gets 0.95; its siblings stay at 0.6; `add_items` stores it.
- **A point picks a branch only when it is clearly nearest.** `near` is a bias radius of 2 km in the search. Two branches 10 km apart are settled by any point; two a block apart (the Win Sons are across one street) are settled by no point an agent is likely to have, so the nearest branch is chosen only when it is at least 1 km nearer than the next. Closer than that the point stays a bias and the branches stay a choice.
- **A neighborhood goes into the query and nowhere else.** Google's formatted addresses rarely name a neighborhood ("159 Graham Ave, Brooklyn" says nothing of Williamsburg), so there is nothing to check it against. The query "Win Son, Sunset Park" does the work; when the search still returns both branches the group rule holds.
- **Being stored is not being right.** `resolveHint` raised any resolver hit that was already stored under one of its aliases to 0.95, since the alias proves the identity. For a same-name hit that proved the wrong thing: one friend's Win Son would have become everyone's Win Son. A same-name hit keeps its lowered confidence when it matches a stored row, and carries `same_name` through, so a stored branch is a choice like the others.
- **`hint.address` and `hint.neighborhood` are places-only, and sniff the type.** A hint carrying either resolves as a Place when no subtype is given, as `near` already did. Other resolvers ignore them.
- **No change to `settleItem`.** `AUTO_ADD_CONFIDENCE` (0.9) and the runner-up rule already say what to do with a 0.6; the resolver's job was to stop lying to them.

## API and tools

- `resolveEntity.hint` gains `address` (500 chars) and `neighborhood` (200 chars); `near` is described as a bias that picks a branch only when clearly nearest. `ItemInput.resolve.hint` takes the same fields.
- `Candidate.same_name`: an integer, 2 or more, on each candidate that shares its display name with others.
- The `resolve_entity` and `add_items` descriptions say what `same_name` means and which hint settles it; the agent skill's import step says to pass the row's address and otherwise ask.

## Steps

1. `rankPlaces` in `worker/src/resolvers/places.ts`: group hits by display name, mark and cap the groups, single out a branch by address or point; `addressMatches` and the distance rule beside it. The query carries the locality.
2. `resolveHint`: a same-name hit that matches a stored row keeps its confidence and its mark.
3. Spec, generated types and tools, the agent skill.
4. Tests in `worker/tests/same-name-places.test.ts`: the ranking rules as units, and `add_items` through the API against a stubbed Places API: two same-name places from the name alone adds neither and offers both; each row with its address resolves to its own branch, and the search carried the address; a neighborhood goes into the search; a stored branch is still a choice; `resolve_entity` carries `same_name`.

## Not in this plan

Importing a Google Maps shared list (#107) and place photos (#106). A resolver for the title search over stored entities (step 3 of `resolveHint`) already asks when two stored places share a title, by the runner-up rule. The Add composer's choice list shows candidates by subtitle (the address) as before; a visible "2 places share this name" line in the web app is a later touch.

## What the build settled

- **`fetchMock` is gone from `@cloudflare/vitest-pool-workers` 0.22**, so the API-level tests stub `globalThis.fetch` with `vi.stubGlobal` and restore it after each test; the Worker under test runs in the same isolate as the test file, so the stub is what `resolveHint` calls when no `fetcher` is given.
- **The sabotage run bit.** With the resolver reverted and the tests kept, `add_items` stored one of the two Win Sons from the name alone in both API tests (`added` had one item where the test expects none), which is the collapse the issue describes.
- **Storage persists across tests in one file**, so a place stored by an earlier test comes back from `resolveHint` as the stored row, without `entity_input`; the stored-branch test builds its entity from `candidateFromPlace` and accepts 200 or 201.
- **`toMatchObject` with an `undefined` value** does not mean "absent"; the test that checks a lone-name hit carries no `same_name` asserts the field directly.
