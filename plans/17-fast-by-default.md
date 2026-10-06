# Fast by default: fewer trips, fewer calls, and a client that remembers

_Plan 17. 2026-10-05. Decided and built in the same change. Siblings: [02](02-technical.md) (storage and D1), [10](10-urls-layout-structure.md) (the item over its list), [15](15-typed-collections.md) (the summary fields that made lists heavier)._

## Summary

A page's time is database trips times distance, and the trips run one after another. The Worker runs in Seattle and D1 lives in western North America, so a trip costs tens of milliseconds. Measured on a seeded account with 8 collections, the collections list made 66 sequential trips and a collection page fanned out to about 120 trips across six API calls. This plan cuts the trips per endpoint to a small constant, removes calls the pages did not need, and adds a client cache, so that going back, going forward, and opening an item cost no server time at all.

## What the measurement found

`worker/tests/budget.test.ts` counts trips per endpoint through a wrapper around D1. A batch counts as one trip.

| Endpoint | Trips before | Why |
|---|---|---|
| `/collections` | 66 | Eight statements per collection: grants, type counts, members, each of four preview entities one by one, provenance |
| `/collections/{id}` | 17 | The items in a few statements, then the same eight for the summary |
| `/collections/{id}/activity` | 15 | The summary again, then one statement per actor and per target |
| `/me/saved` | 12 | The summary, plus a lookup of the Saved id before every status read |

The pages multiplied it. The collection page called the collection, its access list, its activity, every collection the viewer owns (for the Move and Add menus), and Saved. Opening an item called the entity, the viewer again, the status, and every collection again, to show which other collections held it.

## Decisions

1. **A summary is a batch, not a loop.** `summarize()` takes any number of collections and answers grants, type counts, the first four previews, provenance, covers, and owners in one D1 batch. Lists, the collection page, Saved, and activity all use it. Roles for others' collections run in parallel.
2. **Items are one wall-clock trip.** After the member rows, the entities, statuses, reactions, aliases, and adders load in parallel. A status read finds Saved inside its own statement.
3. **Activity loads when it opens.** The collection page no longer fetches activity on every view. The panel fetches the latest ten when someone opens it. Actors and targets load in one statement each.
4. **The item dialog shows what the list already has.** Opening an item renders the entity and status from the list it was opened from, with no server call. The "in your collections" cross-reference is gone. A direct visit to an item's address still loads it from the server.
5. **The client remembers pages.** A `clientLoader` on the main pages keeps the last answer per address. Returning to a page shows it at once, then refreshes it in the background if it is more than a few seconds old. Any write the app makes clears the whole cache, because writes are rare and their effects cascade across pages. _Superseded 2026-10-06 by [plan 23](23-tanstack-implementation.md): the router's loader cache and TanStack Query do this, and a write invalidates only what it changed._
6. **A budget keeps it fast.** The trip test asserts a ceiling per endpoint. A feature that needs more raises the ceiling in the same commit and says why.

## Not in this change

- **D1 read replication.** Replicas near the Worker would cut each trip to a few milliseconds. It needs the Sessions API and a bookmark cookie for read-your-writes. It is the next multiplier once trips are few.
- **A materialized `collection_stats` row.** With summaries batched, a list costs the same few trips at any length, so a derived row is not worth its write-path upkeep yet.
- **Caching across people.** Nothing signed-in is cached on the server. The client cache lives in one tab's memory and dies with it.

## Reopens when

An endpoint needs more than two dependent trips and the budget cannot express it. Someone sees stale data after another person's change for longer than a background refresh. Replication becomes the bottleneck worth its consistency work.
