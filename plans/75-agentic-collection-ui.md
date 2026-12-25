# An agent's work is a run a person can read, undo, and limit

_Amended 2026-12-25 with the owner's replies to decisions 1 to 3 ("The owner's replies" below): the native apps left this plan for [76](76-native-apps.md), whether Menagerie runs a model is recorded as open, and runs and pointing are defined where they first appear._

_Amended again 2026-12-25 with the owner's second replies ("The owner's second replies" below): phases 1 and 2 are written out as plans [77](77-agent-runs.md) and [78](78-pointing-and-limits.md), and are planned, not scheduled. Their detail moved there. This plan keeps the summary of each._

_Plan 75. 2026-12-25. Proposed. Read against the code at 6cb8ad0, the 32 open issues as of today, the production site signed out, and the pages cited under "What others ship". Follows [62](62-review-and-next-steps.md) (the current roadmap and the owner's nine decisions) and [63](63-types-declare-their-mechanisms.md) (the tool set). Siblings: [77](77-agent-runs.md) and [78](78-pointing-and-limits.md) (phases 1 and 2, written out), [76](76-native-apps.md) (the native apps, moved there), [06](06-agents-and-mcp.md) (the agent surface), [67](67-embed-context.md) and [70](70-framed-shell.md) (a page inside a host), [41](41-unified-save.md) (the share sheet), [owner-tasks](owner-tasks.md)._

## Summary

Connecting an agent to a collection is no longer a difference. Raindrop, Are.na, mymind and Notion each document a hosted MCP server today. What none of the pages read for this plan shows is a collection where a person can see an agent's work as one unit, take it back in one action, limit the agent to one collection, and share the result with friends who see who did what. Menagerie already stores the facts this needs: every write through an OAuth client records the client that made it (a personal token's writes do not; plan 77 says what that changes), removals go to Recently deleted for 30 days, and each collection has an activity list. It lacks the unit. This plan adds it and orders the work around it.

Two words are used throughout and mean this:

- **A run** is everything one agent changed in answer to one request, kept together as a single entry. Example: a person asks Claude to "add the restaurants from this article to my Tokyo list and note which need a booking". Today the collection's activity shows 23 separate lines. With runs it shows one, "Claude: added 14, noted 9", which opens to the 23 lines and has one Undo that reverses all of them.
- **Pointing** is telling an agent which collection or which things a request is about, from the page, without typing an ID. Example: a person selects five films in a collection and chooses "Ask an agent". Menagerie copies a request that already names the collection and those five items by ID, and the person pastes it into their agent and adds what they want done.

The recommendation, in order:

1. **Phase 0, startable tomorrow.** The home page links to `@menagerie`, which answers 404 in production. Fix that, close the seven issues that are finished, and add the four missing index rows.
2. **Phase 1. Runs.** The server groups an agent's writes into a run. The collection page shows a run as one entry, updates while it happens, and undoes it whole. Written out in [77](77-agent-runs.md).
3. **Phase 2. Pointing and limits.** "Ask an agent" on a collection and on a selection hands over the IDs. An agent can be limited to named collections, with a `contribute` role (#117) for add-only access. Written out in [78](78-pointing-and-limits.md).
4. Then plan 63's tool set, a standing request per collection, and one MCP App.

The native apps are no longer part of this plan. The owner decided on 2026-12-25 that they are to be proper native apps, planned now and built all at once, later. That plan is [76](76-native-apps.md).

Phases 1 and 2 are planned and not scheduled. On 2026-12-25 the owner asked for plans of runs and pointing and said not to build them yet. Plans 77 and 78 are those plans, and building either needs his word.

No phase of this plan has Menagerie run an AI model. Whether it should is open: the owner's reply was "Not yet, but we're investigating that", and Artifact is investigating. The section "No phase here runs a model; whether Menagerie should is open" keeps the facts for that investigation and says what in this plan would change.

If only the largest things could be built, there are two: runs with undo (phase 1), and pointing with a per-collection limit (phase 2). An earlier version of this plan named App Intents on iOS as a third. It moved to plan 76 with the rest of the native work, which is built as one effort. Phase 0 is small enough to do in any case.

Nine decisions were put to the owner. He replied twice on 2026-12-25. Decision 2 is answered as not yet, and decision 3 as yes. Decision 1 is not taken: he first asked what the two terms mean, then asked for plans of both and said not to build them yet. They are listed under "Decisions for the owner", each with a recommendation or its answer.

Loop steps (plan 62's own decision 3, "Every new plan names the loop step it moves"): phase 1 moves shape and keep; phase 2 moves save and shape; phase 4 moves keep; phase 0 and phase 3 move none directly.

## The received view, and the thesis

The received view is plans 06, 14 and 62 read together. Menagerie's agent surface is the API as MCP tools, an agent acts as the connected person, and safety comes from making every agent action undoable (plan 62, decision 4). The native apps are "Four front doors to one Add flow, each a few hundred lines, and the website stays the product" (plan 14's closing line). Platform work comes first (decision 1): plan 63 before the test with people.

That view was right about the server and is still right about rendering. Two of its inputs have changed.

First, the tool surface is now common. The look outward below found four collection products with documented MCP servers. A person choosing where to keep things with an agent can no longer be won by "it has MCP".

Second, the phone's assistant reaches apps through the app, and has no documented path to a remote MCP server in the pages read. Apple's page says "Siri can only find content and perform actions you make available explicitly", through App Intents. Android's page calls AppFunctions "the mobile equivalent of tools within the Model Context Protocol". A product with no intents is absent from the agent on the phone. Plan 76 acts on this.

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

Attribution is the part already done, for OAuth clients. The `activity` table has `via_client_id` (`worker/migrations/0001_init.sql:129`), which is left null for a personal token (plan 77, "What the code does today"). The activity list prints "@handle via client", comments do the same (`Comments.tsx:131`), and an item carries the agent's name through `agentOf` in `worker/src/collections/serialize.ts`, which leaves out Menagerie's own apps.

The "ask" step has one more gap. `Ask.tsx` is a prompt, confirm and choose dialog. It is not an agent ask. Nothing in the web app starts an agent on a collection.

## Decisions (Proposed)

1. **A run is the unit of agent work.** Proposed. The server assigns it: writes by one agent connection for one person share a run until the connection has been quiet for a set time, proposed as 10 minutes. Each write answers with the run's ID, and an agent may pass it back, or ask for a new run, with a label (what it was asked). The run ID goes on each activity row. Agents get no new required step, so an agent that knows nothing about runs still produces them. Detail: [77](77-agent-runs.md).
2. **Undo is by run, and it is safe to give to agents.** Proposed. `restore` accepts a run as well as a Recently deleted entry. Undo reverses adds, removals, moves, reorders, edits to items and to a collection's own fields, and marks; a change someone made after the run is kept and named in the result. Sharing, comments and hearts are listed and not reversed. This extends decision 4 of plan 62 and adds no tool to plan 63's count. An agent may undo its own runs and no one else's. The table of every write and what Undo does with it is in [77](77-agent-runs.md).
3. **No proposal queue.** Proposed. A mode where an agent's changes wait for approval is left out. Decision 4 of plan 62 chose undoable over confirmed, and run undo gives the same protection with one mechanism. The add-only case is covered by the `contribute` role (decision 5).
4. **Pointing is a handoff of IDs, started from the page.** Proposed. "Ask an agent" on a collection's More menu and on the selection bar produces text that carries the collection's ID and title, the selected item IDs, and the MCP address. Plan 67's message stays for embedding hosts. The same menu work delivers #118. Detail: [78](78-pointing-and-limits.md).
5. **An agent can be limited to named collections, with a role.** Proposed. A connection or token may carry a list of collections and a role for each: view, `contribute` (#117: add things, change or remove only its own), or edit. The default for a new connection stays "acts as the person" unless the owner decides otherwise (decision 4 for the owner). Detail: [78](78-pointing-and-limits.md).
6. **The phases of this plan are built for an agent the person brings.** Proposed. No phase has the Worker call a model. Whether Menagerie should run one is open and under investigation (the owner's reply to decision 2). See "No phase here runs a model; whether Menagerie should is open".
7. **A standing request is a field on the collection, run by the person's agent.** Proposed. A collection gains a `brief`: what belongs in it, from where, and how often to look. The collection page shows who last ran it, from the runs. Menagerie does not schedule anything in this plan.
8. **One MCP App, after runs exist.** Proposed. A `ui://` resource that shows a run's result with its undo, attached to the results of the write tools. Plan 14's reopen condition for this is met on paper and not yet by a test.
9. **Plan 14's "host, not a product" is overturned.** Taken by the owner on 2026-12-25, and further than this plan proposed: the apps are to be proper native apps, built all at once, later. This plan proposed system features around a web view. [76](76-native-apps.md) is the plan.
10. **Plan 63 is built as written, after phases 1 and 2.** Proposed. Runs and limits add no tool, so they do not disturb its count. The owner has not chosen this order (decision 1 for the owner).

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

**The iOS app is past plan 14 already.** Plan 14 says "the four clients need only the resolve and add-items calls" and lists "a client needs a fourth API call" as a reopen condition. `MenagerieAPI.swift` in `apple/MenagerieKit` now has eight public calls (resolve, saved collection, collections, add items, me, entity, anchors, create entity). The app has a home screen, guides with picture in picture (`Guide.swift`, 677 lines), and an item view with Details and Links tabs. `apple/Menagerie/Sources` is 1,554 lines by `wc -l`. `apple/README.md` still says "The app is a host, not a product". Android has `ItemActivity`, and its README says "Nothing in the app opens it yet". The condition is met; the plan was not reopened until [76](76-native-apps.md).

**Plan 63 is not started.** Its commit (01717f9) adds the plan only. The spec has 88 `x-mcp-tool` entries today by `grep -c`, against the 84 plan 63 counted and its target of 39. Recast or DreamCast is still named in 13 non-test files under `worker/src` and `worker/app`.

## No phase here runs a model; whether Menagerie should is open

The owner's reply to decision 2, on 2026-12-25: "Not yet, but we're investigating that." So the phases below are written for an agent the person brings, and the question of an agent inside the product is open. Artifact is investigating it. This plan does not say who is doing that or how, because the record does not.

The thing being investigated is an agent inside the product: a field on a collection where a person types a request and a model that Menagerie runs does the work.

What it would give: the ask step for a person with no agent host, and a scheduler for standing requests.

Facts from the record, as inputs to the investigation:

- The Worker has no model binding and no provider key today (no match for a provider or `env.AI` in `worker/src`). Adding one makes Artifact pay per request for every person's use. #122 (a public page of what Menagerie costs to run) would come first, with a cap per person.
- Saved pages are untrusted text. Today a person's own agent reads them under that host's protections and that person's account. An in-product agent moves the exposure to Artifact, for every account.
- The home page line is "curate together, with your friends and agents" (`About.tsx`). Notion sells its own agents by credit. Being the collection that any agent can work in costs Artifact nothing per request.

What in this plan would change if the answer becomes yes, checked against the design above:

- **Runs apply unchanged, on one condition.** Decision 1 assigns a run to "writes by one client for one person", and item 1.1 gives no run to writes a signed-in person makes in the web app. An in-product agent would therefore have to write under a client ID of its own, and that ID must not be on the list of Menagerie's own apps that `agentOf` leaves unlabeled. With that, its work is a run like any other agent's.
- **Undo applies unchanged.** `restore` takes a run and does not ask which client made it.
- **Limits apply unchanged.** Decision 5 puts collections and a role on a connection or token. An in-product agent started from one collection would carry that collection as its limit.
- **Pointing becomes its input.** The IDs that "Ask an agent" copies for an outside agent would be handed to the in-product agent directly.
- **Decision 7 would be reopened.** "Menagerie does not schedule anything" holds only while there is nothing of Menagerie's to schedule.
- **#122 moves ahead of it**, with the cap per person.

So nothing in phases 1 and 2 has to wait for the investigation, and nothing in them would be thrown away by a yes.

## Phases

Proposed order: 0, 1, 2, 3, 4, 5. The owner has not chosen an order for 1 and 2 against 3 (decision 1 for the owner). Phases 1 and 2 are planned, in [77](77-agent-runs.md) and [78](78-pointing-and-limits.md), and are not scheduled: building either needs his word. Phase 3 is plan 63, which keeps its own status. The native apps are built later as one effort; [76](76-native-apps.md) says what must be true first, and phases 1 to 3 here are among its conditions. Every exit test's script name or route that does not exist yet is a proposal.

### Phase 0. Close what is finished, and fix the example link

Loop step: none; it restores the first visit and the record. Depends on nothing.

- 0.1 The home page and About show the `@menagerie` line only when the account exists, until the seed is run. One PR. The owner task (sign in as the account, run `seed-menagerie.mjs` against production) closes #129.
- 0.2 Close #104, #107, #120, #126, #127, #128 and #229 with the evidence in the dispositions. Close #225 and #226 if the owner agrees (decision 8). No code.
- 0.3 Add index rows for plans 64, 71, 72 and 73 to [00](00-summary.md), and add to `apple/README.md`'s "host, not a product" line that it describes the app until [76](76-native-apps.md) is built (decision 9 is taken; the code has not changed). One PR.

**Exit test.** `curl -s -o /dev/null -w '%{http_code}\n' https://menagerie.fyi/@menagerie` prints 200, or `curl -s https://menagerie.fyi/ | grep -c 'kept by @menagerie'` prints 0. `gh issue list -R arfct/menagerie --state open --json number --jq length` prints 25 or fewer (32 less the seven).

### Phase 1. A run is one entry a person can read and undo

Loop step: shape and keep. Depends on nothing. Planned in [77](77-agent-runs.md), not scheduled. The data model, the rule that assigns a run, what Undo does with each of the 61 writes an agent can make, the API fields, the interface with its copy, and six pull requests with an exit test each are there. In short:

- 1.1 The run. A `run` row and a `run_id` on `activity`, assigned by the server, with a handle an agent may pass back. Writes by a signed-in person in the web app get no run.
- 1.2 Reading it. `collection_activity` gains grouping by run: one entry with counts by verb and the first few things, which the `Activity` schema's `targets` already allows. The collection page shows "Claude added 14, noted 9, removed 2", opening to the rows. The bell gets a line when someone else's agent changes a collection the person owns.
- 1.3 Undo. `restore` accepts a run. Each change is taken back if nobody has changed it since. A write that overwrites something records the value it replaced, in a table of its own, from that pull request on. What Undo removes goes to Recently deleted, and Put back undoes the Undo. An earlier version of this item removed added things outright and kept prior values in the activity row; plan 77 says why both changed.
- 1.4 Watching. A visible collection page asks for changes on a timer, proposed as every 30 seconds, and every 5 while an agent is writing. This amends the "Nothing polls" rule in `refresh.ts`. An earlier version of this item asked nothing while no run was open, which left the page no way to learn that one had started.
- 1.5 One browser test for this phase, with the `test:e2e` script it needs, which does not exist. The five browser tests of plan 62 item 4.5 are not built either; they stay with plan 62 and use the same script.

**Exit test.** `npm test -w worker -- runs` passes. It runs plan 77's Worker tests, among them a test that, with one agent token, adds three things and removes one through `/mcp`, reads one run with counts 3 and 1 from the grouped activity, calls `restore` with the run, and finds the collection's item IDs equal to the set before. `npm run test:e2e -- runs` passes a browser test that keeps a collection page open, makes the same writes from a second client, and sees the run's entry appear without a focus change.

### Phase 2. A person points an agent at what is on screen, and limits it

Loop step: save and shape. 2.1 depends on nothing; 2.3 depends on 2.2. Planned in [78](78-pointing-and-limits.md), not scheduled. The exact text "Ask an agent" copies, the `contribute` role as a table, how every tool answers a limited agent, the consent screen, Settings, and five pull requests with an exit test each are there. In short:

- 2.1 "Ask an agent" on a collection's More menu and the selection bar (`$handleAt.$slug.select.tsx`). It copies a request that names the collection by ID and title, the selected item IDs, and the MCP address, with room for the person's words. It copies titles and never a note's words. An "API" item beside it shows the same IDs as a `curl` line (#118).
- 2.2 The `contribute` role (#117): add things, change or remove only your own. `roleFor`, the share sheet preset, the item routes, the spec.
- 2.3 Limits. A connection or personal token may carry collections and a role for each, chosen on the consent screen. Settings shows each agent with what it can reach and its last run. Anything outside the list answers as it does for a stranger. Existing connections are not changed.
- 2.4 A thing's page lists the collections the viewer can see it in (#116), so "where is this kept" has an answer for a person and for `get_entity`.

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

Moved to [76](76-native-apps.md) on 2026-12-25. This plan proposed four stages, shipped one at a time, that added system features around a web view of each collection. The owner chose proper native apps, built all at once, later, so the stages are withdrawn and nothing native is in this plan's phase order. Plan 76 keeps what was read here (App Intents and the Siri AI preview, AppFunctions, guideline 4.2, the offline scope chosen so it does not wait on #274) and adds native screens, rendering, data, technology, the Worker's part, and the trigger for starting.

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
| 122 | Public page of running costs | Later. Comes first if the investigation under decision 2 ends in an in-product model |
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
| 274 | Decentralization | Later. Research. Plan 76's offline scope (a read cache and an append-only save queue) is chosen so it does not depend on the answer |
| 283 | Detail views on a real iPhone, and printing | Waiting on a person |

Counts: 9 close as done (two of them subject to decision 8), 3 in phase 2, 5 waiting on a person, 15 later.

## Decisions for the owner

### The owner's replies, 2026-12-25

To decisions 1 to 3, in his words:

> 1. what are runs and pointing?
> 2. Not yet, but we're investigating that
> 3. yes lets plan for proper native apps, but implementing all at once, later.

What each changed here: 1, the two terms are defined in the Summary and the decision stays open; 2, the model question is recorded as open and no phase depends on it; 3, the native apps moved to [76](76-native-apps.md).

### The owner's second replies, 2026-12-25

Later the same day he was asked three things: how much of each item should be native in the apps; whether the small groundwork for the apps should start now; and whether runs and pointing should be built before plan 63's smaller tool set. In his words:

> 1. keep things web based when they need it, like recipes,
> 2. yes
> 3. lets just do plans for run and pointing, but not do yet

What each changed: 1 and 2 are plan 76's decisions 1 and 4 and are recorded there. 3 is this plan's decision 1. He did not choose an order against plan 63. He asked for plans of runs and pointing, which are [77](77-agent-runs.md) and [78](78-pointing-and-limits.md), and said not to build them yet.

### The decisions

1. **Do runs and pointing come before plan 63?** Not taken. The owner first asked what the two terms mean; they are defined, with an example each, in the Summary. He then said, on 2026-12-25: "lets just do plans for run and pointing, but not do yet". So phases 1 and 2 are planned, in [77](77-agent-runs.md) and [78](78-pointing-and-limits.md), and are not scheduled, and building either needs his word. He chose no order against plan 63, and plan 63's own status is not changed by this. One consequence: plan 76's trigger waits for the exit tests of both phases, so the native apps cannot start until he has asked for both to be built. Recommendation, unchanged: build them before plan 63. They add no tool, so plan 63's count is unaffected, and they are the difference a person can see. The alternative keeps decision 1 of plan 62 as taken: plan 63 first, and the six checks stay as they are until it lands.
2. **Does Menagerie run a model?** Answered 2026-12-25: not yet, and under investigation. No phase of this plan runs one. The inputs this plan has for the investigation: it needs a provider key, a cap per person and #122 first, and it moves the risk from text in saved pages onto Artifact. What would change here on a yes is listed in "No phase here runs a model; whether Menagerie should is open".
3. **Is plan 14's "host, not a product" overturned?** Taken 2026-12-25: yes, as proper native apps, planned now and built all at once, later. This plan had recommended yes for the system features only, with rendering kept on the web. The plan is [76](76-native-apps.md), which puts its own decisions to the owner.
4. **What can a newly connected agent reach?** Recommendation: everything the person can, as now, with the limit offered at connection and in Settings. The alternative, limited by default, is safer and makes the first request fail until the person grants a collection. Plan 78 puts the choice on the consent screen and repeats this decision as its decision 2.
5. **May an agent undo?** Recommendation: its own runs only. The alternative, undo in the web app only, is stricter than decision 4 of plan 62 needs, since undo is itself undoable by restoring. Plan 77 repeats this as its decision 3 and adds two of its own: who sees a run's label, and whether a collection's admin may undo another person's agent.
6. **Who runs the `@menagerie` seed, and when?** Recommendation: the owner, before phase 1 starts. Until then 0.1 hides the link.
7. **Apply for the Connected Apps Platform preview?** Recommendation: apply now. The Android work that uses it is in plan 76 and starts later; applying late delays Gemini by the length of the review, which is not known.
8. **Close #225 and #226 with their unmet parts written in the closing comment?** Recommendation: yes. The alternative is to set HSTS at the zone and accept that the migration's row counts can no longer be reported.
9. **When is the test with five people (plan 62, phase 4)?** Recommendation: after phase 0, without waiting for phase 1. It needs no code, and it is the only source for what to cut from this plan. Plan 76 does not start until it has a written record.

## Steelman: finish the platform first

Decision 1 of plan 62 was taken on 2026-11-15 with the same facts about the loop. Plan 63 is specified, its exit test is written, and a smaller tool list makes every agent call cheaper on every host. Runs, limits and briefs are new surface on a product no outside person has yet been asked to use. On that view the next step is plan 63, then the test with people, and this plan waits for what they say.

The assumption that fails is that the test with people is neutral about agents. The home page promises agents in its first line. A tester who connects one today sees a flat list of changes, cannot take them back, and cannot hold the agent to the collection they shared. The test would measure a loop with its most advertised part unfinished.

This section also argued for keeping the apps as plan 14 left them. The owner settled that on 2026-12-25, and the argument for a smaller app is now plan 76's steelman.

## Calibration

Certain: the run does not exist. `grep -rn 'run_id\|batch_id\|changeset' worker/src spec` returns nothing at 6cb8ad0.

Gray:

- The 10-minute idle rule will sometimes join two requests or split one. The run ID an agent may pass back (plan 77) corrects it only for agents that pass it.
- Undo of field edits depends on recording prior values, which starts at the PR that adds it.
- Whether an MCP App may show a live Menagerie page is unknown.
- Whether any host schedules a prompt reliably enough for a standing request is unknown; phase 4 is small because of that.
- The signed-in web app was not seen. Everything said about signed-in screens is read from code.
- The native apps were not built or run for this plan. What is said of them under "Cases from the record" is read from source.
- The check that runs, undo and limits would hold for an in-product agent is a reading of this plan's own design. No such agent was designed.
- The claim that no collection product offers a per-collection limit or a run a person undoes rests on five pages, not on using the products.

## Not in this plan

- New types, and the second made-from type (plan 63).
- A proposal queue (decision 3).
- An in-product model in any phase. The question is open (decision 2 for the owner).
- Search by meaning.
- The native apps, a Mac app, and anything offline: [76](76-native-apps.md).
- Marbles (#99), mentions (#101), pins (#123), presentation mode (#124), the CLI (#119).
- Time and effort estimates. The record gives no basis for them.

## Reopens when

- The test with five people shows nobody connects an agent. Then phases 1, 2, 4 and 5 fall behind the loop gaps they do report.
- A host ships its own run and undo for MCP writes. Then 1.2 and 1.3 shrink to feeding it.
- Artifact's investigation concludes that Menagerie should run a model, or people ask for an agent and have no host to bring. Then decisions 6 and 7 are reopened, with #122 first.

After phase 2 a person can hand an agent one collection, watch it work, read what it did as one entry, and take it back.
