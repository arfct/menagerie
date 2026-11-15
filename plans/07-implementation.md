# Implementation plan: fourteen steps from an empty repository to launch

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): the UI stack is TanStack Start, not React Router ([19](19-tanstack-proposal.md), [23](23-tanstack-implementation.md)); `CollectionCoordinator` was removed ([02](02-technical.md)); share images are rendered in the Worker with no `OG_SVG_URL` ([11](11-brand-and-shell.md)). The order of work after step 13 is [62](62-review-and-next-steps.md)._

_Plan 07 of 07. 2026-09-21. Siblings: [00](00-summary.md) through [06](06-agents-and-mcp.md). This plan orders the work those plans decided. It decides nothing about the product; the decisions it needed were the owner's and are recorded in the second section._

## Summary

Code starts with the schema and the OpenAPI document, not the map. The order is: settle the data model, scaffold, write the spec, build the entity store, build identity and `roleFor`, build collections, connect an agent over MCP with a personal token, stand up the render origin, build the web UI, ship the four types, add ranking, add the social features, finish OAuth and MCP hardening, then exports, unfurls, and launch. Every step has an exit test. Eight owner decisions gated steps; all were taken on 2026-09-22 and are recorded below with the further choices made the same day. Five Artifact repositories supply code or precedent. I have not run any of this; the plan is a reading of plans 00 through 06 and the sibling repositories as of today.

## The received order is the maps app first; the plans say model first

Plan 01 closes with the sentence that decides this document: "The first code is the typed entity store and the OpenAPI document; the map comes after." Plan 06 says an agent is a client from day one. The thesis: **an agent calling `add_item` against a spec-generated API is the first end-to-end demonstration**, and it needs no renderer, no map, and no sign-in screen. The UI comes after the API has one working client.

This plan is not a schedule. No step carries a duration, because no input for one exists.

## Decisions that gate steps

All eight were taken by the owner on 2026-09-22, in this session. Recorded here so no step re-asks.

1. **Data model**: entity plus relation, as plan 00 describes. Plans 01, 02, and 04 are amended in step 0. PR #1 had recorded the gap.
2. **Render origin**: deferred. Renderers serve from a `*.workers.dev` subdomain, which is a separate registrable domain from `menagerie.fyi`, so plan 02's cookie argument holds. A named domain replaces it when the owner registers one.
3. **`menagerie.fyi`**: registered 2026-09-22 through Porkbun, per the .fyi registry's RDAP record. No nameservers were delegated at that check. In step 1 I create the Cloudflare zone and report the two nameservers; the owner sets them at Porkbun.
4. **UI stack**: React Router 7, Cloudflare Vite plugin, Tailwind 4, as in [arfct/vapor](https://github.com/arfct/vapor).
5. **Email**: Resend, over HTTP from the Worker, for magic links and invites. The owner supplies the API key; I add the DNS records to the zone.
6. **Sign-in providers in v1**: Google, email magic link, Apple. The owner has an Apple Developer Program membership and supplies the Services ID and key. Passkeys were not selected.
7. **Notifications**: written directly to D1 in the same request that writes the Activity row. Three Durable Objects as plan 02 lists them; plan 03's Person Durable Object is amended out in step 0.
8. **License**: MIT, matching vapor, itty-bitty, and og-svg.

Further decisions taken the same day:

- **Cloudflare**: the owner's account on Workers Paid, authenticated on this machine by `wrangler login`. I create D1, R2, and Durable Object bindings as steps need them.
- **Places**: Google Places API (New), key supplied by the owner, stored as a Worker secret.
- **Map**: MapLibre GL with Protomaps vector tiles as one PMTiles file in R2, served through the Worker. No tile vendor, no key. A one-time extract is needed; the region set is not decided.
- **OpenGraph images**: a stored image referenced from the database when the entity or collection has one; otherwise a card synthesized by [arfct/og-svg](https://github.com/arfct/og-svg). No Browser Rendering.
- **Second wave**: film, music, and books. The alias table carries IMDb, UPC, ISRC, ISBN, and Open Library work ids as URI schemes from migration 0001, and `global_override` mode exists from step 3 so books can use it.
- **MCP host for testing**: Claude Code, through a project `.mcp.json`.
- **Secrets**: `worker/.dev.vars`, gitignored; production values by `wrangler secret put`.
- **Pull requests**: one per step, stacked, each branched from the previous step's branch. I start the next step without waiting for review; the owner merges the stack together. CI must pass on each.

## Steps

Each step ends with the test that says it is done. Steps 3 through 6 need no browser.

### 0. Settle the schema and amend plans 01, 02, 04

Proposal, following plan 00: a collection is an entity whose media type is the project's own list type and whose body holds kind, title, and description; membership, position, note, pairwise comparison, status, comment, and reaction are rows in one `relation` table `(id, kind, from_id, to_id, author_id, position, attrs, visibility, created_at)`; aliases are URIs in `entity_alias(entity_id, uri)`; ownership is `owner_id` on entity and `author_id` on relation. Grants address `(resource_kind, resource_id)` as plan 03 requires. Saved is one collection entity per person.

Exit: plans 01, 02, and 04 read the same schema as plan 00, and migration `0001` exists.

### 1. Scaffold

npm workspaces: `worker` (API, UI, MCP in one Worker, per plan 02), `render` (the render origin, static assets only), `spec` (the OpenAPI document and generators), `renderers` (the registry and scripts). TypeScript, Vite, `wrangler`, `vitest` with `@cloudflare/vitest-pool-workers`, eslint, D1 migrations under `worker/migrations`. A GitHub Actions workflow running typecheck, lint, and test on pull requests. The `gh` token in use here cannot push workflow files; the owner pushes that file. The Cloudflare zone for `menagerie.fyi` is created and its nameservers reported. `LICENSE` is MIT.

Exit: `npm test` passes on an empty suite; `wrangler dev` answers a health route; local D1 migrations apply.

### 2. The OpenAPI document

`spec/openapi.yaml`, version 3.1, covering every route in plans 02, 03, and 06: entities, collections, relations, grants, links, invites, requests, people, edges, groups, feed, notifications, reports, auth, oauth, export. Each operation carries an `operationId`, an `x-mcp-tool` name where plan 06 names one, and an `x-scope`. Generators produce TypeScript types, request validation, the UI client, and the MCP tool list from this one file. The URI scheme follows `menagerie.fyi`.

Exit: every tool in plan 06 and the distillation maps to one operation; a test fails when the Worker serves a route the document does not describe.

### 3. Entity store

`PUT` on entities is idempotent on `(media_type, content_hash)` with SHA-256 over the bytes. Body in the column under a configured threshold, R2 under `bytes/{entity_id}` above it. Alias lookup. Registry mode per type: `global`, `global_override` with `entity_override`, `personal`. The bytes endpoint answers `nosniff` and `Content-Disposition: attachment`. `resolve_entity` exists as an endpoint with a hash-only resolver; per-type resolvers arrive in step 9.

Exit: the same bytes stored twice produce one row; an alias resolves to its entity; the threshold moves a body between column and R2 with no change to reads.

### 4. Identity and `roleFor`

Person, HandleRedirect, AuthIdentity, sessions. Google, magic link by Resend, and Apple. Edge, Group, GroupMember, Grant. `roleFor(viewer, resource)`: owner returns admin; a block in either direction returns none; otherwise the highest matching grant across person, group, friends, link, public. Every read in every later step calls it through one module, per the extraction seam in plan 03.

Exit: a table-driven test covers each principal kind at each role, block in each direction, the owner, a deleted person, and a logged-out viewer.

### 5. Collections and relations

Create, list, get, update, delete, duplicate, follow. Members with fractional position so a reorder writes one row. `add_items` batches under the 100-bound-parameter limit. Notes and statuses as relations. Saved created on first use. Link token create and regenerate. One Activity row per write with `via_client_id`. `describe(kind, id)` for the moving side of the seam.

Exit: full CRUD through the generated client; the activity log records every write; a viewer without a grant receives 404 on the collection and on its bytes.

### 6. MCP with a personal token

The MCP server over Streamable HTTP in the same Worker, tools generated from the spec, resources for person, collection, entity, Saved, feed. Auth is a personal access token issued from settings, standing in for OAuth until step 12. `input_required` on the tools plan 06 lists. `subscriptions/listen` reading `activity` from the last delivered `seq`.

As built (2026-11-15): plan 62 decision 4 removes the `input_required` confirmation, with `requestState` and `confirm: true` (done on branch `plan-62-phases-1-2`; main still has the gate until that merges). Permanent operations (emptying Recently deleted, deleting the account, revoking all access) are done in the web app only and have no MCP tool; `delete_comment`, `delete_group` and `revoke_link` stay as MCP tools by the owner's decision.

Checked 2026-09-22: `@modelcontextprotocol/sdk` 1.30.0, the newest published, declares `LATEST_PROTOCOL_VERSION = "2025-11-25"`, keeps `Mcp-Session-Id`, and has `resources/subscribe` with no `subscriptions/listen`. It does not implement 2026-07-28. The project ships its own server in `worker/src/mcp/`: stateless JSON-RPC over Streamable HTTP, tools dispatched to the API in process, negotiating 2026-07-28 and falling back to 2025-11-25 and 2025-06-18 for older hosts. The `input_required` result shape (`status`, `requestState`, `input`) follows the plan's description and is unverified against a host; a signed `requestState` binds the confirmation to the tool, arguments, and person for ten minutes. Cloudflare's `agents` package was not checked once the SDK it wraps was found short.

Exit: a host connects, calls `resolve_entity` then `add_item`, and the activity log shows the write "via" the client name.

### 7. Renderers and the render origin

`renderers.json` keyed by media type and schema.org sub-type. The product page fetches bytes through the API and posts `{media_type, params, bytes}` into an iframe on the render origin with `sandbox="allow-scripts allow-forms allow-popups"` and no `allow-same-origin`. CSP on the product origin names the render origin in `frame-src`. Port the recipe and color renderers from [arfct/itty-bitty](https://github.com/arfct/itty-bitty) unchanged, add generic fallbacks for JSON, text, and an OpenGraph card. Ephemeral link export and import in the itty-bitty format. `CompressionStream` runs on workerd: verified 2026-09-22 by a test that encodes a link in the Worker and decodes it with the shared codec.

Exit: a recipe entity renders in the iframe; its ephemeral link renders with the API stopped; an existing itty-bitty link imports.

### 8. Web UI

React Router 7 with Tailwind 4. Pages: sign in, library, collection view (list plus renderer), share sheet, Saved, settings with connected clients and tokens, and the logged-out collection page for link and public grants carrying `og:title`, `og:description`, `og:image`, the microformats plan 05 specifies, and `noindex` on link grants.

Exit: a link-shared collection opens for a visitor who has never signed in; every grant the share sheet writes is one `roleFor` test already passes.

### 9. Four types

Places: resolver by Google Place ID through Places API (New), then OSM id, then name within 50 m; Takeout CSV import; a MapLibre renderer over Protomaps tiles served from R2. Recipes: JSON-LD, then microdata, then heuristics, extracted client-side; identity is canonical URL plus the normalized ingredient hash. Colors: hash of the ordered colors in CSS Color 4 syntax with the color space explicit; the itty-bitty renderer shows one sRGB color today, so palettes and Display P3 are extensions. Product and the `setup` collection kind: canonical URL after redirects and parameter stripping, OpenGraph fetched from the Worker and cached under `cache/og/`, client fallback, GTIN or ASIN when present.

Exit per type: messy input returns candidates with confidence; two people adding the same thing produce one entity row.

### 10. Ranking

_Amended by [54](54-ranking-as-a-sort.md) (proposed): rank becomes a sort with per-person rows, and the ranked kind folds into list._

Order derived from stored `beats` relations; `next_comparison` and `compare`; the 0 to 10 score is a display artifact of position; a re-compare of two ranked items moves the winner above the loser when the answer disagrees with the order.

Built 2026-09-22 without the `RankingSession` Durable Object plan 02 lists. The binary-search bounds for an item derive from the answers already stored about it (beat the item at index i: slot at or above i; lost: below), so there is no pending state to hold and nothing a second writer could corrupt. Plan 02's object count falls to two. Plan 02 is amended.

Exit: inserting into an n-item list takes at most ceil(log2(n + 1)) comparisons (6 for the 64th item); recomputing order from the raw comparisons equals the stored order. Both hold in `worker/tests/ranking.test.ts`.

### 11. Social features

Follow, friend request and accept, block that deletes every other edge between the two. Groups. PendingGrant on invite, converted at sign-up. AccessRequest. Feed as a reverse-chronological read of Activity filtered by `roleFor`. Notifications as direct D1 writes. Comments threaded one level, reactions, Report, account deletion as plan 03 specifies. Rate limits on invites and comments. `CollectionCoordinator` for collections with more than one `edit` grant.

Exit: after a block, neither person appears to the other on any surface the test enumerates; after deletion, no row names the person except tombstoned comments, and the handle resolves to nothing.

### 12. OAuth 2.1 and MCP hardening

Authorization code with PKCE S256, Client ID Metadata Documents as primary registration, `/oauth/register` for compatibility, RFC 9728 protected resource metadata, RFC 8707 resource indicators. The consent screen with the four scopes and plan 06's wording. `OAuthClient`, `OAuthToken`, per-client revocation. `TokenRateLimiter` Durable Object. Prompts `import_from`, `rank_my`, `plan_trip`. The MCP Apps `ui://` resource wrapping the collection view; no host has been tested, per plan 06.

Exit: a host completes the OAuth flow without a pre-registered client; `grant` to public returns `input_required` and completes on retry with `requestState`; a revoked token fails every tool.

### 13. Exports, unfurls, webhooks, launch

Built 2026-09-22. OG images are a stored cover or an og-svg card behind `OG_SVG_URL`, with SVG served when unset. Webhooks deliver once per activity row, signed per Standard Webhooks; no retry sweep. The launch checks are in `docs/deploy.md`; the owner's remaining actions are in `owner-tasks.md`.

`export_collection` in JSON, GeoJSON, KML, CSV, and the native format, written under `export/{collection_id}/{format}/{activity_seq}`. OG images: a stored image when the record references one, else a card from [arfct/og-svg](https://github.com/arfct/og-svg). Plan 02's Browser Rendering choice is amended out. Webhooks with signed deliveries. The logging policy in plan 02. Paid plan is in place; the render origin domain, if the owner names one, replaces the workers.dev origin here. README with the MIT license and the itty-bitty attribution line. Launch definition is plan 05's.

Exit: plan 05's launch definition holds, and plan 01's proposed success test is runnable: a shared link renders for someone who has never signed in, and an entity exports to an ephemeral link and renders there.

## What the org already has

- [itty-bitty](https://github.com/arfct/itty-bitty): the renderer contract and the ephemeral link format. Steps 7 and 13.
- [og-svg](https://github.com/arfct/og-svg): SVG to PNG on Workers for OpenGraph. Step 13.
- [link-previews](https://github.com/arfct/link-previews): OpenGraph and iMessage unfurl practice. Step 8.
- [vapor](https://github.com/arfct/vapor): the Workers toolchain, `@modelcontextprotocol/sdk` in production, Durable Objects with WebSockets. Steps 1, 6, 11.
- [geocode](https://github.com/arfct/geocode): described as tiny geospatial tools. Contents not read; a candidate for the 50 m match in step 9.

## Steelman: build the maps app first

Every field is known, one resolver, one preview component, and a demo exists after one step instead of nine. It relies on the second type never coming, and plan 01 ships four. The indirection in steps 0 through 3 is cheaper than migrating a maps schema, which is plan 01's argument restated for ordering.

## Calibration

Gray: whether MCP before UI holds if no host in reach implements 2026-07-28; whether `subscriptions/listen` fits a Worker's request lifetime; the Protomaps extract region; whether Google's Places terms permit storing Place IDs alongside OSM data in one row. Not verified: any library version, any Cloudflare binding under `vitest-pool-workers`, the contents of `geocode`. The one certain claim: a step that skips `roleFor` on a read cannot pass step 4's test suite, because the suite is what step 4 produces.

## After launch

Added 2026-09-28. The second wave's order is proposed in [08](08-design-notes-review.md): `same_as` and merge, then revision and idempotency, then the Link fallback with Queues, then the owner's decisions on editable entities and permission inheritance, then the types.

## Migrations on production

Added 2026-11-15 (#232). Production is no longer empty, so a migration is held to three rules:

1. **Bookmark first.** Before a migration that changes or deletes rows reaches production, record a D1 Time Travel bookmark (`npx wrangler d1 time-travel info collections --remote`) and put it in the PR; a restore is `wrangler d1 time-travel restore collections --bookmark=<id> --remote`. CI applies migrations on the merge, so the bookmark is taken before merging.
2. **Count before and after.** The migration's header comment states which rows it changes and why; the PR records the production count of those rows before the merge and reads it back after the deploy. A test runs the migration's statements against seeded rows.
3. **A query-plan test per new index.** Each new index gets a test that runs `EXPLAIN QUERY PLAN` on the queries it is for and fails when the index is not used (`worker/tests/migration-plan.test.ts`). A unique key that writers conflict on is a column, not an expression repeated in each `ON CONFLICT` clause: migration 0028 made the mark key the generated column `relation.mark_key`.

## Reopens when

The owner names a render origin domain, which changes step 7's deploy target only. The MCP SDK ships 2026-07-28, which makes the in-house server in step 6 replaceable. Plan 01 changes the v1 type list. Any plan 00 through 06 reopens on its own terms.

The first pull request after this one carries migration `0001` and the amended plans, and nothing else.
