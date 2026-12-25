# An agent's work is a run a person can read, undo, and limit

_Plan 75. 2026-12-25. Proposed. Read against the code at 6cb8ad0, the 32 open issues as of today, the production site signed out, and the pages cited under "What others ship". Follows [62](62-review-and-next-steps.md) (the current roadmap and the owner's nine decisions) and [63](63-types-declare-their-mechanisms.md) (the tool set). Amends [14](14-apps-and-extensions.md) (what the native apps are for). Siblings: [06](06-agents-and-mcp.md) (the agent surface), [67](67-embed-context.md) and [70](70-framed-shell.md) (a page inside a host), [41](41-unified-save.md) (the share sheet), [owner-tasks](owner-tasks.md)._

## Summary

Connecting an agent to a collection is no longer a difference. Raindrop, Are.na, mymind and Notion each document a hosted MCP server today. What none of the pages read for this plan shows is a collection where a person can see an agent's work as one unit, take it back in one action, limit the agent to one collection, and share the result with friends who see who did what. Menagerie already stores the facts this needs: every write records the client that made it, removals go to Recently deleted for 30 days, and each collection has an activity list. It lacks the unit. This plan adds it and orders the work around it.

The recommendation, in order:

1. **Phase 0, startable tomorrow.** The home page links to `@menagerie`, which answers 404 in production. Fix that, close the seven issues that are finished, and add the four missing index rows.
2. **Phase 1. Runs.** The server groups an agent's writes into a run. The collection page shows a run as one entry, updates while it happens, and undoes it whole.
3. **Phase 2. Pointing and limits.** "Ask an agent" on a collection and on a selection hands over the IDs. An agent can be limited to named collections, with a `contribute` role (#117) for add-only access.
4. **Native stage N1.** The iOS app gains App Intents, so Siri and Shortcuts can save to, search, and open Menagerie. This overturns part of plan 14.
5. Then plan 63's tool set, a standing request per collection, one MCP App, and native stages N2 to N4.

Menagerie stays bring-your-own-agent. It runs no model of its own.

If only three things could be built: runs with undo (phase 1), pointing with a per-collection limit (phase 2), and App Intents on iOS (N1).

Nine decisions are the owner's. They are listed under "Decisions for the owner", each with a recommendation.

Loop steps (plan 62's own decision 3, "Every new plan names the loop step it moves"): phase 1 moves shape and keep; phase 2 moves save and shape; phase 4 moves keep; the native stages move save and keep; phase 0 and phase 3 move none directly.

## The received view, and the thesis

The received view is plans 06, 14 and 62 read together. Menagerie's agent surface is the API as MCP tools, an agent acts as the connected person, and safety comes from making every agent action undoable (plan 62, decision 4). The native apps are "Four front doors to one Add flow, each a few hundred lines, and the website stays the product" (plan 14's closing line). Platform work comes first (decision 1): plan 63 before the test with people.

That view was right about the server and is still right about rendering. Two of its inputs have changed.

First, the tool surface is now common. The look outward below found four collection products with documented MCP servers. A person choosing where to keep things with an agent can no longer be won by "it has MCP".

Second, the phone's assistant reaches apps through the app, and has no documented path to a remote MCP server in the pages read. Apple's page says "Siri can only find content and perform actions you make available explicitly", through App Intents. Android's page calls AppFunctions "the mobile equivalent of tools within the Model Context Protocol". A product with no intents is absent from the agent on the phone.

The thesis: **the best agentic collection UI is the one where an agent's work is a visible unit that a person can read, undo, limit and share, on every surface where an agent can act.** Menagerie has the storage for this and none of the interface.

This plan is not about new types, the renderer system, ranking, or marbles. It does not re-argue the nine decisions of 2026-11-15 except the order in decision 1, which is put to the owner as decision 1 below.

## What "best" means, as six checks

Each is something a person does, with the state today read from the code at 6cb8ad0.

| # | A person can | Today | Source |
|---|---|---|---|
| 1 | Connect an agent from the page they are on | Built | `AgentInvite.tsx`, `AgentDialog.tsx`, the `<agent-connection>` element; `/mcp` and `/llms.txt` answer 200 |
| 2 | Point an agent at this collection or these selected things without typing an ID | Only inside an approved embedding host | Plan 67 posts the URL, title, selection and up to 20 record IDs to the hosts `frameAncestors` names. A normal browser tab posts nothing |
| 3 | Watch the work arrive in the open page | Not built | `worker/app/lib/refresh.ts`: "Nothing polls; this is the only trigger". The page refetches when the tab regains focus |
| 4 | Read what one request changed, as one entry | Not built | Activity is a flat list, 50 a page, one row per change (`ActivityEntries` in `CollectionPage.tsx`; `collectionActivity` in the spec). No run or batch ID exists in `worker/src` or the spec |
| 5 | Take back one request's changes in one action | Removals only, one entry at a time | `restore` takes one Recently deleted entry. Nothing undoes an add, a note, a tag, a move or a reorder |
| 6 | Limit an agent to one collection, or to adding only | Not built | A connected agent "acts as the connected person" (`worker/src/mcp/server.ts:94`). Personal tokens are scoped by verb (`read`, `write:collections`, `write:social`, `share`), not by collection. No `contribute` role (#117) |

Attribution is the part already done. The `activity` table has `via_client_id` (`worker/migrations/0001_init.sql:129`), the activity list prints "@handle via client", comments do the same (`Comments.tsx:131`), and an item carries the agent's name through `agentOf` in `worker/src/collections/serialize.ts`, which leaves out Menagerie's own apps.

The "ask" step has one more gap. `Ask.tsx` is a prompt, confirm and choose dialog. It is not an agent ask. Nothing in the web app starts an agent on a collection.

## Decisions (Proposed)

1. **A run is the unit of agent work.** Proposed. The server assigns it: writes by one client for one person, with no gap longer than a set idle time, share a run. The idle time is a proposal of 10 minutes. An agent may pass a label (what it was asked) on any write. The run ID goes on each activity row. Agents get no new required step, so an agent that knows nothing about runs still produces them.
2. **Undo is by run, and it is safe to give to agents.** Proposed. `restore` accepts a run as well as a Recently deleted entry. Undo reverses adds, removals, moves, and item-field edits; a thing a person changed after the run is skipped and named in the result. This extends decision 4 of plan 62 and adds no tool to plan 63's count. An agent may undo its own runs and no one else's.
3. **No proposal queue.** Proposed. A mode where an agent's changes wait for approval is left out. Decision 4 of plan 62 chose undoable over confirmed, and run undo gives the same protection with one mechanism. The add-only case is covered by the `contribute` role (decision 5).
4. **Pointing is a handoff of IDs, started from the page.** Proposed. "Ask an agent" on a collection's More menu and on the selection bar produces text that carries the collection's ID and title, the selected item IDs, and the MCP address. Plan 67's message stays for embedding hosts. The same menu work delivers #118.
5. **An agent can be limited to named collections, with a role.** Proposed. A connection or token may carry a list of collections and a role for each: view, `contribute` (#117: add things, change or remove only its own), or edit. The default for a new connection stays "acts as the person" unless the owner decides otherwise (decision 4 for the owner).
6. **Menagerie stays bring-your-own-agent.** Proposed. The Worker calls no model. See "Menagerie runs no model of its own".
7. **A standing request is a field on the collection, run by the person's agent.** Proposed. A collection gains a `brief`: what belongs in it, from where, and how often to look. The collection page shows who last ran it, from the runs. Menagerie does not schedule anything.
8. **One MCP App, after runs exist.** Proposed. A `ui://` resource that shows a run's result with its undo, attached to the results of the write tools. Plan 14's reopen condition for this is met on paper and not yet by a test.
9. **Plan 14 is overturned in one part.** Proposed. The iOS and Android apps become the system and assistant surface: intents, search index, widgets, notifications, and an offline save queue. Rendering a collection stays a web view. See "Native apps".
10. **Plan 63 is built as written, after phases 1 and 2.** Proposed. Runs and limits add no tool, so they do not disturb its count.

## What others ship

Read on 2026-12-25. Each claim is from the page linked.

- **Raindrop** has a hosted MCP server over Streamable HTTP with OAuth 2.1. On the free plan text and semantic search are not available over MCP. The tool list includes `find_misplaced_bookmarks`, `find_mistagged_bookmarks`, `merge_collections`, and `delete_bookmarks`, which moves to Trash. The page lists Claude, ChatGPT, Gemini, Perplexity, VS Code and Cursor among supported clients. ([help.raindrop.io/integrations/mcp](https://help.raindrop.io/integrations/mcp))
- **Are.na** has a hosted MCP server at `mcp.are.na/mcp` with OAuth. It "exposes one tool per API endpoint, generated from the OpenAPI spec, plus a few composite tools such as `searchAndConnect` and `channelDigest`". That is Menagerie's construction. ([are.na/developers/resources/mcp](https://www.are.na/developers/resources/mcp))
- **mymind** has an API and MCP in beta. A key is Read only or Full access. The page warns that giving Full access to an agent "may result in data loss" and says more granular access controls are being worked on. ([mymind help](https://mymind.helpscoutdocs.com/article/108-api-and-mcp-extensions))
- **Notion** runs its own agents. Custom Agents run on schedules or triggers, each with its own permissions; Notion Agent inherits the person's permissions. The page says "Every agent run is logged, and all changes are reversible" and that Custom Agents are priced under Notion's credit system. ([notion.com/product/agents](https://www.notion.com/product/agents))
- **Letterboxd** has "a private API that we selectively offer to partners", and supports Siri Shortcuts and `x-callback-url`. ([letterboxd.com/faq](https://letterboxd.com/faq/))
- **MCP Apps** "are currently supported by Claude, Claude Desktop, VS Code GitHub Copilot, Microsoft 365 Copilot, Goose, Postman, MCPJam, and Archestra.AI". An app is an HTML resource the host renders in a sandboxed iframe, and the host controls which tools the app may call. ([MCP Apps overview](https://modelcontextprotocol.io/extensions/apps/overview))
- **Apple.** "With the Siri AI Developer Preview, Siri can use your app's custom app intents and entities to respond to complex requests people make using natural language." An intent is offered with the `@AppIntent(.tool)` macro. The preview is on "iOS, iPadOS, macOS, and visionOS on devices that support Apple Intelligence", and "the App Intents API and Siri functionality may change". Onscreen context can be given for custom app entities. ([Bringing custom actions and content to Siri](https://developer.apple.com/documentation/appintents/bringing-custom-actions-and-content-to-siri)) The framework page says App Intents make content and actions available to Siri, Spotlight, Shortcuts and widgets. ([App Intents](https://developer.apple.com/documentation/appintents))
- **Android.** AppFunctions lets apps "behave like on-device MCP servers". It is "available on devices running Android 16 or higher". Calling another app's functions needs a privileged permission "which Android grants only to authorized system assistants". Using them with Gemini requires registering through the Connected Apps Platform developer preview. The overview page is labeled experimental. ([AppFunctions overview](https://developer.android.com/ai/appfunctions)) The Jetpack library's 1.0.0 is stable, dated November 18, 2026. ([appfunctions releases](https://developer.android.com/jetpack/androidx/releases/appfunctions))

Not confirmed:

- **Google Maps.** Search results from third-party sites say Ask Maps can search a person's saved lists since November 2026. No Google page was opened, so this plan does not rely on it.
- **Sublime and Beli.** Nothing was confirmed. The search for Sublime returned a different product of the same name.
- **The MCP client matrix.** The community-maintained [matrix](https://modelcontextprotocol.io/extensions/client-matrix) was opened, and its check marks did not survive text extraction. Per-host support beyond the overview's sentence is unverified, including ChatGPT's.

What follows from the pages:

- Notion has runs, logs and reversal, inside a workspace product with its own metered agents. Raindrop and mymind have agent access with a trash and an all-or-nothing key. None of the collection pages read describes a per-collection limit for an outside agent, or a run a person undoes whole. mymind names the per-collection limit as unbuilt.
- Menagerie's position that fits no one else's is the shared collection: friends and an agent in one list, each change attributed. That is in the product's own home page line, "curate together, with your friends and agents".

## Cases from the record

**The dead link on the home page.** On 2026-12-25 the signed-out home page says "See one: collections kept by @menagerie." and `https://menagerie.fyi/@menagerie` answers "Not found". The seed script exists (`worker/scripts/seed-menagerie.mjs`); running it against production is an owner task in its own header comment. #129 is open and plan 62's phase 4 exit test (`curl` on that address prints 200) fails. A first visitor who follows the product's one example reaches an error.

**Paste before sign-in works.** The same visit: pasting `https://en.wikipedia.org/wiki/Rope_(film)` into the home page field drew a card titled "Rope (film) - Wikipedia" with "Sign in, and it's in your Saved." The card was labeled Link, not Film. One sample; whether the narrow signed-out resolve is meant to type a Wikipedia film page is not checked here. At 390 pixels wide the page did not scroll sideways.

**Seven issues are open and finished.** PRs #236, #238, #239 and #243 merged the work for #107, #120, #126, #127, #128 and #229 and left them open, and #104 is met by plans 68 and 69 and `entityMeta`. Two more, #225 and #226, have only a part left that can no longer be done or that owner-tasks calls optional. That is 9 of 32 open issues. The dispositions below give the evidence for each.

**The iOS app is past plan 14 already.** Plan 14 says "the four clients need only the resolve and add-items calls" and lists "a client needs a fourth API call" as a reopen condition. `MenagerieAPI.swift` in `apple/MenagerieKit` now has eight public calls (resolve, saved collection, collections, add items, me, entity, anchors, create entity). The app has a home screen, guides with picture in picture (`Guide.swift`, 677 lines), and an item view with Details and Links tabs. `apple/Menagerie/Sources` is 1,554 lines by `wc -l`. `apple/README.md` still says "The app is a host, not a product". Android has `ItemActivity`, and its README says "Nothing in the app opens it yet". The condition is met; the plan was not reopened.

**Plan 63 is not started.** Its commit (01717f9) adds the plan only. The spec has 88 `x-mcp-tool` entries today by `grep -c`, against the 84 plan 63 counted and its target of 39. Recast or DreamCast is still named in 13 non-test files under `worker/src` and `worker/app`.

## Menagerie runs no model of its own

The alternative is an agent inside the product: a field on a collection where a person types a request and Menagerie's own model does the work.

What it would give: the ask step for a person with no agent host, and a scheduler for standing requests.

What it would cost, from the record:

- The Worker has no model binding and no provider key today (no match for a provider or `env.AI` in `worker/src`). Adding one makes Artifact pay per request for every person's use. #122 (a public page of what Menagerie costs to run) would have to come first, with a cap per person.
- Saved pages are untrusted text. Today a person's own agent reads them under that host's protections and that person's account. An in-product agent moves the exposure to Artifact, for every account.
- The home page line is "curate together, with your friends and agents" (`About.tsx`). Notion sells its own agents by credit. Being the collection that any agent can work in costs Artifact nothing per request.

Recommendation: no in-product model. The ask step is covered by pointing (decision 4), and standing requests by the brief (decision 7). This is decision 2 for the owner.

## Phases

Order: 0, 1, 2, N1, 3, 4, N2, 5, N3, N4. The native stages are specified in the next section. Every exit test's script name or route that does not exist yet is a proposal.

### Phase 0. Close what is finished, and fix the example link

Loop step: none; it restores the first visit and the record. Depends on nothing.

- 0.1 The home page and About show the `@menagerie` line only when the account exists, until the seed is run. One PR. The owner task (sign in as the account, run `seed-menagerie.mjs` against production) closes #129.
- 0.2 Close #104, #107, #120, #126, #127, #128 and #229 with the evidence in the dispositions. Close #225 and #226 if the owner agrees (decision 8). No code.
- 0.3 Add index rows for plans 64, 71, 72 and 73 to [00](00-summary.md), and change `apple/README.md`'s "host, not a product" line if decision 9 is taken. One PR.

**Exit test.** `curl -s -o /dev/null -w '%{http_code}\n' https://menagerie.fyi/@menagerie` prints 200, or `curl -s https://menagerie.fyi/ | grep -c 'kept by @menagerie'` prints 0. `gh issue list -R arfct/menagerie --state open --json number --jq length` prints 25 or fewer (32 less the seven).

### Phase 1. A run is one entry a person can read and undo

Loop step: shape and keep. Depends on nothing. Spans sessions; four PRs.

- 1.1 The run. A `run` row (person, client, started, last write, label, undone at) and a `run_id` on `activity`. The server assigns it by the idle rule in decision 1. Writes by a signed-in person in the web app get no run. One PR with a migration.
- 1.2 Reading it. `collection_activity` gains grouping by run: one entry with counts by verb and the first few things, which the `Activity` schema's `targets` already allows. The collection page shows "Claude: added 14, noted 9, removed 2", opening to the rows. The bell gets one line per finished run on a collection the person owns. One PR.
- 1.3 Undo. `restore` accepts a run. Adds are removed without going to Recently deleted, removals are restored, moves are reversed. For item-field edits (note, tags, status, metadata) the activity row's `attrs` records the prior value from this PR on, so only runs made after it are fully undoable. Reorders restore the order saved at the run's first reorder. A thing changed by a person after the run is skipped and listed. Spans sessions.
- 1.4 Watching. While a collection page is visible, it asks for activity past its last `seq` on an interval and refetches on a change. The interval is a proposal of 5 seconds while a run is open and none otherwise. This amends the "Nothing polls" rule in `refresh.ts`. One PR.
- 1.5 The five browser tests of plan 62 item 4.5, which are not built (no `test:e2e` script exists). A sixth covers this phase. Spans sessions.

**Exit test.** `npm test -w worker -- runs` passes a test that, with one agent token, adds three things and removes one through `/mcp`, reads one run with counts 3 and 1 from the grouped activity, calls `restore` with the run, and finds the collection's item IDs equal to the set before. `npm run test:e2e` passes a browser test that keeps a collection page open, makes the same writes from a second client, and sees the run's entry appear without a focus change.

### Phase 2. A person points an agent at what is on screen, and limits it

Loop step: save and shape. 2.1 depends on nothing; 2.3 depends on 2.2. Spans sessions.

- 2.1 "Ask an agent" on a collection's More menu and the selection bar (`$handleAt.$slug.select.tsx`). It copies a request that names the collection by ID and title, the selected item IDs, and the MCP address, with room for the person's words. An "API" item beside it shows the same IDs as a `curl` line (#118). One PR.
- 2.2 The `contribute` role (#117): add things, change or remove only your own. `roleFor`, the share sheet preset, the item routes, the spec. One PR.
- 2.3 Limits. A connection or personal token may carry collections and a role for each. Settings shows each agent with what it can reach and its last run. Anything outside the list answers as it does for a stranger. Spans sessions.
- 2.4 A thing's page lists the collections the viewer can see it in (#116), so "where is this kept" has an answer for a person and for `get_entity`. One PR.

**Exit test.** `npm test -w worker -- agent-limits` passes: a token limited to collection A with `contribute` adds to A (200), fails to change an item another person added to A (403), and gets 404 for collection B, which its person owns.

### Phase 3. Plan 63's tool set

Loop step: none directly. As written in [63](63-types-declare-their-mechanisms.md). Depends on phases 1 and 2 only in that it merges their parameters into the renamed tools. Spans sessions.

**Exit test.** Plan 62's phase 3 exit test, unchanged.

### Phase 4. A collection carries a standing request

Loop step: keep. Depends on phase 1 (the collection page reads who last ran it from runs). One PR for 4.1 and 4.2.

- 4.1 `brief` on a collection: text, set in the collection's settings and returned by `get_collection`. An MCP prompt `keep_current` takes a collection and returns the brief with the collection's current contents and the date of the last run. It joins the three prompts that exist (`import_from`, `rank_my`, `plan_trip`).
- 4.2 The collection page shows "Kept current by Claude, last run 3 days ago" when a run carries the brief's label.
- 4.3 The skill (`agents/claude/skills/menagerie/SKILL.md`) says how to schedule `keep_current` in hosts that can schedule. Webhooks and `subscriptions/listen` exist for hosts that react to changes. Which hosts can schedule is not established here.

**Exit test.** `npm test -w worker -- brief` passes: a collection with a brief returns it from `get_collection` and from the `keep_current` prompt, and a run labeled with it sets the collection's last-kept time.

### Phase 5. One MCP App: a run's result in the host

Loop step: shape. Depends on phase 1. Spans sessions.

- 5.1 A `ui://` resource that draws a run: the things added and changed, with Undo, using the `renderers` package. Attached to the results of `add_items` and the other bulk writes.

**Exit test.** In one host from the MCP Apps overview's list, `add_items` draws the run and its Undo calls `restore`; the session is recorded in plan 06. Which host, and a local harness for CI, are chosen when the phase starts. Whether the app can show live Menagerie pages or must carry its own bundle is not known and is the phase's first question.

## Native apps

### What changes from plan 14

Plan 14's steelman declined "lists shown natively, offline, with a Swift renderer per type" because it "would also be a second product with a second renderer system". That stands. No type gets a Swift or Kotlin renderer.

What changes is the sentence "the app is a host, not a product". Three inputs moved: the reopen condition on API calls is met; the phone's assistant reaches apps through intents; and the home screen, guides and item view already exist. The app's job becomes the things a web page cannot do on a phone: be callable by the assistant, be found in system search, sit on the Home Screen as a widget, notify, and take a save with no connection.

| Native | Stays web |
|---|---|
| Share sheet and Safari extension (built) | A collection's page and every type's renderer |
| App Intents and App Functions | Editing, sharing, ranking, comments |
| System search index of the person's things | The Add flow's confirm screen (a web view, as now) |
| Widgets and controls | Settings, agents, import, export |
| Notifications | |
| A list of the person's collections, read from a cache | |
| The item view with Details and Links (built on iOS) | |
| A save queue for when there is no connection | |

### Guideline 4.2

The guideline reads: "Your app should include features, content, and UI that elevate it beyond a repackaged website. If your app is not particularly useful, unique, or 'app-like,' it doesn't belong on the App Store." 4.2.2 adds that apps "shouldn't primarily be marketing materials, advertisements, web clippings, content aggregators, or a collection of links". ([App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/))

Plan 14's answer was the share extension and the Safari extension. Today's app is a home screen whose main button opens Safari, plus guides. That is the thin case the guideline describes. Stage N1 and N2 are the answer this plan gives: actions the system can run, the person's own things in system search, and a native list that works offline. Whether the app has been submitted for review is not established here; `apple/README.md` describes TestFlight only.

### Stages

Each uses the token the app already holds in the App Group (OAuth with PKCE, plan 14).

**N1. iOS: intents.** Loop step: save. One PR for the intents, one for the test.

- Intents: Save to Menagerie (a URL or text, an optional collection; `resolve` then `addItems`), Find in Menagerie (the search route from #238), Open Collection, Add to Collection. Entities: Collection and Thing, with queries backed by `collections` and search. App Shortcuts for the first two.
- The same intents carry `@AppIntent(.tool)` under an availability check for the Siri AI preview. The deployment target is iOS 17.4; the preview API may change, per Apple's page.
- Writes carry the app's own client, which `agentOf` does not label as an agent. A save through an intent is recorded as the person's and makes no run (a proposal). Which assistant asked is not available to the app.
- Needs from the Worker: nothing new. Search, resolve, collections and add items exist.

**Exit test.** `xcodebuild test` on the Menagerie scheme passes a test that performs the Save intent against the dev Worker and finds the thing in Saved. On a device, the Shortcuts app runs "Save to Menagerie" with a URL and the thing appears on the web.

**N2. iOS: the person's things on the phone.** Loop step: keep. Spans sessions.

- A native list of collections, and of a collection's things as rows (title, type, picture), from a local cache. A row opens the existing item view; "Open" shows the web page.
- Core Spotlight indexes the cached collections and things.
- Offline scope: the cache is read-only, and saves queue in the App Group inbox that already holds images and files, sent with `Idempotency-Key` (built, `worker/src/api/idempotency.ts`) when a connection returns. No offline edits. That waits on #274, which asks how two people diverge and reconcile; a read cache and an append-only queue need no answer to it.
- Needs from the Worker: a way to ask "what changed since `seq`" across the person's collections. The feed and per-collection activity exist; one route that returns changed collection IDs since a cursor is a proposal.

**Exit test.** In airplane mode the app lists collections, opens an item, and accepts a share; with the connection back the saved thing appears once on the web. A system search for a saved thing's title shows it.

**N3. iOS: notifications and widgets.** Loop step: share and keep. Spans sessions.

- Push for what the bell shows: a friend request, a collection shared with the person, a finished agent run (phase 1).
- Widgets: one collection, and Saved. A control that saves the clipboard.
- Needs from the Worker: a device-token table and route, and APNs sending with an Apple key (an owner task). No push code exists in `worker/` today.

**Exit test.** A second account shares a collection with the test account and the phone shows a notification that opens that collection.

**N4. Android.** Loop step: save and keep. Spans sessions.

- AppFunctions mirroring N1's four intents, on Android 16 and later (the app's `minSdk` is 31, so older devices keep the share sheet only).
- A list screen that opens `ItemActivity`, which exists and is unopened.
- Publishing to Gemini needs the Connected Apps Platform preview, which is applied for. That is decision 7 for the owner.
- Needs from the Worker: the same as N1 and N2.

**Exit test.** `adb shell cmd app_function list-app-functions --package` with the app's package name (the command Android's page gives) lists the four functions, and a call to the save function from one of the testing tools that page lists saves a URL that appears on the web.

**macOS does not earn a stage.** On a Mac the agent hosts are desktop apps and editors that connect to `/mcp` directly, and capture is the browser extension. The intents from N1 are written so a later Mac target can reuse them. Reopens if the Siri AI preview on macOS becomes a way people reach apps and Menagerie has people asking for it.

## Every open issue

32 open issues in `menagerie-open-issues.json` on 2026-12-25. "Evidence" says how the state was established.

| # | Title, short | Disposition |
|---|---|---|
| 27 | Verify Claude Code over MCP locally | Waiting on a person. The one item left concerned the confirmation gate, which decision 4 of plan 62 removed (no `confirm` in `worker/src/mcp`). Close after one local connect, listed in owner-tasks |
| 99 | Marbles as karma | Later. Decision 7d of plan 62 schedules it after the test with people |
| 101 | @-mentions in notes | Later. No `mention` handling in `worker/src` or `worker/app` |
| 102 | Ratings and review count | Later. `aggregateRating` is dropped in `worker/src/resolvers/ld.ts`; ratings reach a thing through its links (plan 55). Not checked in the interface |
| 103 | More linting with Biome | Later. No loop step |
| 104 | Shareable public entities with metadata | Close as done. Plans 68 and 69 are Built; `entityMeta` in `worker/app/lib/meta.ts` sets title, description, URL and image. The rendered card is owner task #30 |
| 107 | Import a Google Maps list | Close as done. PR #239, merged 2026-11-15; `import_google_maps_list` is in the spec |
| 116 | A thing's page lists its collections | Do in phase 2 (2.4). Not started: nothing in `EntityDetail.tsx` or the spec |
| 117 | A `contribute` role | Do in phase 2 (2.2). Not started |
| 118 | An "API" item in every More menu | Fold into phase 2 (2.1) |
| 119 | A CLI from the spec | Later. Agents use `/mcp`; nothing in this plan needs it |
| 120 | Search | Close as done. PR #238; `search` is in the spec and `/search` is a route |
| 121 | Link things keep readable text | Later. Not started. It is the precondition for search by meaning, which Raindrop offers on its paid plan |
| 122 | Public page of running costs | Later. Becomes first if the owner chooses an in-product model (decision 2) |
| 123 | Pin a thing to the top | Later. Not started |
| 124 | Presentation mode | Later. Not started |
| 126 | Paste before signing in | Close as done. PR #243; `PastePreview.tsx`; seen working on production today |
| 127 | One sentence at first save, collection, friend request | Close as done. PR #243; the lines are in `AddFlow.tsx` and `new.tsx`. Read in code, not seen signed in |
| 128 | "Save from anywhere" card | Close as done. PR #243; `SaveAnywhere.tsx`. Read in code, not seen signed in |
| 129 | Real collections kept by @menagerie | Waiting on a person: run the seed on production. Phase 0 (0.1) hides the link until then |
| 130 | Groups as a share target | Later, partly done. Six group tools are in the spec and the share dialog draws group grants; #131's last comment says the share target is still open. The picker was not verified |
| 131 | Invite by email or phone | Later, partly done. Email is built (plan 44, #146). Phone waits on phone sign-in |
| 134 | Guards for shared things' aliases and pictures | Later. Plan 50 settled the canonical-source half. Fold the rest with #228 |
| 225 | Private writing is personal scope | Close as done if the owner agrees (decision 8). The code items are done per the 2026-11-22 comment; the row counts before and after the migration were not reported |
| 226 | Production hardening | Close as done if the owner agrees (decision 8). The Worker sends HSTS; it is not set at the zone, which owner-tasks calls optional |
| 228 | Writes to shared records | Later, partly done. Steps 2 to 4 are done; step 1 (aliases kept on the caller's item) is not |
| 229 | An edit carries marks, heart, anchors | Close as done. Its comment says fixed by #236 (463772f) |
| 234 | D1 Time Travel restore drill | Waiting on a person |
| 235 | 5xx alert in Cloudflare | Waiting on a person |
| 270 | Feedback dialog scroll, and feedback on a phone | Later. PR #271 fixed the scroll. Open for how to start feedback on a phone, and an iPhone check; do the check with #283 |
| 274 | Decentralization | Later. Research. N2's offline scope is chosen so it does not depend on the answer |
| 283 | Detail views on a real iPhone, and printing | Waiting on a person |

Counts: 9 close as done (two of them subject to decision 8), 3 in phase 2, 5 waiting on a person, 15 later.

## Decisions for the owner

1. **Do runs and pointing come before plan 63?** Recommendation: yes. They add no tool, so plan 63's count is unaffected, and they are the difference a person can see. The alternative keeps decision 1 of plan 62 as taken: plan 63 first, and the six checks stay as they are until it lands.
2. **Does Menagerie run a model?** Recommendation: no. The alternative needs a provider key, a cap per person, #122 first, and it moves the risk from text in saved pages onto Artifact.
3. **Is plan 14's "host, not a product" overturned for the system surfaces?** Recommendation: yes, with rendering kept on the web. The alternative leaves Menagerie out of Siri and Gemini and leaves the 4.2 risk where it is.
4. **What can a newly connected agent reach?** Recommendation: everything the person can, as now, with the limit offered at connection and in Settings. The alternative, limited by default, is safer and makes the first request fail until the person grants a collection.
5. **May an agent undo?** Recommendation: its own runs only. The alternative, undo in the web app only, is stricter than decision 4 of plan 62 needs, since undo is itself undoable by restoring.
6. **Who runs the `@menagerie` seed, and when?** Recommendation: the owner, before phase 1 starts. Until then 0.1 hides the link.
7. **Apply for the Connected Apps Platform preview?** Recommendation: apply now, build at N4. Applying late delays Gemini by the length of the review, which is not known.
8. **Close #225 and #226 with their unmet parts written in the closing comment?** Recommendation: yes. The alternative is to set HSTS at the zone and accept that the migration's row counts can no longer be reported.
9. **When is the test with five people (plan 62, phase 4)?** Recommendation: after phase 0, without waiting for phase 1. It needs no code, and it is the only source for what to cut from this plan.

## Steelman: finish the platform, and keep the apps thin

Decision 1 of plan 62 was taken on 2026-11-15 with the same facts about the loop. Plan 63 is specified, its exit test is written, and a smaller tool list makes every agent call cheaper on every host. Runs, limits and briefs are new surface on a product no outside person has yet been asked to use. Native work doubles the places a change must land, and plan 14 was right that each addition is a second product by degrees. On that view the next step is plan 63, then the test with people, and this plan waits for what they say.

The assumption that fails is that the test with people is neutral about agents. The home page promises agents in its first line. A tester who connects one today sees a flat list of changes, cannot take them back, and cannot hold the agent to the collection they shared. The test would measure a loop with its most advertised part unfinished. For the apps, the assumption that fails is that the front doors are still thin: the iOS app is 1,554 lines with eight API calls and nothing the system can call.

## Calibration

Certain: the run does not exist. `grep -rn 'run_id\|batch_id\|changeset' worker/src spec` returns nothing at 6cb8ad0.

Gray:

- The 10-minute idle rule will sometimes join two requests or split one. A label passed by the agent corrects it only when the agent passes one.
- Undo of field edits depends on recording prior values, which starts at the PR that adds it.
- Whether an MCP App may show a live Menagerie page is unknown.
- The Siri AI API is a preview and may change. N1's plain intents work without it.
- Whether any host schedules a prompt reliably enough for a standing request is unknown; phase 4 is small because of that.
- The signed-in web app was not seen. Everything said about signed-in screens is read from code.
- The native apps were not built or run for this plan.
- The claim that no collection product offers a per-collection limit or a run a person undoes rests on five pages, not on using the products.

## Not in this plan

- New types, and the second made-from type (plan 63).
- A proposal queue (decision 3).
- An in-product model, and search by meaning.
- Offline edits and sync (#274).
- A Swift or Kotlin renderer for any type.
- A macOS app.
- Marbles (#99), mentions (#101), pins (#123), presentation mode (#124), the CLI (#119).
- Time and effort estimates. The record gives no basis for them.

## Reopens when

- The test with five people shows nobody connects an agent. Then phases 1, 2, 4 and 5 fall behind the loop gaps they do report.
- A host ships its own run and undo for MCP writes. Then 1.2 and 1.3 shrink to feeding it.
- Apple or Google documents a way for the phone's assistant to use a remote MCP server. Then N1 and N4 are weighed against doing nothing.
- App Review rejects the app under 4.2 after N1 and N2.
- #274 concludes that collections should be held on the device. Then N2's cache becomes the store and its scope is redrawn.
- People ask for an agent and have no host to bring. Then decision 6 is reopened with #122.

After phase 2 a person can hand an agent one collection, watch it work, read what it did as one entry, and take it back, and after N1 the same collection answers to the assistant on their phone.
