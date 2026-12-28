# Agents and MCP: what a person authorizes and what an agent can do

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): follow is gone from the `write:social` scope ([26](26-friends-and-notifications.md), [48](48-friends-as-a-group.md)); the two Ask tools are [57](57-friends-map-and-thing-page.md)'s, proposed. [62](62-review-and-next-steps.md) decision 4 removes confirmation: permanent operations are web-only, and deletes go to Recently deleted._

_As built (plan 62, decision 5): `validated()` enforces each operation's `x-scope` from the spec. Public operations (callable signed out, limited to 600 a minute per address): health, the type catalog and schema, renderers, sign-in and unsubscribe routes, logout, getEntity, listAnchors, getEntityPeople, getShareLinks, getEntityPreview, getEntityBytes, exportEntity, listCollections (by owner), getCollection, getCollectionBySlug, exportCollection, collectionOgImage, collectionActivity, listComments, peekInvite, getPerson, and the OAuth server routes. Every other operation, search, people search, resolve, and lookup included, answers a signed-out caller 401._

_Plan 06 of 06. 2026-09-21. Siblings: [01](01-intent-and-strategy.md), [02](02-technical.md), [03](03-social-fabric.md), [04](04-entity-types.md), [05](05-brand-and-positioning.md). OAuth tables, scopes, `roleFor`, and attribution are [02](02-technical.md)'s and [03](03-social-fabric.md)'s; linked, not re-argued._

## Summary

An agent is the person who connected it, holding a token with scopes chosen on one consent screen. Every tool is an API call a person could make in the UI, grouped here by the ask: add, import, curate, rank, share, ask. The person stays in control through `roleFor`, tools that can all be undone, per-token rate limits, and per-client revocation. Verified against the MCP specification dated 2026-07-28.

## The agent surface is a consent screen and a tool list

The received view is an integration: a chat box, or a server-side importer. The distillation makes an agent a third client of the same API and says the project writes the resolver, not the scraper. The thesis: **everything behind the consent screen and the tool list is the API every client uses**, so those two are the whole design.

## Connecting

1. The host presents a client id, primarily a Client ID Metadata Document at an HTTPS URL; `/oauth/register` remains for older hosts.
2. The person signs in and sees the client name, its origin, and four scopes with one plain line each:
   - `read`: see what you can see.
   - `write:collections`: create and change your lists, notes, statuses, rankings.
   - `write:social`: follow, friend, group, comment, react.
   - `share`: change who can see a list. Each such call asks again before it runs.
3. The token is bound to that person and client. Settings shows one row per client with Revoke. Past writes stay in the log as "person (via client)".

## Tools by the ask

- Add. "Save that ramen spot to my Tokyo list": `resolve_entity(type, hint)` returns candidates with confidence; the agent asks when confidence is low, then `add_item`, `set_status`, `annotate`.
- Import. `import_from(source)` is a prompt. The agent reads Takeout, an ephemeral link, a recipe page, a palette file, a product URL, calls `resolve_entity` per row and `add_items` in batches. Dedup is the registry's.
- Curate. "Merge these two lists and dedupe": two `get_collection` reads, a union by entity id, `add_items`, then `delete_collection`, which sends the old one to Recently deleted. "Coffee places I ranked above 8": read the ranked collection, filter, `create_collection`, `add_items`. There is no `merge` or `filter` tool; the agent does that work and the server only writes.
- Rank. `next_comparison(collection)` and `compare(a, b, winner)` drive insertion in three to six questions. `rank_my(category)` starts it.
- Share. `grant`, `revoke`, `create_link`, `invite`, `get_acl`, behind `share`. `revoke` takes one grant at a time; revoking all access is the web app's.
- Ask. `friends_map`, `overlap`, `place_page`, `feed`, `notifications`; `plan_trip(city, friends)` composes them. All `read`. _Amended 2026-11-08: `friends_map` and `place_page` were never built and left the spec, which had advertised them to agents as tools that answered 404. Both were specced on statuses, which marks replaced (plan 25), and `place_page`'s friend score predates rank as a sort (plan 54). They come back with routes and mark-shaped schemas or not at all. `plan_trip` now composes `list_friends`, a friend's collections, and `overlap`; a thing's friends' marks are `GET /entities/{id}/marks`._

Nothing here is outside the distillation's list.

## Resources and subscriptions

Person, collection, entity, Saved, and feed are `GET` routes exposed as resources under the URI scheme that follows the domain. A `subscriptions/listen` request naming a collection delivers `notifications/resources/updated` when its activity table gains a row: follow-list for machines.

As built (2026-11-15): the scheme is `menagerie://` (`menagerie://me`, `menagerie://collection/{id}`, `menagerie://types/{type}`); `collections://`, the scheme until then, is still read and subscribed to as an alias but no longer listed.

## Embedded UI

MCP Apps (`io.modelcontextprotocol/ui`, stable 2026-01-26) lets a tool point at a `ui://` resource rendered in the host's sandboxed iframe. The collection view is one such resource wrapping the renderer registry. No host was tested; whether the renderers run under the Apps sandbox, map tiles in particular, is unverified.

## Control

`roleFor` sees only the person, so an agent sees exactly what the person sees. `TokenRateLimiter` is stricter than the UI; bulk tools are the path past it. Revocation is per client.

Agents cannot do what cannot be undone ([62](62-review-and-next-steps.md), decision 4). Deleting a collection or removing items moves them to Recently deleted for 30 days, where the person, or an agent with `restore`, brings them back; so those tools run without asking. Three operations are web only: purging Recently deleted (one entry or all), deleting the account, and revoking all access to a collection. Each is permanent, and the spec gives them no `x-mcp-tool`, so no tool exists; the API refuses an agent's token on them and does them for a browser session. The earlier gate, `input_required` with a signed `requestState` and `confirm: true` for hosts without it, is gone: it relied on the host showing the server's text to the person, which no host was confirmed to do, and a model could pass `confirm: true` itself. Making a collection public no longer asks; it is one `revoke` from undone, and the activity log names the client that did it.

The limits, as of 2026-10-10, per token: 360 MCP requests and 360 writes a minute, a sliding window held in memory; and a budget of things written, 5,000 a rolling hour and 20,000 a rolling day, held in the limiter's storage so eviction doesn't reset it. A write costs the number of things in its `items`, `item_ids`, `entity_ids`, or `members`, else 1, so a bulk call is fast but not a way past the ceiling. A browser session writes up to 600 a minute and has no budget. Past a limit the answer is 429 with when to try again. The bulk tools: `add_items`, `update_items` (notes and tags, including `add_tags` and `remove_tags`), `move_items`, `remove_items`, `set_order` (a whole order), and `mark_things` (up to 100 things). The MCP `initialize` instructions, `skill.md`, `llms.txt`, and the OpenAPI description all state the limits.

From an agent's week of imports (2026-10-10): a tool refuses arguments it doesn't take (it had sent `page` to `get_collection` and been handed the first page three times), with a pointer to `cursor`; `replace_item_entity` says `unchanged` when nothing changed; `add_items` returns `results`, one per input (added, already, duplicate of an earlier input with `same_as`, unresolved), and the first of two inputs naming one thing wins, where before the second's note landed at the first's place; a collection's first page carries `coverage` (items without a picture, a link, or a note, counted and the first 100 named) and each section its `item_count`; a 429's body carries `retry_after_seconds` and which limit was reached; and `resolve_entity`'s description lists each type's identifier schemes and how to tell branches of a place apart. Filed for later: place photos (#106), importing a Google Maps shared list (#107), and telling same-name branches apart (#108).

Entity bytes may contain text addressed to an agent. The server cannot control the agent's model. It returns content as typed data with a media type, keeps every write behind a scoped tool, leaves nothing permanent to a tool, and logs `via_client_id` so a bad run is readable and revocable. Hypothetical: a page tells an agent to share every list publicly; without `share` the call fails on scope; with it, the lists go public, the activity log names the client, and the person revokes the grants and the client. A page that tells an agent to delete everything sends it to Recently deleted, from which it comes back.

## Specification, read 2026-09-21

Current version 2026-07-28. Streamable HTTP is the transport; HTTP+SSE is deprecated. OAuth 2.1 is required. RFC 7591 dynamic registration is deprecated in favor of Client ID Metadata Documents. RFC 9728 and RFC 8707 are MUST. PKCE S256 is MUST. Protocol sessions and `Mcp-Session-Id` are removed. `resources/subscribe` is replaced by `subscriptions/listen`. Servers MUST rate limit and sanitize outputs; clients SHOULD confirm sensitive operations. Sources: <https://modelcontextprotocol.io/specification/2026-07-28/changelog>, <https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization>, <https://modelcontextprotocol.io/extensions/apps/overview>. Not confirmed: `ToolAnnotations` fields; any host's Apps support beyond the published matrix; whether Cloudflare's MCP libraries implement 2026-07-28.

## Not in v1

Agent-owned identities, agent-to-agent sharing, third-party plugins running server-side.

## Steelman for agent identities

Attribution would be exact and a person could follow an assistant's picks. It assumes an audience for what an agent says on its own behalf; friends-first has none in v1.

## Calibration

Gray: scope wording and scope-to-tool mapping are proposals; renderers under the Apps sandbox. `delete_comment`, `delete_group`, and `revoke_link` cannot be undone either, but they are minor and stay as MCP tools by the owner's decision (2026-11-15). Certain: an agent can see and do only what its person can, because the only path to an access decision is `roleFor` and it never reads the client.

## Reopens when

Agents need their own identity. The RFC 7591 deprecation window closes. An observed injection reaches a write the mechanisms did not stop. MCP Apps changes status or a tested host fails to render. A UI action cannot be one tool call.

An agent is the person who connected it, and every control here is one the person already has.
