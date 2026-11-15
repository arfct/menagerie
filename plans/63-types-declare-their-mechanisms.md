# Types declare their mechanisms, and one tool set for every type

_Plan 63. 2026-11-15. Proposed. Plan [62](62-review-and-next-steps.md)'s phase 3, written out: items 3.1 to 3.4 under the owner's decisions 1 (platform first: make plan 58's rule true) and 2 (every tool visible, as a focused set that works for any collection or entity type; type-specific tools on request). Read against the code at 629cd78. Siblings: [58](58-public-people-and-credits.md) (the rule and the general pieces), [59](59-dreamcast.md) (Dream Cast, shown as Recast), [60](60-recast-pictures-and-hearts.md) (its people as records), [61](61-hearts.md) (parts that can be hearted), [18](18-type-catalog.md) (the catalog), [42](42-every-type-in-the-gallery.md) (the shape of a type), [43](43-vocabulary.md) (`get_type_schema`), [06](06-agents-and-mcp.md) (the agent surface)._

## Summary

Plan 58 set the rule that a new type built on its pieces needs no Worker or app code. Recast, the first such type, broke it: Recast-specific code sits in 12 non-test files under `worker/src` and `worker/app` (10 with code, 2 with comments only), and the type also needs its own `TYPES` line, so no second type can be built from the catalog and a renderer alone. This plan names every one of those pieces, turns each into a field a type declares in its catalog entry, and gives the order of the pull requests that move them, ending with a second made-from type that touches only `spec/` and `renderers/`.

It also sets the agent surface decision 2 asks for. The 84 MCP tools become 39: 17 kept as they are, 59 merged into 21 tools named by noun, 1 new (`type_tool`), and 6 deprecated aliases deleted. Every one of the 39 works for any collection or entity type and is listed to every agent. The 2 tools that only make sense for some types (`credits`, `lookup`) leave the default list: `get_type_schema` offers them for the types they serve, and `type_tool` calls them for such a type only.

Loop step (plan 62, decision 3): none directly. It is the platform work decision 1 put before the people test; the smaller tool list makes each step cheaper for an agent.

## Settled

- **Platform first** (plan 62, owner's decision 1). Phase 3 comes before the people test.
- **Every tool visible, generic over types; type-specific tools on request** (plan 62, owner's decision 2). Not taken: a hidden default set.
- **Plan 58's rule stands as written:** a type built on the platform's pieces is vocabulary terms, a catalog entry, and a renderer module. This plan removes the `TYPES` line from that list (decision 2 below), so the whole type is in `spec/` and `renderers/`.
- **Already declared and generic:** `from` (plan 58, decision 5), `parts` (plan 61, decision 3), `shape.notes` and `example` (plan 59, Built), the registry's `titled` and `bare` flags, and `made_by` for personal things (by scope, not by type). This plan keeps them and adds the rest.

## Inventory: what is Recast-specific today

Found with `grep -rn -E 'dreamcast|recast|DreamCast|Recast|FILL_TYPES|dream-cast' worker/src worker/app renderers spec`, tests left out, at 629cd78. Two rows (14, 15) are gaps the grep cannot find because the code is absent or names a read rather than the type.

| # | File:line | What it does | The mechanism it becomes | Who else could use it |
| --- | --- | --- | --- | --- |
| 1 | `worker/src/entities/types.ts:76` | The `TYPES` line: DreamCast is stored per person (`mode: personal`), not a public record | `storage` in the catalog entry; `TYPES` reads JSON-LD subtypes from the catalog | Every JSON-LD type (Contact, Person, Typeface, Route); plan 18 left the mode in the registry as a known gap |
| 2 | `worker/src/entities/fill.ts:15-19` | `FILL_TYPES = {DreamCast}`; the id patterns for people and works; `WORK_TYPES = {Movie, TVSeries}` | `fill.pictures`: the classes whose nested nodes get a missing picture from their id; patterns come from each class's `identity` | Any body that names people or works by id: a setlist, a reading list, a filmography pick |
| 3 | `worker/src/entities/fill.ts:114-126` | `fillImages` reads `root.about.url` and stores the page's preview image as the poster | `fill.pictureFromUrl`: classes whose nested node with a `url` and no `image` takes the page's preview image | Any made type whose source has a page: a day plan's places, a setlist's album |
| 4 | `worker/src/entities/store.ts:181-182` | `putEntity` runs the fill when the subtype is in `FILL_TYPES` | `putEntity` runs it when the resolved entry declares `fill` | As 2 |
| 5 | `worker/src/entities/recast-people.ts:15-18, 62-79, 82` | `namedPeople` walks fixed paths (`roles[].originalActor`, `roles[].actor`, `about.director`); `workRef` reads `about`; `RECORD_SUBTYPES = [Person, Movie, TVSeries]` | `records.make` (classes whose nodes with an id become shared records on save, found at any depth) and `records.read` (classes read back for drawing) | Any type naming public people or works; a day plan naming places |
| 6 | `worker/src/entities/recast-people.ts:147-148, 200-201` | `savePeople` and `peopleOf` return nothing unless the subtype is DreamCast | The same functions, generic (`saveRecords`, `recordsOf`), gated on the entry's `records` | As 5 |
| 7 | `worker/src/entities/routes.ts:3, 119, 177-181` | Calls `savePeople` after `POST /entities`; serves `GET /entities/{id}/people` | `saveRecords` after any save; `GET /entities/{id}/records` for any type with `records.read` | As 5 |
| 8 | `worker/src/collections/routes.ts:15, 418, 441, 574` | Calls `savePeople` at the add-by-entity, add-by-resolved-input, and replace-entity sites | The same generic `saveRecords` hook | As 5 |
| 9 | `worker/src/entities/backfill-recast-people.ts:17, 24-28, 42`; `worker/src/admin/routes.ts:5, 56-62`; `worker/scripts/backfill-recast-people.mjs` | A backfill over DreamCast bodies; the SQL names the subtype and Recast's JSON paths | `POST /admin/backfill/records?type=<Class>`, over any type that declares `records`, the paths read from the declaration | Any type that gains `records` after things of it exist |
| 10 | `worker/app/components/Renderer.tsx:142, 152, 259-263` | Fetches `/people` only when `entity.subtype === "DreamCast"` in `one` and `preview` | The host passes `params.records` when the type's entry declares `records.read` | Every renderer of a type with `records` |
| 11 | `worker/src/mcp/server.ts:99` | The `initialize` instructions carry Recast's recipe (find the film, store it, read credits, write the body) | `howto` in the catalog entry, returned by `get_type_schema` | Any type whose write takes several calls |
| 12 | `spec/openapi.yaml:792` | `create_entity`'s description names Recast | The same `howto`; the description says only "call `get_type_schema` first" | All types |
| 13 | `spec/openapi.yaml:909-913`, `1933`, `3365`, `3380`, `3405` | The `/people` operation's summary; Recast as the example of a part, of `made_by`, of `parts` | `getEntityRecords`; descriptions say "a part the type's catalog entry names" | All types with `records`, `parts`, or personal storage |
| 14 | `worker/app/lib/madeFrom.ts:20, 55-58` (not matched: names the read, not the type) | `from.with` knows one read, `credits`, by a fixed path | `from.with` names type-specific tools; the host finds each one's route in `spec/generated/operations.json` | A type made from a Person (needs a filmography read), from an album (a track list); plan 58's own "Reopens when" |
| 15 | `worker/src/entities/routes.ts:393-415`; `renderers/src/dream-cast.js` `toText` (not matched: an absence) | `export` answers `link`, `json`, `native`; Recast's text export is unreachable (plan 59, gap 1; drift F:38) | `export: ["text"]` in the entry, and the type's `toText` in a DOM-free module the Worker imports | Recipe, Palette, Prompt, every made type |
| 16 | `worker/src/collections/serialize.ts:42, 330, 353`; `worker/app/components/CollectionPage.tsx:343`; `worker/app/components/Renderer.tsx:42`; `spec/catalog/index.js:108`; `spec/catalog/parts.js:6`; `spec/catalog/index.d.ts:49`; `renderers/src/index.d.ts:59` | Comments only; the code is already generic (`parts`, `made_by` by scope, `params.maker`) | No change in kind: comments reworded to name the mechanism | Already shared |
| 17 | `spec/catalog/types.json` (DreamCast, Recast); `spec/vocab/types.json`, `context.json`; `renderers/renderers.json:59-70`; `renderers/src/dream-cast.js`; `renderers/src/index.js:23`; `spec/generated/*` | The type's own declaration, vocabulary, registry line, and module | Stays: this is what a type is | Not applicable |

After the steps below, `grep -rn -i -E 'dreamcast|recast|FILL_TYPES' worker/src worker/app worker/scripts` prints nothing: every remaining mention is in rows 17's files.

## The type declaration

A type gets each mechanism by adding a field to its entry in `spec/catalog/types.json`; generic code in the Worker and the app reads the resolved entry (`resolveType`) and never compares a subtype to a name. Fields already built are marked so. Recast's entry, after this plan, with its existing label, card, display, marks, shape, and example left out:

```json
"DreamCast": {
  "parent": "CreativeWork",
  "key": "dream-cast",
  "storage": { "mode": "personal", "publicRecord": false },
  "from": { "classes": ["Movie", "TVSeries"], "with": ["credits"] },
  "parts": { "path": "roles", "key": ["characterName", "actor"], "needs": ["actor"] },
  "fill": { "pictures": ["Person", "Movie", "TVSeries"], "pictureFromUrl": ["Movie", "TVSeries"] },
  "records": { "make": ["Person"], "read": ["Person", "Movie", "TVSeries"], "max": 80 },
  "export": ["text"],
  "tools": ["lookup"],
  "howto": "Find the work with lookup or resolve_entity and store it; read its credits; write the body with each role's original actor and, to recast it, a new one by id."
}
```

| Field | Mechanism | What generic code does with it |
| --- | --- | --- |
| `storage` (new) | Storage mode | `{ mode: "global" \| "global_override" \| "personal", publicRecord }`. `TYPES` keeps rows for non-JSON-LD media types; a JSON-LD subtype's row is built from its entry, inherited like any field. An entry with neither gets today's fallback. |
| `from` (built) | Made from things | `classes` puts "New <label>" on things of those classes. `with` now names type-specific tools (below) that take one entity id; the host runs each on the source and passes the answers in `params.from`, keyed by tool name. `credits` stays the one in use. |
| `parts` (built) | Parts that can be hearted | Unchanged (plan 61): the array, the key fields, the fields a part needs. The serializer, the count query, and `params.parts` already read it. |
| `fill` (new) | Fill rules on save | `pictures`: nested nodes of these classes (by `isA`) that carry an id in one of the class's `identity` schemes or `wikidata:` and no `image` get the shared record's picture, else Wikidata's and Wikipedia's (plan 58 decision 7, as built). `pictureFromUrl`: nested nodes of these classes with a `url` and no `image` take the page's preview image. Budgets (one batched read each, 10 IMDb searches) stay as built. |
| `records` (new) | The people route, generalized | `make`: nodes of these classes with an id become the shared record for that id on save, inside the request under the built budget (`max` per save, 6 s), pictures offered with origin `data`. `read`: classes whose records `GET /entities/{id}/records` returns, keyed by the id as the body writes it, and the host passes to the renderer as `params.records` in `one` and `preview`. |
| `export` (new) | Text export | Formats beyond `link`, `json`, `native` the type answers; `text` is the one defined. The code is `toText(body)` in `renderers/src/<module>.text.js` (no DOM), named by the registry line's `"text"` field; the build writes `renderers/src/texts.js`, the map the Worker imports. A spec test fails when an entry declares `text` and its registry line has none, or the reverse. |
| renderer hooks (built in part) | What the host gives a renderer | Derived from the entry, never from the subtype: `params.from` (from `from`), `params.parts` (from `parts`), `params.records` (from `records.read`; was `params.people`), `params.maker` (personal storage). The registry keeps the drawing flags `titled` and `bare`. |
| `tools` (new) | Its own tools | Names of type-specific tools offered with this type beyond those it gets by class (below). Recast names `lookup`, which its editor and its agents use to find people. |
| `howto` (new) | How to write one | One paragraph, returned by `get_type_schema` beside `shape.notes`, for types whose write takes several calls. Replaces type recipes in the server's instructions and tool descriptions. |

The catalog's validator checks each new field: classes exist in the catalog or its parents table, `parts.path` and `records` classes are named in `shape`, `with` and `tools` name type-specific tools that exist, `storage.mode` is one of the three.

A type cannot declare new code. A mechanism a second type needs and no field expresses is platform work, built generic, with a field, and named in this plan's list; that is what plan 58's "Reopens when" already says for `from.with`.

## The core tool set

From `spec/generated/tools.json` at 629cd78: 84 tools, 103,617 characters. Fates: **keep** (unchanged), **merge** into a tool named by noun, **type** (type-specific, leaves the default list), **delete** (an alias past its release).

How a merge works: every operation stays in the API for the app; in the spec, the operations of one noun share `x-mcp-tool: <noun>` and each carries `x-mcp-action: <verb>`, one of them `x-mcp-default: true`. The build writes one tool whose input is `action` (an enum of the verbs, defaulting to the marked one) plus the union of the operations' properties, each action's required properties stated in the description; the server validates the arguments against the chosen operation's own schema. Scope is per action, from each operation's `x-scope`: `tools/list` shows the tool when the token holds the scope of any action, with the `action` enum cut to the ones it may call.

The shapes assume phase 1 has landed: no `confirm` or `requestState` anywhere, and revoking all access is not in the MCP (plan 62, decision 4).

| # | Tool today | Operation | Fate | Into |
| --- | --- | --- | --- | --- |
| 1 | `get_me` | getMe | merge | `me` (get) |
| 2 | `update_profile` | updateProfile | merge | `me` (update) |
| 3 | `list_types` | listTypeCatalog | keep | |
| 4 | `get_type_schema` | getTypeSchema | keep | gains `tools` |
| 5 | `get_saved` | getSaved | merge | `get_collection` (saved) |
| 6 | `feed` | feed | keep | |
| 7 | `notifications` | notifications | merge | `notifications` (list) |
| 8 | `mark_notifications_read` | markNotificationsRead | merge | `notifications` (read) |
| 9 | `list_friends` | listFriends | merge | `friends` (list) |
| 10 | `invite_friend` | inviteFriend | merge | `friends` (invite) |
| 11 | `resolve_entity` | resolveEntity | keep | |
| 12 | `create_entity` | createEntity | keep | |
| 13 | `search_entities` | searchEntities | keep | |
| 14 | `get_entity` | getEntity | keep | |
| 15 | `list_anchors` | listAnchors | merge | `anchors` (list) |
| 16 | `add_anchor` | addAnchor | merge | `anchors` (add) |
| 17 | `remove_anchor` | removeAnchor | merge | `anchors` (remove) |
| 18 | `credits` | getCredits | type | creative works with a Wikidata class |
| 19 | `lookup` | lookupRecords | type | classes with a Wikidata class list |
| 20 | `export_entity` | exportEntity | keep | gains `text` where declared |
| 21 | `mark_things` | markThings | merge | `set_marks` (many) |
| 22 | `set_marks` | setMarks | merge | `set_marks` (one) |
| 23 | `set_status` | setStatus | delete | alias of `set_marks` (plan 25) |
| 24 | `annotate` | annotate | keep | |
| 25 | `list_collections` | listCollections | keep | |
| 26 | `create_collection` | createCollection | merge | `create_collection` (create) |
| 27 | `get_collection` | getCollection | merge | `get_collection` (get) |
| 28 | `update_collection` | updateCollection | keep | |
| 29 | `delete_collection` | deleteCollection | keep | to Recently deleted (item 2.7) |
| 30 | `add_items` | addItems | keep | |
| 31 | `move_items` | moveItems | merge | `move_items` (move) |
| 32 | `copy_items` | copyItems | merge | `move_items` (copy) |
| 33 | `remove_items` | removeItems | merge | `remove_items` (many) |
| 34 | `update_items` | updateItems | merge | `update_items` (many) |
| 35 | `update_item` | updateItem | merge | `update_items` (one) |
| 36 | `remove_item` | removeItem | merge | `remove_items` (one) |
| 37 | `replace_item_entity` | replaceItemEntity | merge | `update_items` (replace) |
| 38 | `reorder` | reorder | merge | `set_order` (move) |
| 39 | `set_order` | setOrder | merge | `set_order` (many) |
| 40 | `duplicate_collection` | duplicateCollection | merge | `create_collection` (duplicate) |
| 41 | `follow_collection` | followCollection | merge | `follow_collection` (follow) |
| 42 | `unfollow_collection` | unfollowCollection | merge | `follow_collection` (unfollow) |
| 43 | `export_collection` | exportCollection | keep | |
| 44 | `collection_activity` | collectionActivity | keep | |
| 45 | `next_comparison` | nextComparison | merge | `rank` (next) |
| 46 | `rank_tier` | rankTier | merge | `rank` (tier) |
| 47 | `compare` | compare | merge | `rank` (compare) |
| 48 | `rerank` | rerank | merge | `rank` (rerank) |
| 49 | `undo_comparison` | undoComparison | merge | `rank` (undo) |
| 50 | `comment` | comment | merge | `comments` (add) |
| 51 | `edit_comment` | editComment | merge | `comments` (edit) |
| 52 | `delete_comment` | deleteComment | merge | `comments` (delete) |
| 53 | `like_comment` | likeComment | delete | alias of `heart` (plan 61) |
| 54 | `unlike_comment` | unlikeComment | delete | alias of `heart` remove |
| 55 | `list_comments` | listComments | merge | `comments` (list) |
| 56 | `like_item` | likeItem | delete | alias of `heart` |
| 57 | `unlike_item` | unlikeItem | delete | alias of `heart` remove |
| 58 | `heart` | heart | merge | `heart` (add) |
| 59 | `unheart` | unheart | merge | `heart` (remove) |
| 60 | `react` | react | delete | alias of `heart` with an emoji |
| 61 | `get_acl` | getAcl | merge | `access` (get) |
| 62 | `grant` | grant | merge | `access` (grant) |
| 63 | `revoke` | revoke | merge | `access` (revoke), one grant only |
| 64 | `create_link` | createLink | merge | `links` (view) |
| 65 | `revoke_link` | revokeLink | merge | `links` (revoke) |
| 66 | `create_friend_link` | createFriendLink | merge | `friends` (link) |
| 67 | `invite` | invite | merge | `access` (invite) |
| 68 | `create_invite_link` | createInviteLink | merge | `links` (invite) |
| 69 | `request_access` | requestAccess | merge | `access_requests` (ask) |
| 70 | `resolve_access_request` | resolveAccessRequest | merge | `access_requests` (answer) |
| 71 | `search_people` | searchPeople | merge | `people` (search) |
| 72 | `get_person` | getPerson | merge | `people` (get) |
| 73 | `add_friend` | addFriend | merge | `friends` (add) |
| 74 | `remove_friend` | removeFriend | merge | `friends` (remove) |
| 75 | `block` | block | merge | `block` (block) |
| 76 | `unblock` | unblock | merge | `block` (unblock) |
| 77 | `overlap` | overlap | keep | |
| 78 | `list_groups` | listGroups | merge | `groups` (list) |
| 79 | `create_group` | createGroup | merge | `groups` (create) |
| 80 | `get_group` | getGroup | merge | `groups` (get) |
| 81 | `delete_group` | deleteGroup | merge | `groups` (delete) |
| 82 | `add_to_group` | addToGroup | merge | `groups` (add) |
| 83 | `remove_from_group` | removeFromGroup | merge | `groups` (remove) |
| 84 | `report` | report | keep | |

Counts: 17 keep, 59 merge into 21 tools, 2 type, 6 delete (84). After: 39 listed tools (17 kept, 21 merged, `type_tool`), and 2 type-specific tools off the list. Room under plan 62's proposed budget of 40 holds `restore` from Recently deleted (item 2.7).

The merged tools and the new one (the default action first; arguments as in the operations they come from):

| Tool | Arguments |
| --- | --- |
| `me` | `{ action?: "get" \| "update", handle?, display_name?, avatar?, bio?, marks_visibility?, collections_sort?, default_visibility?, share_emails? }` |
| `notifications` | `{ action?: "list" \| "read", unread?, attention?, cursor?, ids? }` |
| `friends` | `{ action?: "list" \| "add" \| "remove" \| "invite" \| "link", handle?, email?, regenerate? }` |
| `people` | `{ action?: "search" \| "get", q?, handle? }` |
| `block` | `{ action?: "block" \| "unblock", handle }` |
| `groups` | `{ action?: "list" \| "get" \| "create" \| "delete" \| "add" \| "remove", id?, name?, members_can_add?, members?, handle? }` |
| `anchors` | `{ action?: "list" \| "add" \| "remove", id, url? }` |
| `set_marks` | `{ action?: "many" \| "one", entity_ids?, id?, want?, done?, own?, private?, from_item_id? }` (`one` takes `id` and `from_item_id`) |
| `create_collection` | `{ action?: "create" \| "duplicate", id?, title?, ...createCollection's fields }` |
| `get_collection` | `{ action?: "get" \| "saved", id?, cursor?, sort?, ranker?, tag?, token?, type?, mark?, status?, limit? }` |
| `follow_collection` | `{ action?: "follow" \| "unfollow", id }` |
| `move_items` | `{ action?: "move" \| "copy", id, item_ids, to, section?, after? }` |
| `remove_items` | `{ action?: "many" \| "one", id, item_ids?, item_id? }` |
| `update_items` | `{ action?: "many" \| "one" \| "replace", id, item_ids?, item_id?, note?, tags?, add_tags?, remove_tags?, source?, image?, section?, cover?, entity? }` |
| `set_order` | `{ action?: "many" \| "move", id, item_ids?, item_id?, after?, section? }` |
| `rank` | `{ action?: "next" \| "tier" \| "compare" \| "rerank" \| "undo", id, entity_id?, tier?, winner?, loser?, tie? }` |
| `comments` | `{ action?: "list" \| "add" \| "edit" \| "delete", id?, item_id?, token?, target_kind?, target_id?, body?, parent_id? }` |
| `heart` | `{ action?: "add" \| "remove", collection, target, part?, emoji? }` |
| `access` | `{ action?: "get" \| "grant" \| "revoke" \| "invite", id, principal_kind?, principal_id?, role?, email? }` |
| `links` | `{ action?: "view" \| "invite" \| "revoke", id, role?, regenerate? }` |
| `access_requests` | `{ action?: "ask" \| "answer", id, role?, token?, request_id?, decision? }` |
| `type_tool` (new) | `{ type, tool, arguments }`: calls a type-specific tool for a type that offers it (below) |

"Generic over types" is tested, not asserted: no listed tool's name, description, or schema names a catalog class that has type-specific tools or a `from` (so not Movie, Person, DreamCast, Recast), and every listed tool that takes an entity, item, or collection is called in one test with a Place and with a Recipe and answers for both.

## Type-specific tools on request

**Declared in the spec.** An operation that serves some types only carries `x-type`:

```yaml
/entities/{id}/credits:
  get:
    operationId: getCredits
    x-mcp-tool: credits
    x-scope: read
    x-type:
      classes: [Movie, TVSeries, Book, MusicAlbum, MusicRecording, VideoGame]
      why: Who did what on the work, cast first with the characters they played.
```

`lookup` declares the classes that have a Wikidata class list (`Person` and the same works). The spec build writes operations with `x-type` to `spec/generated/type-tools.json` and leaves them out of `tools.json`; an operation with `x-type` and no `x-mcp-tool` is a build error, as a tool without `x-scope` is today.

**Offered by the type.** `get_type_schema` gains `tools: [{ name, why, description, inputSchema }]`, the union of: tools whose `x-type.classes` the type reaches by `isA`; the tools of the classes in its `from.classes` (writing a Recast means reading its film); the reads in its `from.with`; and its own `tools` field. For DreamCast that is `credits` and `lookup`; for Movie, `credits` and `lookup`; for Place, none.

**Called through `type_tool`.** `type_tool { type, tool, arguments }` checks that `tool` is in `get_type_schema(type).tools`, then the tool's own scope, then dispatches as any tool. A type-specific tool called by its own name answers an error that says which call offers it. This makes "works only after the agent asked about the type" true without state: only `get_type_schema` tells an agent which pairs exist, and the server needs no memory of the connection (the MCP version in use has no sessions; plan 06). It also works in hosts that refuse to call a tool missing from `tools/list`.

The app is not affected: it calls the routes, and `from.with` runs the same operations by their path in `operations.json`.

## Candidates for the second made-from type

The owner picks one when the steps below reach it (plan 62, item 3.2). Each lands as vocabulary terms, a catalog entry, a registry line, and a renderer module.

1. **A director's five (made from a Person).** A person's ranked pick of five works by a director or actor, each with a line on why. It is made from a Person rather than a work, so `from.with` needs a read Recast does not use (the person's works from Wikidata, a reverse of `credits`): the first test of `with` naming a tool other than `credits`, which is the case plan 58 said reopens it. It exercises `records` and `fill` on works instead of people (posters, not portraits), `parts` (each pick can be hearted), and a text export. Cost: one new type-specific read, built generic for every Person.
2. **A fancast of a book (made from a Book).** The characters of a novel, each cast with an actor for an adaptation. It is the closest to Recast: `records` and `fill` on people, `parts` keyed by character and actor, `lookup` for Person, a text export. Its read is `credits` for a book, which gives the author but not the characters (Wikidata's characters, P674, are sparse and were not measured), so the editor starts from typed names more often. It proves the mechanisms carry over to a second source class with the least new platform work, and proves little beyond that.
3. **A setlist (made from a MusicAlbum or an Event).** The songs played at a concert, in order, each a MusicRecording by id, with guests as people. It exercises `records` with two classes (recordings and people), `fill` on album art, `parts` on songs, and a text export a person would paste. Its read is the album's track list, a second new read, and Wikidata's track lists (P658) were not measured.
4. **A day plan (made from a Place).** A morning to evening route through places near one place: each stop a Place by its `google:` id or link, with a time and a note. It is on the product's main type (588 places in production; plan 62, ZO:9) and tests that the mechanisms are not Wikidata-shaped: `records.read` on places, `fill.pictureFromUrl` from the place's own page, `parts` on stops, a text export, and a renderer that uses the map. Its `from.with` needs nearby places, a read the product has only inside `resolve_entity`, so it costs the most new platform work and is the strongest proof.

## Decisions (Proposed)

1. **A mechanism is a catalog field read by generic code.** No file under `worker/src` or `worker/app` compares a subtype to a type that is not the platform's own (Person, Contact, the storage classes). A test greps for it (step 6).
2. **Storage mode moves into the catalog** for JSON-LD subtypes (`storage`), closing plan 18's noted gap; `TYPES` keeps non-JSON-LD rows.
3. **The people route becomes `records`**, for any class with identities, and `params.people` becomes `params.records`.
4. **Fill becomes `fill`**, and the poster-from-link rule becomes `fill.pictureFromUrl` on classes, not on the `about` path.
5. **Text export is a declared format** whose code is a DOM-free module beside the renderer.
6. **`from.with` names type-specific tools**, run by their route from the spec.
7. **`howto` carries a type's recipe** for agents; the server's instructions and the core tools' descriptions name no type.
8. **The core set is the 39 tools above**, merged by noun with `action`; the 6 aliases are deleted, not kept another release (plan 62, item 3.3).
9. **Type-specific tools are declared with `x-type`, offered by `get_type_schema`, and called through `type_tool`.**

## Open, with proposed defaults

1. **Direct calls to type-specific tools.** Default: refused with a pointer to `type_tool`. Alternative: allowed once `get_type_schema` has offered them to the token, remembered in the token's rate limiter for a day; it reads more naturally to an agent and needs state and a host that calls unlisted tools.
2. **`action` or separate names for merges.** Default: `action`, with a default action. Alternative: noun tools with no default, which makes every call say what it does at the cost of a required argument.
3. **The Recast backfill.** Default: generalized to `records` (row 9), since any type that gains `records` later needs it. Alternative: run it once on production (plan 60's pending step) and delete it.
4. **`lookup`.** Default: type-specific. Alternative: folded into `resolve_entity` with `subtype` and a name hint, which already finds people and films through Wikidata, and deleted; the renderer's `port.lookup` keeps its route either way.
5. **`get_saved` inside `get_collection`.** Default: yes, as the `saved` action. Alternative: keep `get_saved` (40 tools, at the budget with no room for `restore`).
6. **The budget.** Default: plan 62's proposal, 40 tools and 50,000 characters for `tools.json`. The size after merging is not measured; merged tools carry the union of their operations' properties and step 9 trims descriptions to meet it.
7. **Where `toText` lives.** Default: `renderers/src/<module>.text.js`. Alternative: a body module in the Worker, as `palette/body.ts` is, which puts type code back in `worker/` and breaks decision 1.

## Steps

Each step is one pull request with its exit test, run from `worker/` unless it says otherwise. Steps 1 to 6 are item 3.1, steps 7 to 9 are items 3.3 and 3.4, step 10 is item 3.2. They follow phases 1 and 2 (plan 62); step 7 needs phase 1's removal of `confirm`.

1. **Storage in the catalog.** `storage` on every JSON-LD entry that has a `TYPES` row; `TYPES` builds those rows from the catalog. Exit: `npx vitest run tests/catalog-storage.test.ts` (every JSON-LD row equals what it was at 629cd78; a fixture type declared only in the catalog stores per person) passes, and `grep -c DreamCast src/entities/types.ts` prints 0.
2. **Records.** `records` in the catalog; `saveRecords` at the four call sites; `GET /entities/{id}/records` replacing `/people`; `params.records` in the host and in `dream-cast.js`; the backfill generalized. Exit: `npx vitest run tests/records.test.ts` (Rope's 19 ids make 19 records through the declaration; a fixture type with `records.make: ["Person"]` gets its records with no code; the backfill's dry run counts by type) passes, and `grep -rn -E 'savePeople|peopleOf|recast-people' src app scripts` prints nothing.
3. **Fill.** `fill` in the catalog; `FILL_TYPES` and the `about` path go. Exit: `npx vitest run tests/fill.test.ts` (a fixture type declaring `fill.pictures: ["Person"]` gets portraits; one without is stored as given; Recast's poster from a link still fills) passes, and `grep -rn FILL_TYPES src` prints nothing.
4. **Text export.** `export: ["text"]`, the registry's `text` field, `renderers/src/dream-cast.text.js`, the generated map, `format=text` on `GET /entities/{id}/export`. Exit: a test exports the Rope fixture as text and compares it byte for byte with plan 59's block; `format=text` on a Place answers 400 naming the formats it has; `npm test -w spec` fails on a fixture entry that declares `text` with no module.
5. **Type-specific tools.** `x-type` in the spec and its build check; `type-tools.json`; `get_type_schema` returns `tools`; `type_tool`; `from.with` run by route. Exit: `npx vitest run tests/type-tools.test.ts` (`get_type_schema` for DreamCast and Movie lists `credits` and `lookup`, for Place none; `type_tool` with Place and `credits` is refused, with Movie it answers Rope's credits; `credits` called directly names `type_tool`; a fixture type whose `from.with` names a fixture read gets it in `params.from`) passes, and `tools.json` has 83 tools (two out, `type_tool` in).
6. **The agent text.** `howto`; the `initialize` instructions and every core description name no type; comments in row 16 reworded. Exit, from the repo root: `grep -rn -i -E 'dreamcast|recast|FILL_TYPES' worker/src worker/app worker/scripts` prints nothing, `grep -c -i -E 'dreamcast|recast' spec/generated/tools.json` prints 0, and `npx vitest run tests/no-type-names.test.ts` (decision 1's grep as a test) passes.
7. **Delete the aliases.** `set_status`, `like_item`, `unlike_item`, `like_comment`, `unlike_comment`, `react`, and their routes where the app does not use them. Exit: `grep -c -E '"(set_status|like_item|unlike_item|like_comment|unlike_comment|react)"' spec/generated/tools.json` prints 0 and `tools.json` has 77 tools.
8. **Merges: the mechanism.** `x-mcp-action` and `x-mcp-default` in the build, per-action scope in `tools/list` and `tools/call`, with `rank` and `comments` merged as the first two. Exit: `npx vitest run tests/mcp-actions.test.ts` (each `rank` action reaches its operation; a `read` token sees `rank` with only `next` and `comments` with only `list`, and calling `tier` gives the scope error; a call with no `action` runs the default) passes, and `tools.json` has 70 tools.
9. **Merges: the rest, and the budget.** The other 19 noun tools; the skill, `/llms.txt`, and plan 06 updated. Exit: `npx vitest run tests/tools-generic.test.ts` (decision 2's two-types test over every listed tool) passes, and the spec check (`npm test -w spec`) fails when `tools.json` holds more than 40 tools or 50,000 characters; at this step it holds 39.
10. **The second made-from type** (the owner's pick from the candidates). Exit, plan 62's own: `git diff --stat origin/main...HEAD` lists only paths under `spec/` and `renderers/`, and `npm test` passes; where the type needs a read no tool gives (candidates 1, 3, 4), that read lands first in its own pull request as a generic type-specific tool, and the type's pull request still meets this test.

## Reopens when

- A second type needs a mechanism no field here expresses; the field is added to this plan before the type is built.
- A host cannot call `type_tool` with a schema it learned from another call, or agents fail to find type tools in practice; open question 1's alternative becomes the default.
- Merged tools make agents call the wrong action often enough to see in the logs (`via_client_id`); the merge for that noun is split again.
- The budget cannot be met by trimming descriptions; the budget or the set is revisited, not a hidden default set (owner's decision 2).
- Step 10 cannot meet its exit test, which reopens plan 62's decision 1.
