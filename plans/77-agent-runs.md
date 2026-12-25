# Agent runs: the build plan for one entry a person can read and undo

_Plan 77. 2026-12-25. Proposed, not scheduled. Written at the owner's request of 2026-12-25 ("lets just do plans for run and pointing, but not do yet"). It is phase 1 of [75](75-agentic-collection-ui.md) written out so it can be built without another design pass. Read against the code at 6cb8ad0 (the Worker, spec and renderers are unchanged at 4edd275) and the MCP specification pages linked below, opened 2026-12-25. Siblings: [78](78-pointing-and-limits.md) (phase 2), [62](62-review-and-next-steps.md) (decision 4: deletes are undoable through Recently deleted), [63](63-types-declare-their-mechanisms.md) (the tool set), [06](06-agents-and-mcp.md) (the agent surface), [49](49-the-bell.md) (the bell), [76](76-native-apps.md) (the apps, which draw runs from what this plan adds)._

## Summary

A run is everything one agent changed for one person in answer to one request, kept together as a single entry. The collection page shows it as one line ("Claude added 14, noted 9"), updates while the agent works, and has one Undo that takes the changes back.

The recommendation:

1. **The server makes the run.** An agent's first recorded change opens one. Later changes from the same connection join it until the connection has been quiet for 10 minutes (a proposal). An agent that knows nothing about runs still produces them.
2. **An agent can mark the boundary itself.** Every change answers with the run's ID, and a write accepts `run` (that ID, or `new`) and `run_label` (what it was asked). The MCP specification's own rule for state across calls is an explicit handle, and it gives no conversation ID to use.
3. **Undo covers what is in collections.** Things added, removed, moved, reordered and edited, collections created, deleted and changed, and marks. Each change is taken back only if nobody has changed it since. What was changed since is kept and listed.
4. **Undo does not cover sharing, comments, hearts, friends or changes to a thing's links.** The entry lists them and says so.
5. **Undo is itself undoable.** "Put back" returns the collection to the state after the run. Both end 30 days after the run started, which is the Recently deleted window.
6. **The page asks for changes on a timer while it is visible.** One small request every 30 seconds, and every 5 seconds while an agent is writing (both proposals). The counts are under "Watching".

Six pull requests, each with a runnable exit test. No new MCP tool. One migration, `0035_runs.sql`; 0035 is the next free number today and may move.

Nothing here is scheduled. The owner asked for the plan and said not to build it yet, so building it needs his word. Four decisions are his; they are at the end, each with a recommendation.

Loop step (plan 62: "Every new plan names the loop step it moves"): shape and keep.

## The received view, and the thesis

Plan 62's decision 4 made every agent action undoable one entry at a time: a removal goes to Recently deleted and `restore` brings it back. Plan 75 proposed the unit above that, the run, and settled its outline in five lines (its phase 1).

The thesis of this plan: **a run can be built on what the Worker already records, with three additions: an ID on each activity row, the value a change replaced, and a rule for what "changed since" means.** The rule is a comparison. Undo takes a change back when the value now is the value the run wrote. That needs no revision numbers, which plan 62's decision 8 struck.

This plan is not about pointing or limits ([78](78-pointing-and-limits.md)), the tool set (plan 63), or an agent that Menagerie runs. It does say how such an agent would fit.

## What the code does today

Read at 6cb8ad0. Each of these changes what the plan must do.

- **A personal token's writes carry no client.** `record()` writes `via_client_id` as null when the client is `session` or `personal` (`worker/src/activity/log.ts:37`), and `viaOf()` does the same for an item (`worker/src/collections/store.ts:164`). So activity cannot tell a script using a personal token from the person in a browser. Plan 75's sentence "every write records the client that made it" holds for OAuth clients only. The item does keep the token's name, in `attrs.agent` (plan 37).
- **`Viewer.agent` already separates agents from Menagerie's own clients.** It is the token's name for a personal token, the client's name for an outside OAuth client, and null for a browser session, the extension and the two apps (`worker/src/auth/viewer.ts:71`).
- **OAuth access tokens last 24 hours** (`ACCESS_TOKEN_HOURS`, `worker/src/oauth/server.ts:37`) and a refresh makes a new token row. A run keyed on the token would be cut at every refresh.
- **Every bearer request already updates `oauth_token.last_used_at`** (`viewer.ts:109`), reads included.
- **MCP calls are API calls.** `dispatch` builds an API request and runs it in process with the caller's bearer token (`worker/src/mcp/tools.ts:53`). A header parameter marked `x-mcp-argument` becomes a tool argument; `Idempotency-Key` is the one that exists (`spec/openapi.yaml:3055`).
- **Four item fields change with no activity row.** `update_item` records `noted`, `tagged` and `described`, and nothing for `source`, `image`, `link` or `section` (`worker/src/collections/routes.ts:610-612`). `update_items` records nothing for `source`.
- **`remove_items` records a count and no IDs** (`routes.ts:745`). The removed items are findable only as Recently deleted entries.
- **Moving an item to another collection deletes it from the first without Recently deleted.** `move_items` calls `removeMembers`, which deletes the item row and the comments and hearts on it (`store.ts:921-935`). The copy in the target is a new row with a new ID.
- **Recently deleted answers only the person who deleted and the collection's owner** (`trashEntry`, `worker/src/trash/store.ts:133`). An admin who is neither cannot restore.
- **The cron runs once a day**, at 04:17 UTC (`worker/wrangler.jsonc:30`). Nothing can be scheduled for "10 minutes after the last write".
- **`worker/src/mcp/tools.ts` says "No tool does what cannot be undone". `delete_comment` deletes the row** (`worker/src/comments/routes.ts:177`).

## Decisions (Proposed)

1. **A run belongs to one person and one connection.** The connection is named by an agent key: the OAuth client's ID, or `personal:` and the token's ID for a personal token. A write has a run exactly when `Viewer.agent` is set.
2. **Assignment never fails a write.** A stale or foreign `run` value starts a new run and the write goes ahead.
3. **The quiet time is measured from the connection's last request of any kind**, so an agent that reads for a long time between two writes stays in one run.
4. **A run is not tied to one collection.** Each collection's page shows that collection's part.
5. **Undo compares, field by field.** A change is taken back when the value now equals the value the run wrote. A second agent's edit counts the same as a person's.
6. **What Undo removes goes to Recently deleted.** This amends plan 75's item 1.3, which removed added things outright. An added thing may have gained comments and hearts, `trashItems` already keeps those, and it is what makes Put back possible.
7. **Undo is by the run's person, by that person's same agent, or by an admin of the collection for that collection's part.**
8. **The label is shown only to the person whose agent wrote it**, unless the owner decides otherwise (decision 2 for the owner).
9. **No new tool.** `restore` takes a run's ID. `collection_activity` takes two new arguments. Three operations are added for the web and the apps and are not tools.

## The data model

One migration. Every name is a proposal.

```sql
-- 0035_runs.sql (plans/77). Adds tables and nullable columns; changes and deletes no rows.

CREATE TABLE run (
  id               TEXT PRIMARY KEY,            -- a ULID
  person_id        TEXT NOT NULL,               -- whose access the agent used
  agent_key        TEXT NOT NULL,               -- oauth_client.id, or 'personal:' || oauth_token.id
  agent            TEXT NOT NULL,               -- the name shown: Viewer.agent at the first change
  label            TEXT,                        -- what the agent says it was asked; one line, at most 200 characters
  explicit         INTEGER NOT NULL DEFAULT 0,  -- 1 when the agent opened it with run: "new"
  started_at       TEXT NOT NULL,
  last_write_at    TEXT NOT NULL,
  closed_at        TEXT,                        -- set when a later write finds it quiet, or when Undo starts
  undo_started_at  TEXT,
  undone_at        TEXT,                        -- null again after Put back
  undone_by        TEXT
);
-- One open default run per person and connection: two first writes at once cannot make two.
CREATE UNIQUE INDEX run_default ON run(person_id, agent_key) WHERE closed_at IS NULL AND explicit = 0;
CREATE INDEX run_person ON run(person_id, started_at);

ALTER TABLE activity ADD COLUMN run_id TEXT;
CREATE INDEX activity_run ON activity(run_id, seq) WHERE run_id IS NOT NULL;

-- What a run removed, and what its Undo removed, found by run.
ALTER TABLE trash ADD COLUMN run_id TEXT;
-- 1: kept only so Undo can put a moved item back; not listed in Recently deleted.
ALTER TABLE trash ADD COLUMN held INTEGER NOT NULL DEFAULT 0;
CREATE INDEX trash_run ON trash(run_id) WHERE run_id IS NOT NULL;

-- One row per thing a run changed: the value before, and the value the run wrote.
CREATE TABLE run_change (
  seq            INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id         TEXT NOT NULL REFERENCES run(id) ON DELETE CASCADE,
  activity_seq   INTEGER,                       -- the activity row it belongs to; null for a private note
  collection_id  TEXT NOT NULL,
  item_id        TEXT,                          -- the member relation's id; null for a change to the collection
  kind           TEXT NOT NULL CHECK (kind IN ('added','removed','moved','field','order','entity','collection_created','collection_deleted','collection_field','restored','mark','private_note')),
  before         TEXT,                          -- JSON
  after          TEXT,                          -- JSON
  state          TEXT NOT NULL DEFAULT 'applied' CHECK (state IN ('applied','reverted','kept')),
  reason         TEXT                           -- why it was kept
);
CREATE INDEX run_change_run ON run_change(run_id, seq);
```

Notes:

- `run_change` is separate from `activity.attrs` because `attrs` is sent to webhooks and returned by the activity feed. A prior note or a private note must not travel there.
- `before` and `after` hold only the fields the write touched. For an item's fields that is some of `note`, `tags`, `metadata`, `source`, `image`, `link`. Metadata is at most 8,192 bytes (`METADATA_BYTES`, `store.ts:629`).
- A person's own writes in the web app, the extension and the apps make no `run` and no `run_change` rows.
- The daily cron deletes `run_change` rows and `held` trash rows for runs that started more than 30 days ago. The `run` row and the activity rows stay, so the entry still reads correctly after Undo has ended.
- Account deletion (`worker/src/me/delete.ts`) deletes the person's `run` rows, which takes their `run_change` rows with them.

## How a write gets its run

### The rule

In the API, after the write succeeds and before its activity row is written:

1. No `Viewer.agent`: no run. Stop.
2. The request names a run (`run: "<id>"`). Use it when it belongs to the same person and agent key, is not undone, and started less than 24 hours ago (a proposal). Otherwise go on as if nothing was named.
3. The request says `run: "new"`. Insert a run with `explicit = 1` and use it.
4. Otherwise find the open default run for this person and agent key. If the connection has made a request in the last 10 minutes, use it. If it has been quiet longer, close it (`closed_at = last_write_at`) and open a new one.
5. Set `last_write_at`, and the label if one was sent and the run has none.

"Made a request" in step 4 is the later of `run.last_write_at` and the token's `last_used_at` as it stood before this request. `viewerFromBearer` already selects the token row, so reading that column costs no query, and nothing new is written on a read.

A run is opened by the first change that writes an activity row. A call that changes nothing (adding a thing that is already there) opens none.

Each step is one conditional statement, so two requests at once cannot corrupt it: opening is `INSERT ... ON CONFLICT DO NOTHING` followed by a select, against the `run_default` index; closing is `UPDATE ... WHERE closed_at IS NULL AND last_write_at < ?`. A request that finds its run closed under it repeats the rule once.

### Every case

| Case | What happens |
|---|---|
| Many requests at once from one connection | One run. The unique index admits one open default run; the others select it |
| Two agents at once (two connections, or two personal tokens) | Two agent keys, two runs. Each collection page shows two entries, each with its own counts |
| One host, two conversations at once | One agent key. Without `run`, their changes share a run. With `run`, each conversation keeps its own. This is the case the handle exists for |
| Several collections in one run | One run. Each collection's page shows its own part, with "and 2 other collections" for those the viewer can see |
| A personal token | Agent key `personal:<token id>`. Two tokens are two agents, as their names already say on items |
| An OAuth client | Agent key is the client's ID. The run survives the 24-hour token refresh, and several tokens of one client share it |
| MCP or the plain API | The same. An MCP call is an API call (`tools.ts:53`) |
| A batch of JSON-RPC messages in one POST | Each write is assigned in turn, to the same run |
| A browser session, the extension, the iOS and Android apps | No run. `Viewer.agent` is null |
| A retry with the same `Idempotency-Key` | The first answer is returned and nothing is written, so nothing joins a run |
| A call refused by a limit (429) or a role (403) | Nothing is written |
| Undo while the agent is still writing | Undo closes the run first. The agent's next change opens a new one |

### The alternatives to a quiet timer

- **The timer alone** (plan 75's proposal). It needs nothing from the agent. It joins two requests made within 10 minutes and cannot tell two conversations in one host apart.
- **An MCP session.** There is none to use. The 2026-07-28 revision removed "protocol-level sessions and the `Mcp-Session-Id` header", and says a server "must not treat connection or process identity as a proxy for conversation or session continuity" ([Key Changes](https://modelcontextprotocol.io/specification/2026-07-28/changelog); [Base Protocol](https://modelcontextprotocol.io/specification/2026-07-28/basic/index)). The Worker is written that way: `worker/src/mcp/protocol.ts` says "no session id, no per-connection state".
- **Request metadata.** Each request's `_meta` carries `io.modelcontextprotocol/protocolVersion`, `clientCapabilities`, and optionally `clientInfo`, which is the client's name and version. That names the program, which the token already does, and says nothing about the conversation. The same revision documents `traceparent`, `tracestate` and `baggage` as `_meta` keys for OpenTelemetry trace context. A host that sent one trace per request would mark the boundary exactly. No host was checked for it, and `worker/src/mcp/server.ts` reads no `_meta` today. Not used.
- **An explicit handle from the agent.** This is what the specification prescribes: "State that needs to span multiple requests ... MUST be referenced by an explicit identifier the client passes on each request", and servers that need cross-call state "use explicit, server-minted handles passed as ordinary tool arguments". It is exact. It works only for agents that pass it.

**Recommendation: the handle, with the timer as the default.** Every agent gets runs from the timer. An agent that passes `run` gets exact ones. The skill (`agents/claude/skills/menagerie/SKILL.md`) and the `initialize` instructions each gain one sentence: pass `run: "new"` and a `run_label` on the first change of a request, and the returned `run` on the rest.

The timer does not make the server stateful in the specification's sense. It never changes what a call does or returns, only which entry its activity row is shown under.

## Which writes are in a run, and what Undo does with each

`spec/generated/tools.json` lists 88 tools. 27 are marked read-only and 61 are not. All 61 are below. Every activity row an agent writes carries its run. Undo reverses the first two groups.

### Reversible now

The state needed to reverse these exists today. They need only the run's ID on the row.

| Write | Recorded as | Undo |
|---|---|---|
| `add_items`, `copy_items`, `import_google_maps_list` into a collection | `added`, with the things' IDs | Removes the items the run added, to Recently deleted. An item is kept if its note, tags, metadata, source, picture or link differ from what the run wrote, or if it has a comment |
| `remove_items`, `remove_item`, and `update_collection` with `remove_section` and `things: "remove"` | `removed` | Restores them from Recently deleted with their comments and hearts. An item added again since is reported as already back. One purged by hand is reported as gone |
| `create_collection`, `duplicate_collection`, `import_google_maps_list` with no collection named | `created`, `duplicated` | Moves the collection to Recently deleted. It is kept if anyone else has added to it |
| `delete_collection` | `deleted` | Restores it. If its address was taken meanwhile it gets a new one, as `restoreTrash` does today |
| `restore` of one Recently deleted entry | `restored` | Removes it again, to Recently deleted |
| `replace_item_entity` | `changed`, with the earlier thing in `attrs.was` | Points the item back at the earlier thing, carrying marks, hearts and links as the edit did (#229). Kept if the item now points at a third thing, or the collection already holds the earlier one |

### Reversible with a recorded prior value

These overwrite something. From pull request 3 on, the write records what it replaced in `run_change`. No run exists before that pull request, so no run is half undoable.

| Write | Recorded as | Undo |
|---|---|---|
| `update_item`, `update_items`: `note`, `tags`, `add_tags`, `remove_tags`, `metadata`, `merge_metadata` | `noted`, `tagged`, `described` | Sets each field back, for each item, if it still holds what the run wrote |
| `update_item`, `update_items`: `source`, `image`, `link` | Nothing today. New verb `edited`, with `attrs.fields` | The same, per field. `link` needs admin, as setting it did |
| `update_item` with `cover`; `update_collection` with `cover_entity_id` | `changed_cover` | Sets the earlier cover back if the cover is still the run's. Needs admin |
| `update_collection`: `title`, `description`, `default_view`, `default_sort`, `region`, `item_type`, `item_subtype`, `category`, `display`, `kind`, `rank_tier`, `sections` | `renamed`, with `attrs.fields` | Sets each field back if it still holds what the run wrote. Needs admin |
| `update_collection` with `slug` | `renamed` | Restores the earlier address if it is still free. Otherwise kept, reason `address_taken` |
| `reorder`, `set_order`, `move_items` within a collection, `update_item` with `section`, `update_collection` with `remove_section` and `things: "move"` | `reordered` (new for `section`) | At the run's first reorder in a collection, the section and position of every item are saved in one `run_change` row. Undo sets them back for the items still there. If anyone else reordered after the run, the order is kept |
| `move_items` to another collection | `removed` on the source, `added` on the target | Inside a run, the source row goes through `trashItems` as a `held` entry. Undo restores it with its ID, comments and hearts, and removes the copy from the target. If Recently deleted was emptied, the copy is moved back as a new item |
| `mark_things`, `set_marks`, `set_status` | `marked`, on the person's Saved | Sets each mark back if it still holds what the run set. A thing the marking added to Saved is removed from Saved under the rule for added items |
| `annotate` | No activity row, by design: the note is private | Sets the earlier private note back if the note is still the run's. Only the run's person sees the line |

### Not reversed by Undo

The entry lists these under "Not undone" with the words in the right column. They are counted in `not_undone`.

| Write | Why | What the entry says |
|---|---|---|
| `grant`, `revoke`, `create_link`, `revoke_link`, `invite`, `create_invite_link`, `resolve_access_request` | An emailed invite cannot be recalled. A link someone opened was seen. A link key is stored hashed (migration 0024), so a revoked or regenerated link's address cannot be brought back | "Sharing changed: shared with @sam. Undo does not change sharing." with a link to the Share dialog |
| `comment`, `edit_comment` | Words written in a person's name, and already read | "2 comments. Undo leaves comments." |
| `delete_comment` | The row is deleted and nothing keeps it | "Deleted a comment. This cannot be brought back." |
| `heart`, `unheart`, `like_item`, `unlike_item`, `like_comment`, `unlike_comment`, `react` | A reaction, and its person was told | "3 hearts. Undo leaves hearts." |
| `rank_tier`, `compare`, `rerank`, `undo_comparison` | A person's ranking answers. `compared` is already hidden from every reader (`TOLD`, `log.ts:59`), and `undo_comparison` takes back the last answer | Not listed |
| `follow_collection`, `unfollow_collection` | The person's own subscription | "Followed Tokyo." |
| `add_friend`, `remove_friend`, `block`, `unblock`, `invite_friend`, `create_friend_link`, `create_group`, `delete_group`, `add_to_group`, `remove_from_group`, `request_access`, `report`, `update_profile`, `mark_notifications_read` | About people and the account. They are in no collection, and several tell another person | Shown in Settings under the agent's runs: "Outside collections: added @sam to Friends. Not undone." |
| `create_entity`, `add_anchor`, `remove_anchor` | They change a thing, which for a shared record is everyone's. None writes an activity row today, and this plan adds none | Nothing. This is a gap; see Calibration |
| `resolve_entity` | Marked as a write in the tool list. It stores nothing a person keeps | Nothing |

## The rules of Undo

### Changed since

One rule: a change is taken back when the value now equals the value in `after`. It is checked per item and per field at the moment of Undo.

- A person edited the note the agent wrote. That note is kept. The tags the agent set on the same item, untouched since, are set back.
- A second agent edited it. The same. Undo does not ask who.
- Two runs touched one item. Undoing the earlier one keeps the item, because the later run's value is there. Undoing the later run first and then the earlier one reverses both.
- A removed item was added again by someone. It is already back, so nothing is restored and the Recently deleted entry is dropped, as `putBack` does today.
- A collection was deleted after the run. Its part is reported as `collection_deleted` and nothing is done. Restore the collection, then Undo again.

Every kept change has a reason: `changed_since`, `has_comments`, `others_added`, `reordered_since`, `already_back`, `gone`, `address_taken`, `collection_deleted`, `needs_edit`, `needs_admin`.

### Who may undo

| Who | What |
|---|---|
| The run's person, in the web app or an app | The whole run, or one collection's part |
| The same agent (same person, same agent key), through `restore` | The same. An agent cannot undo another agent's run, or a person's changes |
| An admin of a collection, who is not the run's person | That collection's part |
| Anyone else, editors included | Nothing. The Undo control is not shown |

### Permissions at the time of Undo

Each reversal needs today what doing it by hand would need today. Removing and restoring items needs edit. The cover, the link picture and the collection's own fields need admin. If the run's person has lost a role since, those changes are kept with reason `needs_edit` or `needs_admin`, and an admin can undo that collection's part.

`restoreTrash` is widened for this one case: an admin of a collection may restore an entry of that collection that carries a run. An agent needs the `write:collections` scope. Undo by an agent counts against the same hourly and daily budgets as any write of that many things (`worker/src/auth/ratelimit.ts`).

### Partial failure

Undo is not one transaction. D1 bounds what one statement can bind (`trashItems` works in groups of 90 IDs for that reason), and a run may span collections.

- Changes are reversed newest first, one collection at a time. Each `run_change` is set to `reverted` or `kept` in the same batch as its reversal.
- One call reverses at most 500 changes (a proposal, the size of one `add_items` call) and answers with `remaining`. The web app calls again until `remaining` is 0.
- If a call dies, the run has `undo_started_at` and no `undone_at`. The entry says how many of how many were taken back and offers "Finish undo". A second call continues from the first `applied` row, so nothing is reversed twice.

### Undo of an undo

Put back is Undo read the other way. Each `reverted` change is applied again when the value now equals `before`. Items Undo removed come back from Recently deleted, and items it restored are removed again. `undone_at` becomes null.

A run can be undone and put back any number of times inside its window. An agent may put back a run it may undo. Undo and Put back write one activity row per collection, verbs `undid` and `redid`, with the run's ID and the counts.

### Expiry

Undo and Put back are offered until 30 days after the run started. The number is `RECENTLY_DELETED_DAYS`, because restoring what a run removed depends on Recently deleted entries that are purged 30 days after they were made, and the run's first removal is the oldest.

After that the entry reads "Undo ended" with the date. Items that Undo itself moved to Recently deleted stay there on their own 30 days and can be restored one at a time.

Emptying Recently deleted, which only a signed-in browser can do, also drops the `held` rows. Undo then reports what it could not restore as `gone`.

## API and MCP changes

All names are proposals. The spec is the source for the tool list, so each is a change to `spec/openapi.yaml`.

**Two request headers**, declared once under `components.parameters` as `Idempotency-Key` is:

- `Menagerie-Run`, tool argument `run`: `new`, or a run's ID.
- `Menagerie-Run-Label`, tool argument `run_label`: one line, at most 200 characters, percent-encoded UTF-8 in the header.

They are declared on the 20 tools Undo reverses: `create_collection`, `import_google_maps_list`, `update_collection`, `delete_collection`, `add_items`, `move_items`, `copy_items`, `remove_items`, `update_items`, `update_item`, `remove_item`, `replace_item_entity`, `reorder`, `set_order`, `duplicate_collection`, `restore`, `mark_things`, `set_marks`, `set_status`, `annotate`. Every other write joins a run by the default rule. Plan 63 merges tools by noun; the two arguments go on whatever those 20 become.

**One response header**, `Menagerie-Run`, on every write that has a run. The MCP result of such a call gains a second text block, since a model reads `content` and not headers:

```
Run 01JG7Q2M8T4V6X0Z2B4D6F8H0K. Pass run: "01JG7Q2M8T4V6X0Z2B4D6F8H0K" on later changes for the same request. restore with this id undoes them.
```

**`collectionActivity`** (`GET /collections/{id}/activity`, tool `collection_activity`) gains two query parameters:

- `group=run`: rows that share a run fold into one entry. The default stays ungrouped, so existing callers see no change except the new `run_id` field on each row.
- `run=<id>`: only that run's rows in this collection, ungrouped. The web app uses it to open an entry.

**`Activity`** gains `run_id` (string or null) and, on a folded entry, `run`:

```yaml
Run:
  type: object
  required: [id, agent, person, state, started_at, last_write_at, counts, kept, not_undone, elsewhere, can_undo, can_put_back]
  properties:
    id: { $ref: "#/components/schemas/Id" }
    agent: { type: string, description: The agent's name, as items show it. }
    person: { $ref: "#/components/schemas/Person" }
    label: { type: [string, "null"], description: What the agent says it was asked. Null for everyone but the run's person. }
    state: { type: string, enum: [working, done, undoing, undone] }
    started_at: { $ref: "#/components/schemas/Timestamp" }
    last_write_at: { $ref: "#/components/schemas/Timestamp" }
    undone_at: { oneOf: [{ $ref: "#/components/schemas/Timestamp" }, { type: "null" }] }
    undone_by: { oneOf: [{ $ref: "#/components/schemas/Person" }, { type: "null" }] }
    undo_until: { $ref: "#/components/schemas/Timestamp" }
    counts: { type: object, additionalProperties: { type: integer }, description: "Things changed in this collection, by verb: { added: 14, noted: 9 }." }
    kept: { type: integer, description: Changes Undo left in place. }
    not_undone: { type: integer, description: "Acts Undo does not cover: sharing, comments, hearts." }
    elsewhere: { type: integer, description: Other collections this run changed that the viewer can see. }
    can_undo: { type: boolean }
    can_put_back: { type: boolean }
```

A folded entry has `verb: "run"`, the `seq` of the run's newest row in the collection, and the first six things in `targets`, which the schema already allows.

**Three new operations, none of them a tool:**

- `undoRun`, `POST /runs/{id}/undo`. Body `{ collection_id?, put_back? }`. Answers `{ run, reverted, kept: [{ collection_id, item_id, title, reason }], remaining }`. 404 when the caller cannot see the run, 403 when they may not undo it, 409 with `expired` after the window.
- `listRuns`, `GET /me/runs`. The person's runs, newest first, each with the collections it changed. An agent sees only its own. Settings and the apps read it.
- `collectionChanges`, `GET /collections/{id}/changes?since=<seq>`. Answers `{ seq, working }`. It is what the page asks on its timer. Issue #286 lists a route for "which of my collections changed since a cursor"; if that lands first, this is its one-collection case and no second route is added.

**`restore`** (`restoreDeleted`) accepts a run's ID where it accepts a Recently deleted entry's, with the same optional `collection_id` and `put_back`. Both IDs are ULIDs, so the route looks in `trash` first and `run` second. The tool count does not change.

## The feed, the bell, webhooks and exports

- **The collection's activity.** Folded, as above.
- **The Friends feed** (`GET /me/feed`). Rows of one run in one collection fold into one line: "@sam added 14 to Tokyo, with Claude". The label is never in the feed.
- **The bell.** One line when someone else's agent changes a collection the person owns: "@sam's Claude changed Tokyo: added 14". It is written at the run's first change in that collection, because nothing can be scheduled for when the run goes quiet, and its counts are read from the run when the bell is opened. `NEEDS_ATTENTION` (`worker/src/social/notify.ts:67`) gains the clause. A person's own agent does not ring their own bell: plan 49 keeps the bell for what asks for attention, and the person asked for that run. Plan 76's push follows the bell.
- **Webhooks.** Each delivery gains `run_id`, null when there is none. The type stays `activity`. `undid` and `redid` are delivered like any row. The label is not in the payload.
- **Exports.** Unchanged. An export holds a collection's items as they are. An undone run's additions are not in the collection, so they are not in the export.
- **`subscriptions/listen`.** Unchanged. It already announces a collection's new `seq`.

## Watching: the page updates while the agent works

Today "Nothing polls; this is the only trigger" (`worker/app/lib/refresh.ts`): a page refetches when its tab regains focus, at most every 10 seconds. A person watching an agent sees nothing arrive.

**The proposal.** While a collection page is visible, it calls `collectionChanges` on a timer. When the answer's `seq` is past the page's, it refetches the collection as the refocus refresh does, under the same rule that no refetch lands while a field has focus.

- Every 30 seconds while nothing is happening.
- Every 5 seconds while the last answer said `working`, which is true when a run in this collection wrote in the last 60 seconds.
- Never while the tab is hidden. Coming back is the existing refocus refresh.

All three numbers are proposals. The slow rate is there because a page cannot learn that a run has started without asking.

**What it costs, in requests.** Each call is one Worker request and two D1 reads: the session lookup, and `max(seq)` over the `activity_resource` index.

- One person with one collection open and visible for an hour, no agent: 3,600 / 30 = 120 requests.
- A run that writes for 4 minutes, then the 60 seconds after its last write: 300 / 5 = 60 requests. The same 5 minutes at the slow rate would have been 10.
- A hidden tab: 0.

**The alternatives.**

- *A stream held open by the Worker*, as `subscriptions/listen` does for agents (`worker/src/mcp/listen.ts`). One request per 15 minutes in place of 30, and the Worker reads D1 every 5 seconds for the whole time: 180 reads per 15 minutes whether or not anything changes. Timer polling at the slow rate is 30 requests and 60 reads for the same 15 minutes.
- *A Durable Object with a WebSocket per collection.* No polling at all, and every write must tell the object. The Worker already binds one Durable Object class, for rate limits. This is the design to move to if the request counts above become a concern. It is more to build and is not needed to pass this phase's test.

## How an agent that Menagerie runs would fit

The owner said on 2026-12-25 that this is being investigated. Nothing in this plan depends on the answer, and the design holds under a yes on three conditions:

- **It writes through the API with a client of its own.** `agentOf` (`viewer.ts:71`) returns null for the clients in `FIRST_PARTY_CLIENTS`. A built-in agent's client must not be in that list, so that `Viewer.agent` is set and its writes get a run.
- **It opens its run explicitly.** It knows exactly where a request starts, so it sends `run: "new"` with the person's own words as `run_label`. Its runs have exact edges and a label the person wrote.
- **Its label needs no privacy rule of its own.** The words are the person's, typed into Menagerie.

Watching, Undo, Put back and the entry are the same. Plan 75 lists what else a yes would change.

## Privacy

- **Who sees that a run happened.** Whoever can see the collection's activity today. The entry groups rows they could already read, each of which already says "via" an OAuth client.
- **Who sees the agent's name.** The same people. For a personal token the name is the one the person typed in Settings. That name is already public on each item the token added (plan 37), so the run shows nothing new.
- **Who sees the label.** The label is the agent's summary of a private conversation, and the person did not choose to publish it. Proposed: only the run's person. Everyone else sees the agent, the person and the counts. This is decision 2 for the owner.
- **Other collections.** A run's entry on collection A counts, in `elsewhere`, only the other collections the viewer can see. It names none.
- **Prior values.** `run_change` is read only by Undo. No route returns `before` or `after`.
- **The label is untrusted text.** An agent wrote it. It is stored as one line with control characters removed (`oneLine` in `worker/app/lib/embedContext.ts` does this for plan 67) and drawn as text.

## The interface

The run entry lives in two places that exist: the Changes list (a popover from the caption's "Updated ..." from 640 pixels up, a dialog from More, Recent changes, on a phone), and a strip under the collection's header. The strip shows while a run is working, and stays for a run that finished while this page was open. On a later visit the run is in Changes only.

Copy is final unless marked. Times are written as `timeAgo` writes them.

### The strip, while an agent is working

Desktop:

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Tokyo                                                          ⋯   Share     │
│ 42 things · Updated just now                                                 │
├──────────────────────────────────────────────────────────────────────────────┤
│ ◌ Claude is working here · added 9 so far                       Show changes │
└──────────────────────────────────────────────────────────────────────────────┘
```

Phone (390 wide):

```
┌──────────────────────────────────────┐
│ Tokyo                             ⋯  │
│ 42 things · Updated just now         │
├──────────────────────────────────────┤
│ ◌ Claude is working here             │
│   added 9 so far                Show │
└──────────────────────────────────────┘
```

### The strip, when the run has gone quiet

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ✓ Claude added 14 and noted 9 · 1 min ago                 Show changes  Undo │
└──────────────────────────────────────────────────────────────────────────────┘
```

Phone:

```
┌──────────────────────────────────────┐
│ ✓ Claude added 14 and noted 9        │
│   1 min ago               Show  Undo │
└──────────────────────────────────────┘
```

For a viewer who is neither the run's person nor an admin there is no Undo, and the person is named: "Claude, for @nicholas, added 14 and noted 9".

### The entry in Changes, closed

Seen by the run's person:

```
┌ Changes ─────────────────────────────────────────────┐
│ ▸ Claude added 14, noted 9, removed 2 · 2 min ago    │
│   Asked: add the restaurants from this article and   │
│   note which need a booking                    Undo  │
│ ─────────────────────────────────────────────────    │
│ @sam hearted Ichiran Shibuya · 3 hours ago           │
│ @nicholas renamed Tokyo · yesterday                  │
└──────────────────────────────────────────────────────┘
```

Seen by another member:

```
│ ▸ Claude, for @nicholas, added 14, noted 9,          │
│   removed 2 · 2 min ago                              │
```

### The entry, opened

```
│ ▾ Claude added 14, noted 9, removed 2 · 2 min ago    │
│   Asked: add the restaurants from this article and   │
│   note which need a booking                    Undo  │
│                                                      │
│   added Ichiran Shibuya                              │
│   added Afuri Ebisu                                  │
│   ... 12 more                              Show all  │
│   noted Ichiran Shibuya                              │
│   ... 8 more                               Show all  │
│   removed Sukiyabashi Jiro                           │
│   removed Narisawa                                   │
│                                                      │
│   Not undone                                         │
│   Shared with @sam. Undo does not change sharing.    │
│                                         Open sharing │
│   Also changed 2 other collections        Show them  │
```

On a phone the same list fills the Changes dialog, with Undo as a full-width button at the foot.

### Undo

Undo acts at once, with no confirmation, as removal does since plan 62's decision 4. While it runs the control reads "Undoing..." and is disabled. Then a snackbar:

```
┌──────────────────────────────────────────────┐
│ Took back 25 changes               Put back  │
└──────────────────────────────────────────────┘
```

The entry afterward:

```
│ ▸ Claude added 14, noted 9, removed 2 · 1 hour ago   │
│   Undone by @nicholas · just now           Put back  │
```

### Undo that kept some changes

Snackbar: "Took back 22 changes. 3 were changed since and kept." with "Show".

```
│ ▾ Claude added 14, noted 9, removed 2 · 1 hour ago   │
│   Undone by @nicholas, except 3 · just now  Put back │
│                                                      │
│   Kept                                               │
│   Afuri Ebisu: its note was changed since            │
│   Ichiran Shibuya: it has comments                   │
│   The order: someone reordered since                 │
```

The other reasons read: "it was already back", "it is gone from Recently deleted", "its address is taken", "its collection was deleted", "needs edit on this collection", "needs an admin".

### Undo that stopped partway

```
│ ▸ Claude added 14, noted 9, removed 2 · 1 hour ago   │
│   Undo stopped. 9 of 25 taken back.     Finish undo  │
```

### After the window

```
│ ▸ Claude added 14, noted 9, removed 2 · 5 weeks ago  │
│   Undo ended 24 January                              │
```

### Nothing to undo

A run made only of acts Undo does not cover has no Undo control:

```
│ ▸ Claude shared with @sam and commented · 2 min ago  │
│   Undo does not change sharing or comments.          │
```

### Loading and failure

The entry uses the Changes list's existing lines, "Loading…" and "Could not load the changes." A failed Undo call shows the snackbar "Could not undo. Nothing was changed." when nothing was reversed, and the "Undo stopped" entry when something was.

### Elsewhere

- **The bell:** "@sam's Claude changed Tokyo: added 14". It opens the collection with Changes open.
- **The Friends feed:** "@sam added 14 to Tokyo, with Claude", with the first six pictures, as a bulk add shows today.
- **Recently deleted:** an item Undo removed reads "Removed by undoing Claude's changes" where another reads the remover's handle.
- **Settings, under each agent:** "Last changes: added 14 to Tokyo, 2 days ago", linking to the collection. Plan 78 lays out that row.

## Pull requests

Order: 1, 2, 3, 4. Then 5 and 6 in either order. Each test name is a proposal. Each is a file under `worker/tests/`, so `npm test -w worker -- runs` runs all of them, and that command is plan 75's phase 1 exit test.

**1. Runs are assigned.** The migration; `worker/src/runs/assign.ts` and the agent key; `record()` takes the run; the two request headers and the response header; the MCP result's text block; activity rows for `source`, `image`, `link` and `section`.
Exit test: `npm test -w worker -- runs-assign` passes a test in which 20 `add_items` calls sent at once with one token produce one `run_id`; two personal tokens produce two; a browser session and a first-party app token produce none; `run: "new"` twice gives two runs that each continue by ID; a clock moved 11 minutes forward gives a new run; a read 9 minutes after the last write keeps the run open; a refreshed OAuth token continues its client's run; and a write naming another person's run succeeds in a new one.

**2. Runs are read.** `group` and `run` on `collectionActivity`; `Activity.run_id` and `Run`; `listRuns`; the feed's fold; `run_id` in webhook deliveries; the bell line; the entry in Changes with no Undo yet.
Exit test: `npm test -w worker -- runs-read` passes: after three adds and one removal through `/mcp`, the grouped activity has one entry with counts 3 and 1; a second member of the collection reads the same entry with `label: null`; a run across collections A and B, read by someone who sees only A, has `elsewhere: 0`; a webhook delivery carries the `run_id` and no label.

**3. Prior values are recorded.** `run_change` rows at every write in the first two tables above; `trash.run_id`; `held` entries for a move between collections; the order saved at a run's first reorder.
Exit test: `npm test -w worker -- runs-record` passes one case per row of those two tables, each asserting the `kind`, `before` and `after` written, and one asserting that a person's own write in a session writes no `run_change` row.

**4. Undo and Put back.** `undoRun`; `restore` with a run; the comparison rule; who may undo; the 500-change limit and `remaining`; the cron's purge; account deletion.
Exit test: `npm test -w worker -- runs-undo` passes: plan 75's test (three adds and one removal, then `restore` with the run, and the collection's item IDs equal the set before); one case per row of the two tables; a note edited by a second person after the run is kept and listed with `changed_since`; Put back returns the collection to the state after the run; an admin who is not the run's person undoes their collection's part and gets 403 for another's; a second agent gets 403; a run that started 31 days ago answers 409; and a run of 1,200 changes finishes in three calls with nothing reversed twice.

**5. Watching.** `collectionChanges`; the two-rate timer in the collection page; the strip.
Exit test: `npm test -w worker -- runs-watch` passes: `collectionChanges` answers the newest `seq` and `working: true` within 60 seconds of a run's write and `false` after, with one D1 statement beyond the session lookup.

**6. The browser test.** `npm run test:e2e` does not exist today, and plan 62's item 4.5 (five browser tests) is not built. This pull request adds the script and one test. The five stay with plan 62 and use the same script.
Exit test: `npm run test:e2e -- runs` passes a browser test that keeps a collection page open, makes three adds and a removal from a second client with a personal token, sees the strip and the new items appear with no focus change, presses Undo, and sees the items gone and the removed one back.

## Decisions for the owner

1. **Is this built, and when?** Not decided. The owner's words on 2026-12-25: "lets just do plans for run and pointing, but not do yet". Recommendation: build it before plan 63, for the reason plan 75 gives: it adds no tool, and it is the difference a person can see. Until he says so, nothing here starts.
2. **Who sees a run's label on a shared collection?** Recommendation: only the person whose agent wrote it. The label comes out of a private conversation. The alternative, everyone who can see the collection's changes, tells collaborators why something changed and publishes words the person did not choose to share.
3. **May an agent undo its own runs?** This is plan 75's decision 5, still open. Recommendation: yes, its own and no others. Undo is itself undoable with Put back, so it fits plan 62's decision 4. The alternative is Undo in the web app and the apps only.
4. **May a collection's admin undo another person's agent there?** Recommendation: yes, for that collection's part. A shared collection whose owner cannot take back a collaborator's agent has no remedy but removing things by hand. The alternative is that only the person who connected the agent can undo it.

## Steelman: the timer alone, and Undo for removals only

Plan 75 settled runs in five lines: a 10-minute timer, a `run_id` on activity, `restore` with a run. That version needs one column and no `run_change` table. It could ship as two pull requests. Removals are already reversible, and adds can be found from the rows as they are. It would give the collection page its one entry and one Undo for the commonest case, an agent that adds things.

The assumption that fails is that adds and removals are what an agent does to a collection a person already keeps. The example plan 75 itself uses is "add the restaurants and note which need a booking", and a note is an overwrite. An Undo that takes back the 14 additions and leaves 9 rewritten notes is described to the person as one Undo and does half of it. The table of 61 writes shows 9 rows of overwrites, and reversing any of them needs the prior value.

What the steelman gets right is kept: pull requests 1 and 2 are that smaller version, and they can ship and be used before 3 and 4 exist.

## Calibration

Certain: no run exists in the code. `grep -rn 'run_id\|run_change' worker/src worker/migrations spec` returns nothing at 6cb8ad0.

Gray:

- The 10-minute quiet time, the 24-hour limit on a named run, the 500-change limit, and the 30, 5 and 60 second timer values are proposals with no measurement behind them.
- Whether any agent host passes a tool argument back from one call to the next reliably was not tested. If none does, every run comes from the timer.
- Whether any host sends `traceparent` in `_meta` was not checked.
- `create_entity`, `add_anchor` and `remove_anchor` change things and are in no run. An agent that adds a wrong link to a shared record leaves it there, and the entry does not say so.
- `server.ts` answers `initialize`, `ping` and `logging/setLevel`, which the 2026-07-28 revision removed, and has no `server/discover`, which that revision says servers must implement. This plan does not fix that. It bears on the hosts the run arguments will reach.
- The move of an item between collections deleting its comments and hearts is read from `removeMembers`. It was not reproduced.
- D1's limits on statements per batch and on row size were not looked up. The order row for a large collection is one JSON value holding every item's position.
- The signed-in web app was not run. The Changes list and the strip's place are read from `CollectionPage.tsx`.
- The request counts under "Watching" are arithmetic on the proposed intervals. Nothing was measured.

## Not in this plan

- Pointing, the `contribute` role and per-collection limits: [78](78-pointing-and-limits.md).
- A queue of proposed changes that wait for approval (plan 75, decision 3).
- Undo for a person's own changes in the web app. The run is the agent's unit.
- Undo for sharing, comments, hearts, friends, groups and profile changes.
- Activity rows for changes to a thing's links.
- An MCP App that draws a run in the host (plan 75, phase 5).
- A model that Menagerie runs.
- Time and effort estimates. The record gives no basis for them.

## Reopens when

- A host documents a conversation or request identifier that reaches the server. Then the handle and the timer are weighed against it.
- The test with five people shows nobody presses Undo, or nobody connects an agent. Then pull requests 3 and 4 wait.
- Plan 62's decision 8 is reversed and items gain revisions. Then "changed since" can use them.
- The request counts under "Watching" become a concern. Then the Durable Object design replaces the timer.
- Activity rows are added for changes to a thing's links. Then those writes move from the third table to the second.

When the six pull requests are in, an agent's changes to a collection are one entry that the person who asked can read, take back, and put back for 30 days.
