# Review and next steps: what ten reports found, and the order to fix it

_Plan 62. 2026-11-15. Phases proposed; the owner's decisions taken 2026-11-15 ("Decisions taken by the owner" below). Reads ten review documents written on 2026-11-15 against the code at commit 629cd78: six drift reports that compare every plan to the code (batches A, plans 00 to 09; B, 10 to 14; C, 15 to 27; D, 28 to 42; E, 43 to 52; F, 53 to 61 and owner-tasks), three reviews of [00](00-summary.md) (the zoom-out review, the design review, the comprehension review), and one independent product and implementation review. The reports are kept outside the repo, in `drift-reports/menagerie_2026-11-15/`. Siblings: [00](00-summary.md) (rewritten with this plan), [01](01-intent-and-strategy.md) (the success definition), [05](05-brand-and-positioning.md) (the refusals), [06](06-agents-and-mcp.md) (the agent surface), [07](07-implementation.md) (the last ordered plan), [owner-tasks](owner-tasks.md). Issue drafts for phases 1 and 2 are in [62-issues](62-issues/)._

_How claims are cited: `A:23` is line 23 of drift batch A (`drift-A-00-09.md`), and so on for B to F. `ZO:33` is the zoom-out review, `DC:39` the design review, `CR:17` the comprehension review, `IR:138` the independent review. Code is cited as `file:line` at 629cd78. Every number this plan sets is a proposal and is marked so; numbers quoted from a report or read from the code are cited._

## Summary

The engineering is in better shape than the product it serves. The Worker is small, typed, checked against its spec, and passes 696 tests (IR:87). The plan set has no order after launch (ZO:49), the summary describes September's product (ZO:24, DC:22, CR:45), and the sharing step of the core loop has holes: signed-out callers can read things through the search API (IR:99, IR:138), an emailed invite signs its holder in to an existing account (IR:146), an agent can pass its own confirmation gate (IR:154), and a link viewer gets 404 for uploaded pictures (IR:162).

The six drift reports hold 257 findings by their own tallies: 6 high, 73 medium, 178 low. Most of the low ones are plan text that a later plan settled and nobody annotated. This plan groups what was found, orders the fixes in six phases with a runnable exit test each, and records the owner's nine decisions, taken the same day. The security and privacy fixes come first; the owner chose platform first (decision 1), so making plan 58's rule true comes before the people test. Nothing here is built; the changes made with this plan are to documents only.

## The core loop

A person saves a thing from wherever they are (share sheet, extension, paste, or agent) and it lands in Saved as a typed thing. They shape it: into a collection, with a note, an order, or a rank. They share the collection as a link that opens for someone who never signed in. That person keeps something from it in a collection of their own, and the loop starts again with a new person. Through all four steps one promise holds: anything can leave, as an export or an ephemeral link (ZO:11-18, IR:21). No plan before this one states the loop, and plan 01's success definition measures the model, not whether a person completes it (ZO:20). From here on, every plan says which step of the loop it moves.

## What the review found

### (a) Security and privacy

1. **Signed-out callers reach operations the spec scopes to `read`.** A signed-out `GET /api/entities/search?q=a` on production answers 200 with 50 things and a `next` cursor; people search and `POST /entities/resolve` answer too (IR:99-101). Seventeen operations marked `x-scope: read` have no scope check in code, because `validated()` checks params, query, and body and never the scope (IR:78, IR:140). Anonymous callers are never rate limited (IR:140), and `resolve` spends the Places key and fetches caller-named URLs (IR:140). **Not verified:** whether the 50 things include any that are private to a person. The types returned (places, products, films, a book; IR:99) are public-record types, which the code treats as visible to everyone (IR:70); they still show what this small set of people saved, with timestamps (IR:142).
2. **An emailed invite is a 14-day sign-in link to an existing account.** `POST /auth/invite/:token` finds or creates the person for the invite's address and sets a session (`worker/src/auth/routes.ts:134-146`; IR:148). The code comment and plan 44 both call this deliberate: the token reached that inbox, "the way a magic link does". A magic link lasts minutes; an invite lasts 14 days (IR:148-150) and is caused by a third party. This is a decision to revisit, not an accident. **Decided (decision 3): kept; the risk is written into plan 44.**
3. **The agent confirmation gate accepts the agent's own word.** The gate skips its signed `requestState` check when the call carries `confirm: true` (`worker/src/mcp/server.ts:116`; IR:156). The comment says this is deliberate, for hosts without elicitation. Making a collection public, removing grants, and deleting are therefore gated by a boolean the agent supplies (IR:158). Also a decision to revisit. **Decided (decision 4): agents cannot do permanent operations, deletes become undoable through Recently deleted, and the gate is removed.**
4. **Anyone who can see a thing can republish it by reference.** `add_items` with an `entity_id` accepts any entity the caller can see through any collection, so a person shown a contact, a marble, or a friends-only profile can add that row to their own public collection; revoking their access does not remove it, and the bytes endpoint follows the same check (DC:52-59).
5. **Hearts are visible and counted outside the collection they were given in.** `marksOnThing` shows a like given in a collection the viewer cannot open (DC:44); the count query ignores the person's "Only me" setting (DC:45); the "liked" filter mixes in comments, collections, and item relations (DC:46).
6. **Any installed Safari web extension can save into the person's account.** The Worker allows the `safari-web-extension:` scheme and the bridge accepts any such origin; the first-party token check plan 41 describes is not built (D:71). Plan 41 says so itself: the guarantee holds for Chrome only. **Decided (decision 9): build the token check.**
7. **Private writing sits in shared rows and survives account deletion.** Markdown, text, HTML, prompts, and configs are deduplicated globally; deleting an account clears `owner_id` and keeps the bytes, no code sets `entity.deleted_at`, and a save's `created: false` tells a second writer that someone already stored those exact bytes (DC:98-106).
8. **Production has no second line.** The Worker also answers on its `workers.dev` host, outside the zone's rules (IR:102; `worker/wrangler.jsonc:23`); no HSTS header and inline scripts allowed (IR:103); `SESSION_SECRET ?? "unset"` signs consent forms and MCP request state with a known string if the secret is ever missing (IR:109); 500s return `err.message` (IR:110); link tokens are stored in clear (IR:108); a magic link is consumed by a GET, so a mail scanner can use it up (IR:111).

### (b) Data-model defects

1. **Hearts are not per item.** Plan 61 decision 2 says the same thing in two collections has two sets of hearts. A heart on a thing is keyed on the person and the entity, so hearting it in a second collection moves it out of the first (F:50, DC:43). Part hearts and collection hearts do not have this problem.
2. **`mark_things` still takes `like`.** The bulk route applies a like with no `item_id`, which no count or screen reads; it is the row migration 0023 deletes, and agents are still told the tool takes it (F:51).
3. **Republish via `add_items`.** Listed under (a) 4 because its effect is a privacy leak; its cause is in the model. Access is decided per collection, entity access is the union of every collection that references the entity, and the people who write those references are not the people who own the entity (DC:59).
4. **First-writer aliases.** For shared records the first writer's bytes define the row, and a later writer whose identifier matches gets that row with the aliases they sent added to it (`worker/src/entities/store.ts:188-207`; IR:69, DC:69). A recognized anchor becomes an alias, which plan 50 ruled out and plan 56 allowed (DC:70). A read of credits creates shared Person rows under a `read` scope (DC:73). No plan describes how a shared row is corrected (DC:72); the `entity_override` table exists and nothing uses it (DC:78).
5. **Edits leave marks behind.** Editing a thing makes a new entity and repoints one member row. Marks, the item heart, anchors, aliases, and the credits cache stay on the old row (DC:80-95). Plan 61 saw this for parts and not for marks or anchors.
6. **A link-shared collection does not serve its things' bytes.** The bytes and preview routes check access with no link token, so uploaded images, drawn covers, and bodies over 64 KB answer 404 for a link viewer; the repo's own test stops short of this case (IR:162-168). Read from code and tests, not reproduced live.
7. **`visibleThroughCollection` checks at most 25 collections**, unordered, so a thing held in more than 25 can be hidden from someone entitled to it (IR:72).
8. **Migrations rely on production being nearly empty.** 0023 is destructive with no backup step, and the unique-index expression is repeated in every writer's conflict clause (DC:146-154).

### (c) Drift the code should fix

Places where the plan is right, or is what agents and people are told, and the code is behind.

- **Aliases past their release.** `set_status` and `/entities/{id}/status` remain five weeks after plan 25's "one release" (C:76); `like_item`, `like_comment`, `react` remain beside `heart` (F:53, A:12).
- **Limits the spec does not enforce.** Collection title 80 and description 280 are capped only in the UI; the API takes 200 and 5,000 (B:7). Comments: 2,000 in plan 22, 5,000 in the spec (C:54).
- **Claims agents read that are false.** `problems` is never computed for a body sent as `bytes_base64` (E:11). `add_items` returns no `warnings` (C:29). The `resolve_entity` description says a place's image is its website's (D:39). MCP resources use the `collections://` scheme (A:71).
- **Sign-in by email does not work without JavaScript** (C:62), against plan 23.
- **Tests the plans name and the repo lacks.** The h-entry parser test (A:59), the contrast test (A:110), the import and export round trip through the render origin (A:60), any browser test (C:37, IR:91).
- **Search results past five per section are unreachable** (A:112). Search over a person's own things is a title prefix match (IR:49).
- **Smaller gaps.** No Report in the item menu (B:12); the cover change is logged as a rename (E:65); the cover has no mark and no "Use mosaic" control (E:61, E:62); the rail's "All N" is not a drop target (E:71); the Dream Cast text export is unreachable (F:38); the Add popover is still one panel (D:72); sections draw only list, grid, and stack (D:19).
- **Local checks are not clean.** `npm run lint` fails on a checkout that has worktrees, and `npm run typecheck` rewrites a tracked build file (IR:85, IR:202).

### (d) Drift the plans should fix

Places where the code followed a later decision and the earlier plan still reads as current.

- **The summary.** Stale header, no status on most rows, plans 55 to 57 missing, "How it works" overtaken in five places (A:9, A:10, ZO:24-29, DC:22-36, CR:17-26, CR:43-50). Fixed with this plan in [00](00-summary.md).
- **Plans a later plan settled, with no note.** 12 by 43 (the record format; B:35, ranked high because an agent coding from plan 12 writes the wrong shape), 14 by 16, 40, and 41 (B:53), 25 and 22 by 61 (C:79, C:57), 26 by 48 and 49 (C:85, C:86), 33 by 38 and 39 (D:38), 45 by 48 (E:26), 50 by 56 (E:55), 58 against 59 on `lookup` (F:30). One-line notes are added to these with this plan; the full list is under Steps.
- **Plan 02 states things as decided that were never built:** a Queue (A:23), revisions with `ETag`, `If-Match`, and `Idempotency-Key` (A:24), edge caching keyed on revision (A:25). Plan 08's second-wave order put `same_as` and merge first, and neither exists (A:93), while the summary offered "merge two lists" as an agent example (ZO:51). Decision 8 builds `Idempotency-Key` and strikes the rest (phase 6).
- **Stale status lines.** Plans 26, 30, 42, 43, 51, and 61 carry "Proposed" or "UI to come" over built work (C:85, D:21, D:87, E:8, E:64, F:52). Plan 30's header calls itself plan 29 (CR:58). The index in 00 now carries one status word per plan; a plan's own header is not rewritten here.
- **Plan 59's exit test fails as written.** Its summary says the change touches nothing else in `worker/`; the type now depends on Worker code added for it (F:39), and plan 58's rule that a new type needs no Worker or app code is not met for any second type (F:31, ZO:33-39).
- **[owner-tasks](owner-tasks.md)** listed Resend as open while the config calls it verified, and had no entry for `ADMIN_TOKEN` or the two production backfills (F:58, F:59). Updated with this plan.

### (e) Scope

- **No order after launch.** Plan 07 ends at step 13. Since then plans have been written as things came up, and nothing ranks them against the loop (ZO:49-55).
- **Recent work is off the loop.** The two weeks before the review went to public people, credits, Dream Cast, Recast, and hearts (ZO:9, IR:172). The production numbers the plans cite point the other way: 588 places, against 1 like row and 0 reactions on the day hearts were planned (ZO:9, ZO:43).
- **Loop gaps are open.** Search over your own things (#120), importing a Google Maps shared list (#107), and first-save onboarding (#126 to #129) (ZO:52, IR:25). A signed-out visitor cannot see what the product is (IR:178-180).
- **The refusals have eroded without being rewritten.** A feed, a bell, a notification on every heart, and a cross-person mean score all exist; plan 05 refuses engagement optimization and plan 01 put aggregate scores out of v1 (ZO:41-47, IR:33).
- **Recast broke the rule it was built to prove.** Recast-specific code is in 10 non-test files (ZO:36).
- **The agent surface is 84 tools over 133 operations**, about 103 KB of JSON and roughly 26,000 tokens per connection (IR:123, IR:194), with several tools for one row (ZO:59).
- **Type breadth outran depth.** About 40 media types are registered while places lack their main import bridge (IR:34).

## Decisions (Proposed)

Decisions this plan takes, all of them about order and documents. Product choices are in "Decisions for the owner" below.

1. **Security and privacy fixes come before any new surface.** No new type, social feature, or MCP tool lands until phase 1's exit tests pass.
2. **The roadmap is this plan's phases, in order.** A later plan that reorders them says so in its header and here.
3. **Every new plan names the loop step it moves** (save, shape, share, keep, or leave), or says it moves none and why it is still worth doing.
4. **The index in 00 carries one status word per plan** (Built, Partly built, Proposed, Superseded), read at a stated date. Live status stays in issues.
5. **A plan that settles an earlier plan's decision adds a one-line note to the earlier plan in the same change.**
6. **A fix that is security or privacy lands with the test that would have caught it.**

## Phases

Each phase lists its items and one exit test that can be run. Test file names and thresholds are proposals. Phases 1 and 2 have one issue draft per item in [62-issues](62-issues/).

### Phase 1. Close what leaks

| Item | What changes | Draft |
| --- | --- | --- |
| 1.1 | Scope is enforced inside `validated()` from the spec; search, people search, resolve, and lookup need a signed-in viewer (decision 5); paste-before-sign-in gets its own narrow, rate-limited resolve in phase 4 | [01](62-issues/01-enforce-scope-and-close-anonymous-reads.md) |
| 1.2 | No code change (decision 3): plan 44's "The risk taken" states the 14-day sign-in power and that a third party can cause the email to be sent | [02](62-issues/02-invite-sign-in-rule.md) |
| 1.3 | Permanent operations leave the MCP; the confirmation gate, `requestState`, and `confirm: true` go (decision 4) | [03](62-issues/03-mcp-confirmation-gate.md) |
| 1.4 | Adding by `entity_id` needs ownership, or copies, for personal-scope rows; profiles cannot be added | [04](62-issues/04-republish-by-reference.md) |
| 1.5 | A heart is seen and counted only where its collection is visible, and honors "Only me" | [05](62-issues/05-heart-visibility.md) |
| 1.6 | The Safari bridge acts only on a first-party token (decision 9) | [06](62-issues/06-safari-extension-bridge.md) |
| 1.7 | User-written formats become personal scope; deleting an account deletes its bytes | [07](62-issues/07-private-bytes-and-deletion.md) |
| 1.8 | Production hardening: the `workers.dev` host, HSTS, fail closed without `SESSION_SECRET`, a generic 500, hashed link tokens | [08](62-issues/08-production-hardening.md) |

**Exit test.** Both of these pass:

```sh
# 1. Signed out, production. Each line prints 401 (or 404 for the workers.dev host).
for u in '/api/entities/search?q=a' '/api/people?q=a' '/api/lookup?q=a'; do
  curl -s -o /dev/null -w "%{http_code} $u\n" "https://menagerie.fyi$u"
done
curl -s -o /dev/null -w "%{http_code} resolve\n" -X POST -H 'content-type: application/json' \
  -d '{"text":"x"}' https://menagerie.fyi/api/entities/resolve
curl -s -o /dev/null -w "%{http_code} workers.dev\n" https://collections.arfct.workers.dev/api/health

# 2. From worker/: the new tests, one per item.
npx vitest run tests/scope-enforced.test.ts tests/mcp-confirm.test.ts \
  tests/republish.test.ts tests/heart-visibility.test.ts tests/host-bridge.test.ts tests/delete-account-bytes.test.ts \
  tests/hardening.test.ts
```

`scope-enforced.test.ts` walks `spec/generated/operations.json` and fails when any operation that is not marked public answers a signed-out caller with anything but 401, so a new route cannot forget.

### Phase 2. Repair the model

| Item | What changes | Draft |
| --- | --- | --- |
| 2.1 | Hearts per item (decision 6: the item, in its collection); `mark_things` stops taking `like` | [09](62-issues/09-hearts-per-item.md) |
| 2.2 | Writes to shared records: aliases only from the server's resolvers, anchors do not change identity, the credits read writes as the system under a budget, a correction path | [10](62-issues/10-shared-record-writes.md) |
| 2.3 | An edit carries the editor's marks, the item heart, and the anchors to the new row | [11](62-issues/11-edits-carry-edges.md) |
| 2.4 | The bytes and preview routes honor the link key | [12](62-issues/12-link-viewer-bytes.md) |
| 2.5 | `visibleThroughCollection` loses its cap of 25 | [13](62-issues/13-visible-through-collection-cap.md) |
| 2.6 | A migration rule in plan 07: bookmark first, count before and after, a query-plan test per new index; the mark key becomes a column | [14](62-issues/14-migration-rule.md) |
| 2.7 | Recently deleted (decision 4): deleting a collection, item, or thing moves it to Recently deleted for 30 days (proposal), restorable by the person or an agent; the purge is done in the web app only. The daily cron of item 6.2 runs the purge | not drafted |

**Exit test.** From `worker/`:

```sh
npx vitest run tests/hearts-per-item.test.ts tests/shared-record-writes.test.ts \
  tests/edit-carries-edges.test.ts tests/link-viewer-bytes.test.ts tests/visible-through-many.test.ts \
  tests/recently-deleted.test.ts
npx vitest run tests/budget.test.ts   # the read budgets still hold
```

`hearts-per-item.test.ts` is plan 61's own step 1 exit test, which the build did not meet: one person hearts the same thing in two collections and both counts read 1.

### Phase 3. Make plan 58's rule true, and a type's own tools

Decision 1 is platform first, and decision 2 shapes the agent surface around it.

- 3.1 Fold the Recast-specific code in 10 non-test files (ZO:36) into mechanisms a type declares in its schema: fill rules (`FILL_TYPES`), the people route, the text export, the renderer checks. After this, `grep -rn -i 'dreamcast\|recast' worker/src worker/app` names only the type's own declaration.
- 3.2 A second made-from type built on those mechanisms with no Worker or app code, which is plan 58's own test. Which type is the owner's pick when the phase starts.
- 3.3 The core tool set: every tool visible, and each one works for any collection or entity type. Overlapping tools merge by noun (hearts, marks, rank) and the expired aliases go (decision 2).
- 3.4 Type-specific tools on request: a type may declare its own tools (Recast's lookup and credits, say), listed when an agent asks for that type (`get_type_schema` or a `tools_for_type` call; the name is a proposal), not in the default list. Dream Cast and Recast leave the `initialize` instructions (IR:41).

**Exit test.** A new made-from type lands in a PR that changes only `spec/`, `renderers/`, and the type's catalog entry, and `npm test` passes. `node -e "const t=require('./spec/generated/tools.json');console.log(t.length,JSON.stringify(t).length)"` prints a core count and size at or under a budget set when the phase starts (proposal: 40 tools, 50,000 characters), and a test checks that every core tool accepts at least two entity types.

### Phase 4. Prove the loop with people

- 4.1 Three real collections published under `@menagerie` and linked from the home page (#129; IR:182).
- 4.2 Paste before signing in (#126), through its own narrow, rate-limited resolve (decision 5), then the first-save sentences and card (#127, #128).
- 4.3 Search over a person's own things and notes (#120), with results past five reachable (A:112).
- 4.4 Import a Google Maps shared list from its link (#107), the bridge plan 05's launch definition asks for (ZO:52).
- 4.5 Five browser tests against the dev Worker: sign in, save a link, share by link, open the link signed out and see an uploaded image, accept an invite (IR:206).

**Exit test.** `npm run test:e2e` (a new script; proposal) passes the five browser tests, and `curl -s -o /dev/null -w '%{http_code}\n' https://menagerie.fyi/@menagerie` prints 200. Then the test no script can run, which is the one that matters: five named people outside the project each receive a shared link and save one thing from it into a collection of their own (five is a proposal; IR:176). Scope reopens from what they do.

After this phase: marbles as karma (plan 21, #99) is scheduled (decision 7d).

### Phase 5. Bring the code back to the plans

The items under (c) not already done in phase 3: rewrite plan 05's refusals to match what is built and record decisions 7a to 7d there; batch heart notices to one bell line per collection per day (7a); show the "everyone's" rank only on shared collections, from people who ranked there, with their count (7b); put the title, description, and comment limits in the spec (the numbers are plans 10's and 22's; whether to keep them is settled when the issue is taken); compute `problems` on the base64 path; return `warnings` from `add_items`; a plain form post for email sign-in; the h-entry parser test and the contrast test; Report in the item menu; the cover's activity verb; ignore `.worktrees/` in lint and untrack the build files.

**Exit test.** On a checkout that has a worktree under `.worktrees/`: `npm run typecheck && npm run lint && npm test` exits 0 and `git status --porcelain` prints nothing. `grep -c 'set_status\|like_item\|like_comment\|"react"' spec/generated/tools.json` prints 0.

### Phase 6. A second line for production

- 6.1 `Idempotency-Key` on every create (decision 8): a retried `create_collection`, `comment`, or `invite` with the same key returns the first result (A:24).
- 6.2 A daily cron: purge Recently deleted past its window (item 2.7) and prune expired sessions, sign-in tokens, and OAuth codes.
- 6.3 A written restore drill on D1 Time Travel, run once; one alert on the 5xx rate; hashed assets marked immutable (IR:121, IR:212).
- 6.4 Plans 02 and 08 amended: the Queue, revisions with `ETag` and `If-Match`, and `same_as` and merge are struck until something needs them (decision 8). Webhooks stay at one attempt, and plan 02 says so.

**Exit test.** `docs/restore.md` exists with the date of a completed drill and the row counts before and after; a test sends `create_collection` twice with one `Idempotency-Key` and finds one row; `npx wrangler d1 execute collections --remote --command "select count(*) from session where expires_at < datetime('now','-1 day')"` prints 0 the day after the cron ships.

## Decisions taken by the owner

Taken 2026-11-15, one at a time. Nine decisions; each records the choice and what it changes.

1. **Platform first: make plan 58's rule true.** Menagerie is a platform for types, places included. Phase 3 folds Recast's own code into mechanisms a type declares and proves them with a second made-from type, before the people test (phase 4). The loop gaps stay open until then; that cost is accepted.
2. **Every tool visible, as a focused set that works for any collection or entity type; type-specific tools are offered on request.** The rule in plans 00, 01, and 06 becomes: the core tools are generic over types and all listed; a type may declare its own tools, which an agent gets when it asks about that type. Not taken: a hidden default set. Phase 3, items 3.3 and 3.4.
3. **The email-invite sign-in stays as built.** Plan 44's "The risk taken" gains the review's wording: an invite is a 14-day sign-in to the invited address, including an existing account, and a third party causes it to be sent. No code change.
4. **Agents cannot do permanent operations; deletes become undoable.** Deleting and removing go to Recently deleted (item 2.7) and need no prompt. Making a collection public is not permanent, so it does not ask; the record notes that what was seen while public stays seen. What cannot be undone (emptying Recently deleted or purging one thing, deleting the account, and revoking all access, which ends the old link for good) is done in the web app only: the MCP has no tool for it. With nothing left to confirm, the MCP gate, `requestState`, and `confirm: true` are removed.
5. **Search, people search, resolve, and lookup need sign-in.** Signed-out readers reach one collection or thing through a grant, a link, or a public page. Paste-before-sign-in (item 4.2) gets its own narrow, rate-limited resolve.
6. **A heart belongs to the item, in its collection** (plan 61's decision 2). "Things I liked" is derived through collections the viewer can see; existing like rows are migrated. Item 2.1.
7. **Plan 05's refusals are rewritten to match what is built, and each extra is decided once:**
   - 7a. Heart notices to the maker are batched: one bell line per collection per day.
   - 7b. The "everyone's" rank stays, shown only on shared collections, from people who ranked there, with the number of rankers.
   - 7c. The full emoji picker stays.
   - 7d. Marbles as karma (plan 21, #99) is scheduled after phase 4.
8. **Build `Idempotency-Key` and a daily cron; strike the Queue, revisions and `If-Match`, and `same_as` and merge** from plans 02 and 08 until something needs them. Phase 6.
9. **Build the first-party token check for the Safari bridge.** Item 1.6.

## Steps

Done with this plan, as documents only:

1. This plan.
2. [00](00-summary.md) rewritten: the header, a status word on every row, rows for 55 to 57 and 62, and the stale "How it works" claims.
3. One-line amendment notes at the top of thirty plans, each naming the later plan that settled it: 01 (25, 61), 02 (11, 29), 03 (07, 26, 48), 04 (18, 25, 42, 43), 05 (11), 06 (26, 48, 57), 07 (02, 11, 19, 23), 09 (11, 24, 26, 53), 10 (11, 24, 25, 35, 54), 11 (24, 26, 36, 37), 12 (28, 43), 13 (27, 28), 14 (16, 40, 41), 15 (40, 41), 16 (41), 18 (25, 42, 43, 58, 59), 20 (24, 43, 53), 22 (49, 61), 24 (25, 30), 25 (61), 26 (48, 49), 30 (its own number), 33 (38, 39), 42 (43), 43 (59), 45 (48), 50 (55, 56), 58 (59, on `lookup`), 59 (60), 61 (this plan). Plan bodies are untouched.
4. [owner-tasks](owner-tasks.md) updated from batch F.
5. Fourteen issue drafts in [62-issues](62-issues/), not filed.

Next, in order: the drafts are revised to the decisions and filed as issues; phase 1 is built.

## Steelman: the loop first

The review's proposal was keep-and-share first, and the owner chose platform first. The case for the other order: 588 places against one like row says what people use, and every week of type machinery is a week the loop gaps (search, the Maps import, onboarding) stay open for them. The answer the decision gives: the model is the thesis, plan 58's rule is a promise the code already broke once, and a second type built with no Worker code is the only proof that the next type will not cost what Recast did. Phases 1 and 2 come first either way.

## Calibration

Checked by reading code at 629cd78: the invite sign-in route and the MCP gate, both with comments that call them deliberate. Checked live, signed out, on 2026-11-15: search answers 200 with 50 things (IR:99). Taken from the reports and not re-checked for this plan: every other claim, including the heart visibility reads, republish by reference, and the 25-collection cap. Read from code and never exercised against production: the invite sign-in, the confirm path, and the link-viewer bytes gap (IR:217). Not verified by anyone: whether anonymous search returns a private thing; whether email sign-in is live in production; user counts; whether the apps and the extension are published (IR:216-219). The counts of findings (257: 6 high, 73 medium, 178 low) are the six drift reports' own tallies and say nothing about weight; a count of ranked bullet lines gives 254 (5, 75, 174), because a few bullets were re-ranked or merged after tallying.

## Not in this plan

- Any code. Any change to a plan's body beyond the summary.
- A rewrite of plan 02's schema table or plan 04's type table, which are stale (A:28, A:29, A:49); they follow decision 8 and the phase 2 changes.
- A stable thing id with versions, which the design review proposes as the lasting fix for edits (DC:96). Item 2.3 is the interim fix; the larger change needs its own plan.
- A load and cost model for plan 02 (DC:159).
- The OAuth server beyond its metadata, webhooks, the extension bridge pages, and the native apps, which the independent review did not cover (IR:115).

## Reopens when

A phase 1 exit test cannot be met without a product change the owner has not decided. Anonymous search is found to return a private thing, in which case item 1.1 stops being ordered work and becomes an incident. The phase 3 people test shows the loop failing at a step this plan does not list. Phase 3's second type cannot be built without Worker or app code, which reopens decision 1.
