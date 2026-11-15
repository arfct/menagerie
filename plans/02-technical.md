# Technical decisions: one schema, three stores, renderers by type

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): share images are rendered in the Worker, not by og-svg ([11](11-brand-and-shell.md)), and preview keys are [29](29-image-previews.md)'s._

_Plan 02 of 06. 2026-09-21, amended 2026-09-22: entity plus relation replaces the collection, item, and annotation tables; OG images come from a stored image or og-svg, not Browser Rendering ([07](07-implementation.md)). Amended 2026-09-28 from the design notes review ([08](08-design-notes-review.md)): Queues are in, a revision per resource is named, deletion verbs and the search rule are stated. Amended 2026-10-03 from [10](10-urls-layout-structure.md): a `slug` column on collection entities and a `slug_redirect` table; link grants exchanged from a `?key=` query for a host-only cookie; `move_items` and `remove_items` as batched operations; the Saved collection as one row per person with the `saved` subtype; the page snapshot, image candidates, canonicalization, fetch order, and address guard under "Fetching a URL" there. Workers, D1, R2, and Durable Objects are given. Amended 2026-11-15 from [62](62-review-and-next-steps.md) decision 8: the Queue, revisions with `ETag` and `If-Match`, and `same_as` and merge are struck until something needs them; webhooks stay at one attempt; `Idempotency-Key` is built. Siblings: [01](01-intent-and-strategy.md), [03](03-social-fabric.md), [04](04-entity-types.md), [05](05-brand-and-positioning.md), [06](06-agents-and-mcp.md)._

## Summary

Every primitive is a D1 row: a collection is an entity, and membership, notes, statuses, comparisons, comments, and reactions are relation rows. Entity bytes live in R2, except small JSON bodies, which sit in a column. A data URL is derived on demand for export and ephemeral sharing, never stored. Rendering is client-side: a registry keyed by media type loads a renderer script into a sandboxed iframe on a separate origin. Durable Objects hold a single writer in three places and no data of record. The API is one OpenAPI document; the UI and MCP server are generated clients in one Worker. Every price below is cited as read on 2026-09-21.

## The received design is a server that renders; the thesis is a spec, three stores, and a client that renders

A relational database, a queue, a search index, and a template per type is reasonable and carries a machine to patch, which the no-upkeep constraint rules out. The thesis: the four primitives and the grant-based ACL fit one SQLite schema; bytes fit an object store under their media type; rendering is a client concern solved once by a registry.

## Storage

| Table                         | Key columns                                                                                                      | Notes                                                                                                      |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| social tables                 | as [03](03-social-fabric.md) states them                                                                         | person, auth, edges, groups, grants, oauth, activity                                                       |
| `entity`                      | `id`, `media_type`, `subtype`, `content_hash`, `scope`, `body`, `r2_key`, `title`, `preview_key`, `owner_id`, `shard` | `body` under the threshold, `r2_key` otherwise. Unique on `(media_type, content_hash, scope)`; `scope` is empty in global modes and the owner id in personal mode. A collection is a row here with the list media type and `subtype` of `list`, `ranked`, `saved`, or `setup`. |
| `entity_alias`                | `entity_id`, `uri`, `scope`                                                                                      | URIs: `google-place:`, `osm:`, `gtin:`, `asin:`, `isbn:`, `olwork:`, `imdb:`, `upc:`, `isrc:`, `https://`. Unique on `(uri, scope)`. |
| `entity_override`             | `person_id`, `entity_id`, `split_to`                                                                             | One person's split of a merge.                                                                             |
| `relation`                    | `id`, `kind`, `from_id`, `to_id`, `to_kind`, `author_id`, `via_client_id`, `position`, `attrs`, `visibility`     | `member` (collection to entity, fractional position, note in attrs; a reorder writes one row), `beats` (`{collection_id, category, at}`), `status`, `comment`, `reaction`, `follows`, `derived_from`. Unique on `(from_id, to_id)` for `member`. |
| `link_token`                  | `resource_kind`, `resource_id`, `token`                                                                          | The regenerable secret behind a `(link, role)` grant.                                                     |
| `webhook`, `webhook_delivery` | `person_id`, `url`, `secret`; `activity_seq`, `status`                                                           |                                                                                                            |

The schema is `worker/migrations/0001_init.sql`.

R2 prefixes: `bytes/{entity_id}`, `preview/{entity_id}/{variant}`, `export/{collection_id}/{format}/{activity_seq}`, `cache/og/{sha256(url)}`. Nothing in R2 is authoritative. The body-versus-R2 threshold is a config value, bounded above by D1's 2,000,000-byte row limit. A statement takes at most 100 bound parameters, so `add_items` batches.

## Renderers

`renderers.json` maps a media type (and schema.org sub-type) to a script. The product page fetches bytes through the API, where the ACL runs, and posts `{media_type, params, bytes}` into an iframe on the render origin, which serves renderer scripts and nothing else. Adding a type's preview is one row and one script. itty-bitty's renderers use this contract and load unchanged; the registry is shared so a format works in both.

The render origin is a separate registrable domain, not a subdomain. A subdomain can set a cookie scoped to the parent, and same-site cookies attach to its requests, so content rendered there could call the API as the viewer. The iframe carries `sandbox="allow-scripts allow-forms allow-popups"` without `allow-same-origin`; the product origin's CSP names the render origin in `frame-src` and never inlines user bytes; the bytes endpoint answers with `nosniff` and `Content-Disposition: attachment`.

## Ephemeral link

`export_entity(format=link)` reads bytes, compresses, base64-encodes, and returns a fragment URL that the render origin can decode and render with no API call. Import reverses it in the client, so the fragment never reaches a server. This is the itty-bitty format; existing links import through it. `CompressionStream` on Workers was verified in step 7; the client path remains the reference for import.

## ACL

`SELECT MAX(role)` over grants matching the viewer (person, group membership, `friends` via a friend edge, `link` via the current token, `public`), then a block check in either direction that overrides to none. The owner is admin. Every read, including bytes, passes through this one function.

As built (plan 62, 1.4 and 2.4): a personal-scope thing is seen through a collection only where its owner owns the collection or added the item, and adding someone else's personal-scope thing to a collection of yours stores your own copy (`derived_from` the original), never a reference; a profile cannot be added by anyone but its owner; the bytes and preview routes take a collection's link key (the `lk_` cookie or `?token=`), which opens only that collection's things.

## Durable Objects

Each call is a billable request and SQLite storage is billed on the D1 schedule (since January 2026), so an object exists only where one writer is required, writes through to D1, and keeps nothing D1 has.

- `CollectionCoordinator`, per collection with more than one `edit` grant: serializes reorders, batches writes, pushes to WebSocket clients. Dormant since 2026-10-18: no Durable Objects for live updates for now. Writes no longer notify it and the `/collections/{id}/live` endpoint is gone; open pages refresh when they're refocused instead. Only the WebSocket fan-out was ever built. Removed 2026-10-22 by the `deleted_classes` migration (v3); it held no data.
- `RankingSession` was planned here and dropped in step 10 (2026-09-22): the binary-search bounds derive from the stored `beats` relations, so there is no pending state to hold.
- `TokenRateLimiter`, per token: sliding window on writes and MCP calls, not public reads.

No object per MCP session. The MCP specification dated 2026-07-28 removed protocol sessions and replaced `resources/subscribe` with `subscriptions/listen` ([changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog), read 2026-09-21). The listen handler holds its subscription list for the life of the stream and reads `activity` since the last delivered `seq`.

## API and agents

One OpenAPI 3.1 document generates routes, validation, the UI client, and the MCP tool list. The MCP server runs in the same Worker over Streamable HTTP. Agent registration uses a Client ID Metadata Document as primary path; `/oauth/register` (RFC 7591, deprecated in 2026-07-28) stays for compatibility. PKCE with S256, RFC 9728 protected resource metadata, and RFC 8707 resource indicators are required by the spec. Scopes are `read`, `write:collections`, `write:social`, `share`. High-blast-radius tools return the spec's `input_required` result and complete on retry with `requestState`, adopted over a custom nonce because hosts implement that retry once for every server. Detail in [06](06-agents-and-mcp.md).

As built (2026-11-15): plan 62 decision 4 removes the `input_required` confirmation, with `requestState` and `confirm: true` (done on branch `plan-62-phases-1-2`; main still has the gate until that merges). Permanent operations (emptying Recently deleted, deleting the account, revoking all access) are done in the web app only and have no MCP tool; `delete_comment`, `delete_group` and `revoke_link` stay as MCP tools by the owner's decision.

## Resolvers and registry mode

`resolve_entity(type, hint)` is an endpoint and a tool, not a step inside `add_item`, because an importer needs candidates and confidence before committing. Per type: places by Google Place ID, then OSM id, then name within 50 m; products by canonical URL with GTIN or ASIN when the page yields one, OpenGraph fetched from a Worker and cached under `cache/og/`, with the client as fallback for sites that refuse datacenter fetches; recipes by canonical URL plus a hash of the normalized ingredient list, extracted client-side from JSON-LD, then microdata, then heuristics; colors by a hash of the ordered colors in CSS Color 4 syntax with the color space explicit. Registry mode per type is `global`, `global_override`, or `personal`; assignments in [04](04-entity-types.md).

## Unfurls

The canonical URL carries `og:title`, `og:description`, `og:image` for every user agent; link-grant URLs add `noindex`. The OG image is the stored image `preview_key` names when the entity or collection has one; otherwise a card composed in SVG and rasterized by [og-svg](https://github.com/arfct/og-svg), written to `preview/`, regenerated when `content_hash` changes. Browser Rendering is not used.

## Revision, concurrency, and caching

_Amended 2026-11-15 (plan 62, decision 8): the `revision` field, `ETag`, and `If-Match` below are struck until a feature needs them (exports stay keyed on `activity.seq`, as built); `Idempotency-Key` stays and is built._

Added 2026-09-28. Every resource has a revision: the highest `activity.seq` written against it. Responses carry it as `revision` and as the `ETag`; collection writes honor `If-Match`; `create_collection`, `comment`, and `invite` accept an `Idempotency-Key` so a retrying agent cannot double-write. Derived artifacts (exports, previews, OG cards, enrichment results) record the revision they were made from and are stale by definition when it moves. Public and link-shared pages are cached at the edge keyed on revision; everything narrower is `private`. Reads are cheap because writes do the work.

_As built 2026-11-15 ([62](62-review-and-next-steps.md), decision 8): `Idempotency-Key` is honored on every create (collections, items, comments, invites, entities), declared in the spec and taken by MCP tools as `idempotency_key`; a retry from the same person within 24 hours returns the first answer. Revisions, `ETag`, `If-Match`, and revision-keyed edge caching are not built._

## Queues

_Amended 2026-11-15 (plan 62, decision 8): struck. No Queue is built; webhooks stay at one attempt with no retry, and exports, OG cards, and enrichment run inline or under `waitUntil` until something needs a queue._

Added 2026-09-28, replacing the exclusion below. One Cloudflare Queue with its consumer in the same Worker carries webhook delivery with retry, export generation, OG card rasterization, and URL enrichment. A message names the source and its revision; the consumer drops a message whose revision is behind the row. A Queues consumer is a Worker, not a process, so the no-upkeep rule holds.

## Deletion

Added 2026-09-28. Five verbs, each its own operation: `remove_item` (the member row goes, the entity stays), `revoke` (a grant goes), unpublish (the `public` and `link` grants go, the resource stays), detach (an alias or `same_as` goes), and delete (`deleted_at` on the row; comments by a deleted person tombstone). Every read of a derived object under `preview/`, `export/`, or `cache/og/` passes through `roleFor` on its source, so a deleted or unpublished source makes its artifacts unreachable at once; the bytes follow by lifecycle rule. As built (plan 62, 1.7): deleting an account deletes its personal-scope entities, their R2 bytes and drawn covers, and the items elsewhere that held them; shared records it stored stay, ownerless.

## No upkeep

Excluded: a self-hosted search index (search is prefix match on `title` plus exact match on aliases). Any future full-text or geographic index is derived data, rebuildable, and filtered at query time by the same `visibleWhere` predicate as listing; an index is never a second access system, and a revocation takes effect at the next query. Entity bodies are opaque typed bytes, so a change in what a place or recipe holds is a renderer and resolver change, not a migration; a breaking shape gets a new `subtype` or versioned media type and old rows stay readable. Forced: 10 GB per D1 database, so growing tables carry `owner_id` as leading key and `entity.shard` names the database, one at launch; R2 bills operations not egress, so previews serve from R2 directly.

## Logging, proposed

For link-shared and public resources: path with the token replaced, status, duration, and an HMAC of address and user agent under a daily-rotated key, for rate limiting only. Not logged: token, referer, geolocation. Retention is the owner's call.

## Prices and limits, read 2026-09-21

No monthly bill is estimated; every usage input would be invented.

- Workers Free: 100,000 requests/day, 10 ms CPU. Paid: $5/month; 10M requests then $0.30/M; 30M CPU-ms then $0.02/M. <https://developers.cloudflare.com/workers/platform/pricing/>
- D1 Free: 5M rows read, 100K written per day, 5 GB. Paid: 25B reads then $0.001/M; 50M writes then $1.00/M; 5 GB then $0.75/GB-month. <https://developers.cloudflare.com/d1/platform/pricing/>
- D1 limits: 10 GB/database (Paid), 500 MB (Free); 2,000,000 bytes/row; 100 bound parameters; 30 s/query. <https://developers.cloudflare.com/d1/platform/limits/>
- R2: $0.015/GB-month, Class A $4.50/M, Class B $0.36/M, egress free. Free: 10 GB-month, 1M Class A, 10M Class B. <https://developers.cloudflare.com/r2/pricing/>
- Durable Objects Paid: 1M requests then $0.15/M; 400,000 GB-s then $12.50/M GB-s; storage 5 GB-month then $0.20/GB-month. Free: 100,000 requests and 13,000 GB-s per day. <https://developers.cloudflare.com/durable-objects/platform/pricing/>
- Durable Object limits: 10 GB/object, 30 s CPU/request, 15 min alarm wall time. <https://developers.cloudflare.com/durable-objects/platform/limits/>
- Since 2026-09-01, D1 on Workers Free fails queries past the daily row limit until 00:00 UTC. <https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/> Free is for development; launch is on Paid.

Not verified: D1 FTS5; the body/R2 threshold. `CompressionStream` on Workers was verified 2026-09-22 (step 7).

## Steelman: Durable Objects as the database

One object per collection, 10 GB each, no shard key. It assumes queries stay inside one collection. The friends' map, place page, and aggregate ranking join across collections, so this means a fan-out or an index outside the objects, which is D1 rebuilt by hand.

## Calibration

Gray: the shard-split trigger; the body/R2 threshold; how many product sites refuse Worker fetches; whether og-svg's font and layout support covers every card. Certain: agents and humans reach an access decision through the same function.

## Reopens when

D1 raises the per-database limit or adds cross-database joins. Durable Object pricing changes materially. The MCP spec changes registration or subscriptions again. The social layer is extracted. A renderer needs `allow-same-origin`.

A decision here does not change unless one of these inputs has.
