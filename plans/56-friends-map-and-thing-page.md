# The friends map and a thing's page, on marks

_Plan 56. 2026-11-08. Proposed, not built. Brings back the two Ask tools [06](06-agents-and-mcp.md) named, which left the spec unbuilt on 2026-11-08 (PR #206). Siblings: [25](25-marks.md) (marks and their privacy), [48](48-friends-as-a-group.md) (whose marks you see), [54](54-ranking-as-a-sort.md) (rank per person, per collection), [17](17-fast-by-default.md) (the request budget)._

## Summary

Two read operations for agents, and later for the web:

- **`friends_map`**: the places the viewer's friends have marked, in a box or near a point, each with who marked it and how.
- **`thing_page`**: everything the viewer may see about one thing: their own marks and note, friends' marks, the collections they can open that hold it with each item's note, and each person's rank in those collections.

Both were in the spec from plan 06 until 2026-11-08, shaped by statuses (`been`, `want`, `recommend`, `own`), with no route behind them. This plan gives them mark-shaped schemas and a privacy rule taken from plan 25. It also drops two fields the old spec promised that no longer have a source: a friend's note on a thing, and a cross-collection friend score.

## What already exists

- `GET /entities/{id}/marks` (`getMarks`, `worker/src/entities/routes.ts`) answers the viewer's marks on one thing and `friends: [{ person, kinds }]`. It is built on `friendsSharingMarks` and `marksOnThing` (`worker/src/marks/store.ts`). It has no MCP tool.
- `GET /people/{handle}/overlap` answers the things the viewer and one friend have both marked.
- `friendsSharingMarks(viewer)` is the people whose marks the viewer may see. They are the people who added the viewer to Friends, who are not deleted, and whose `marks_visibility` is `friends` (plan 48). Each of their mark rows still counts only when its `visibility` is `inherit`.
- Places are `application/ld+json;Place`, mode `global` (`TYPES` in `worker/src/entities/types.ts`), so every place is one public record with `scope = ''`. Coordinates live only in the body, as `geo.latitude` and `geo.longitude` (`worker/src/resolvers/places.ts`). The entity table has no coordinate columns.
- A thing's own note (`annotate`) is a `note` relation from the person's Saved collection, always written with `visibility = 'me'` (`setPrivateNote`, `worker/src/collections/store.ts`). No route reads it back yet: `privateNote` has no caller.
- An item's note is `attrs.note` on its member row and is seen by whoever can see the collection.
- A rank is a `rank` relation from the collection to the thing, with `author_id` the ranker, `position`, and `attrs.tier`. A score is `scoreIn(tier, index, count)` within that person's tier in that collection (`worker/src/ranking/core.ts`).

## Decisions (Proposed)

1. **A mark never reveals a thing (plan 25, Privacy 1), so the map holds places only.** Places are global public records, so the map can show a friend's mark on any place without revealing anything. A mark on any other type stays where the thing is already visible. For a book that is its page or a collection the viewer can open, and `thing_page` covers that.
2. **The map reads marks, not Saved.** Rows are `relation` marks from the people `friendsSharingMarks` returns, with `visibility = 'inherit'`, joined to `entity` on `to_id`. The entity must be a live `Place` with `scope = ''`. `include_me` (default true) adds the viewer's own marks, the private ones included.
3. **Coordinates are filtered in SQL from the body.** `CAST(json_extract(e.body, '$.geo.latitude') AS REAL)` and the longitude, compared against the box. A box whose west edge is east of its east edge crosses the antimeridian and splits into two longitude ranges. `near` with `radius_m` becomes the enclosing box in SQL, then an exact distance check in the Worker (`distanceM`, today private to `places.ts`, moves to a shared module). No index serves the coordinates. The rows scanned are the friends' marks found through `relation_from`, not every place. A body kept in R2 (`body IS NULL`) has no coordinates to read and is left out. Bodies go to R2 above 65,536 bytes (`BODY_THRESHOLD_BYTES` in `worker/wrangler.jsonc`). Place bodies have not been measured against that.
4. **The map answers marks, not notes.** Each saver comes back as `{ person, marks }`. The old `note` per saver goes. A thing's own note is private by construction (`visibility = 'me'`), and an item's note belongs to a collection, which `thing_page` shows with its collection.
5. **`thing_page` replaces `place_page` and serves every type.** The path stays `GET /entities/{id}/page` (`entityPage`). The tool is `thing_page`: the product says "thing", and the page is not about places. It answers 404 when `canSeeEntity` fails, as `getMarks` does.
6. **The page lists collections the viewer can open, with their item's note.** These are the collections that hold the thing (`member` rows to it), live, not `saved` unless it is the viewer's own Saved, and with a role for the viewer (`collectionRole`). Each comes back as `{ collection: summary, item_id, note, added_by }`. A friend's note reaches the viewer this way, under the same rule that shows it on the collection page. The page shows the first 25 such collections, the same cap `visibleThroughCollection` reads, and says when there are more.
7. **Ranks are per collection and per person, never averaged across collections.** For each listed collection, every `rank` row on the thing whose author the viewer may see comes back as `{ collection_id, person, tier, score }`, with `score` from `scoreIn`. Plan 54 decision 9 already shows each person's ranking to whoever can see the collection. The old `friend_score` goes. A ranking is scoped to one collection of one type (plan 54), so a mean across a person's "Coffee" and "Brunch" lists measures nothing. Everyone's score within one collection stays on `get_collection` with `sort=rank_everyone`.
8. **Marks on the page are `getMarks`'s.** `mine` is the viewer's marks plus their own note. `friends` is `[{ person, kinds }]` exactly as `getMarks` answers it. `getMarks` stays as it is: the item dialog and `set_marks` use it.
9. **Comments stay out of the page.** They belong to items in collections (plan 22). The page gives each collection's `item_id`, and `list_comments` with that id reads them.
10. **Both are `read`, both are tools, both are agent-first.** No web view is part of this plan. The map's natural home on the web is the `many` map renderer over a synthetic collection, which this plan leaves for later.

## API

```yaml
/friends/map:
  get:
    operationId: friendsMap
    x-mcp-tool: friends_map
    x-scope: read
    parameters:
      bbox: "west,south,east,north"      # one of bbox or near is required
      near: "lat,lng"
      radius_m: integer 50..50000, default 2000
      friend: Handle                      # one friend only
      mark: MarkKind                      # want, done, own, like
      include_me: boolean, default true
      limit: integer 1..200, default 100
    200:
      items: [{ entity: Entity, savers: [{ person: Person, marks: [MarkKind] }] }]
      truncated: boolean                  # more places matched than limit
/entities/{id}/page:
  get:
    operationId: entityPage
    x-mcp-tool: thing_page
    x-scope: read
    200:
      entity: Entity
      mine: { marks: Marks, note: string | null }
      friends: [{ person: Person, kinds: [MarkKind] }]
      collections: [{ collection: CollectionSummary, item_id: Id, note: string | null, added_by: Person | null }]
      more_collections: boolean
      ranks: [{ collection_id: Id, person: Person, tier: liked | fine | disliked, score: number }]
```

The map orders items by how many savers each has, then by the newest mark. Both orders come from the rows already read.

## The budget

Plan 17 counts rounds and trips per read (`worker/tests/budget.test.ts`).

- `friends_map`: the friends (one social read), then the marked places in one batch of statements (one per 90 savers), then the people and the entities' serialization together. Each step waits on the one before, so the shape is three rounds. The exact counts go into the budget test when the route is built.
- `thing_page`: the entity and the visibility check, then in parallel `getMarks`'s reads, the private note, and the member rows. Then the collections' roles, which run in parallel as the feed runs them. Then the rank rows and the people for every listed collection, in one batch. Its counts also go into the budget test when built.

## Steps

1. **Spec.** The two operations as above, with `MarkKind` replacing `Status`. `REQUIRED_TOOLS` in `worker/tests/spec.test.ts` names `friends_map` and `thing_page` again. The test that every tool has a served route then fails until step 2 and step 3 land, which is its job.
2. **`friends_map`.** Mounted at `/friends` in `worker/src/api/index.ts`. Tests cover:
   - a box, a point with a radius, and a box across the antimeridian;
   - a friend's private mark and a friend whose `marks_visibility` is `me`, both absent;
   - someone the viewer added but who did not add the viewer, absent;
   - `include_me`, `friend`, `mark`, and `limit` with `truncated`.
3. **`thing_page`.** In `worker/src/entities/routes.ts`. Tests cover:
   - 404 for a thing the viewer cannot see;
   - a friend's shared collection holding the thing, with its item note;
   - another person's Saved, never listed;
   - ranks from two people in one collection, with scores matching `scoreIn`;
   - the viewer's note, shown only to the viewer.
4. **Budget.** Both reads join `budget.test.ts`.
5. **Agents.** `plan_trip` (`worker/src/mcp/prompts.ts`) goes back to `friends_map` for the city and `thing_page` for the shortlist. The skill's Ask line, the ChatGPT test case, and plan 06's Ask list follow.

## Not in this plan

- A web friends map.
- Places of other types: an `Event` with a location, or a `Route`.
- A coordinate index.
- Predicted scores for things the viewer has not ranked (plan 54 left those out).
- Comments inline on the page.

## Reopens when

- **The map's scan is slow for a person with many friends.** Then add `lat` and `lng` columns to `entity`, written on store for places, with an index. The query keeps its shape.
- **Another type carries coordinates and is a public record.** Decision 1 then widens from `Place` to that type.
- **Someone asks for a mean across collections.** Decision 7 holds until a single score across lists has a definition that plan 54's tiers support.
