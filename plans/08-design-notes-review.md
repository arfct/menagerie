# Design notes review: what to keep, add, and reconsider

_Plan 08 of 08. 2026-09-28. Reads the owner's "Brooklyn: Product & System Design Notes" (September 2026, addendum 2026-09-27) against plans [00](00-summary.md) through [07](07-implementation.md) and the code as of commit 1184a14. The notes were written independently of the plans and use the codename; where they and the plans disagree, this document says which should move. Additions that need no owner decision are applied to [02](02-technical.md), [04](04-entity-types.md), and [05](05-brand-and-positioning.md) with this date. Items under "Reconsider" are proposals and wait on the owner._

_Amended 2026-11-15 from [62](62-review-and-next-steps.md) decision 8: items 2 (`same_as`, merge, promotion), 3 (Queues), and 4 (revision, `ETag`, `If-Match`) are struck until something needs them; the `Idempotency-Key` half of item 4 is built. Item 1 (Link fallback) does not depend on `same_as` to ship._

## Summary

The notes and the plans agree on the model: a typed entity is the primitive, a collection is an entity, an item carries context the entity does not, views are separate from structure, a person is not an account, a share link is a principal, discovery is not access, and every client including an agent goes through one API and one access function. All of that is built. The notes add five things the plans lack and the tables can take as they stand: a Link entity as the universal fallback for any URL, a `same_as` relation and an explicit merge, Cloudflare Queues for derived work, a revision number per resource with cache and concurrency semantics hung off it, and a `contribute` role. The notes also reopen four decisions the plans took: entities are immutable, grants are flat, registry scope is set per type, and Person lives outside the entity graph. Each of those is the owner's call, and the recommendation on each is below. The notes' naming section is older than plan 05: `menagerie.fyi` is registered, and nothing in the notes fires a reopen condition.

## The received view is that the notes replace the plans; the thesis is that they refine them

The notes are a system design; the plans are a build order that has been run. Reading the notes as a new specification would reopen every step. Reading them as an audit of the plans finds that the code already holds most of the notes' "strong working decisions" and that the rest sort into cheap additions and a few real forks. The thesis: **the notes change what the second wave builds, not what v1 is.**

## Keep: already decided the same way and built

| Notes say | Plans and code |
| --- | --- |
| Entity is the universal primitive; Collection is an Entity | `entity` table; a collection is a row with the list media type and a `subtype` ([02](02-technical.md)) |
| Item carries order, annotation, attribution, presentation apart from the entity | `relation` rows of kind `member` with `position`, `attrs`, `author_id`, `via_client_id`, `visibility` |
| Views are orthogonal to structure | Renderer registry keyed by media type; the map is a view over a collection of places, not a collection type |
| Person and Account are separate | `person` and `auth_identity`; ownership references `person_id`, never a provider ([03](03-social-fabric.md)) |
| Share links are principals with capability, scope, revocation | `link` principal kind with a regenerable `link_token`; `revoke_link` is a tool |
| Discovery never implies access; existence is a permission decision | A viewer without a grant gets 404 on a collection and on its bytes; search runs under `visibleWhere`; aggregates hold no grants |
| Agents record agent identity and the human principal | `via_client_id` on every relation and activity row; `roleFor` reads only the person |
| One core model for web, native, extensions, agents | One OpenAPI document generates the UI client and the MCP tool list; 84 operations, 58 tools |
| Renderers receive the minimum representation, never graph access | Sandboxed iframe on a separate registrable domain receives `{media_type, params, bytes}` and nothing else |
| Workers + D1 + R2 + CDN; Durable Objects only for coordination; no KV | Two Durable Objects, both coordination; no KV binding |
| AI is optional enrichment, never on the read path | No model call anywhere in the Worker; agents are clients |
| Pinned snapshots must be possible | Every entity is content-addressed and immutable, so every reference is a snapshot by construction |
| Color accepts hex, RGB, HSL, P3; a wide-gamut canonical | Colors are stored in CSS Color 4 syntax with the space explicit, which admits `oklch()`; OKLCH as the preferred authored form is a renderer choice, not a schema one |
| Reads cheap, writes do the work; exports on demand, cached, invalidated by revision | Exports are written under `export/{collection}/{format}/{activity_seq}`; previews cache for a day |

Nothing here needs to change. The value of the notes on these points is that they state the reasons, which the plans mostly do not; where a plan is thin on the reason, the notes are the better text to link.

## Add: fits the tables as they stand, applied or ready to apply

1. **Link is the universal fallback.** The notes' ingestion pipeline is fetch, extract, classify, resolve, enrich, with a Link entity so that ingestion succeeds before understanding. Plan 04 scored `bookmark` at 6 and left it out of v1; the `text/uri-list` renderer already exists. Change: any URL given to `resolve_entity` or `add_item` returns at least one candidate, a Link entity aliased to the canonical URL, and the per-type resolvers run after it, not instead of it. When a resolver later finds the richer entity, the Link is connected to it by `same_as` (item 2) and the item may be re-pointed. Applied to plan 04's inventory as a v1 type. Verified in code: no resolver claims a bare URL today, so `resolve_entity` returns no candidate for one and the `text/uri-list` renderer has nothing to render; this is a gap, not a nuance.
2. **`same_as`, merge, and promotion.** The plans have `entity_override` for one person splitting a merge, and no merge. Add relation kind `same_as` between two entities; add a `merge(from, into)` operation that moves aliases and `member` rows, writes `merged_into` on the old row, and keeps the old id resolving as a redirect; and add `promote(entity)` that moves an entity from personal scope to global scope keeping its id. Both are `input_required` tools. This is the notes' "explicit merge rather than silently changing references," and it is a prerequisite for item 1 and for the second-wave types that split on identifiers (books, products).
3. **Queues for derived work.** Plan 02 excluded "any queue worker with a process to monitor." A Cloudflare Queues consumer is a Worker and has no process. Today OpenGraph fetches, export writes, and webhook deliveries run inline or under `waitUntil`, which drops work on failure, and webhook retry is an open owner task that was going to need a Cron Trigger. Change: one queue, one consumer in the same Worker, carrying webhook delivery with retry, export generation, OG card rasterization, and URL enrichment for item 1. Each message carries the source revision (item 4) and the consumer discards a message whose revision is behind the row. Plan 02 amended.
4. **A revision per resource, and what hangs off it.** The notes want a monotonic revision on every entity so that derived artifacts can say what they were made from. The plans already have one and do not name it: the highest `activity.seq` for a resource. Change: expose it as `revision` on collection and entity responses and as the `ETag`; honor `If-Match` on collection writes for optimistic concurrency; key public-page and export caching on it; accept an `Idempotency-Key` on the POST operations that are not already idempotent by construction (`create_collection`, `comment`, `invite`). Plan 02 amended.
5. **`contribute` role.** The notes' capability set is view, contribute, edit, manage. The plans' is view, comment, edit, admin. The one the plans lack is contribute: add items and edit or remove your own, never someone else's. It is what a group trip list and the notes' shared contact bundle need. Change: roles ordered `view < comment < contribute < edit < admin`; `add_items` needs contribute; `update_item`, `remove_item`, and `reorder` need edit unless the item's `author_id` is the viewer. Touches the CHECK constraints in migrations 0001, the `roleFor` table test, and the share sheet. Applied to plan 03 as a proposal; not built.
6. **Link expiry.** `link_token` has no `expires_at`. Add it; the share sheet offers none, 7 days, 30 days. Password and usage history are the notes' further options and wait.
7. **Deletion vocabulary and derived artifacts.** The notes distinguish delete, detach, unpublish, revoke, and remove-from-collection, and require that privacy-sensitive deletion also removes derived artifacts. The code has each verb but the plans never list them together. Change: plan 02 states the five, and a rule that every object under `preview/`, `export/`, and `cache/og/` is unreachable once its source is deleted, because every read of one passes through `roleFor` on the source. Verified in code: an entity delete removes its `bytes/` object and nothing under `preview/`, `export/`, or `cache/og/`, so the read-path rule is what protects those today and a lifecycle rule should clean them.
8. **Search is never a second access system.** The code filters search by the same `visibleWhere` predicate as listing. Plan 02 amended to say so as a rule that binds any future full-text or geographic index: an index is derived data, rebuildable, and filtered by the same predicate at query time; a revocation takes effect at the next query with no index rebuild.
9. **Schema evolution is a media-type concern.** Entity bodies are opaque typed bytes; the relational schema holds identity, relations, and access. So a change to what a place or recipe contains is a change to a renderer and a resolver, not a migration; when a shape breaks, it gets a new `subtype` or a versioned media type and the old rows stay readable. Plan 02 amended with this sentence, which answers the notes' schema-evolution section for the entity side. Migrations remain for the relational tables.
10. **Inventory rows.** Event, file, and organization added to plan 04's inventory and rubric. Event scores 5: no public identifier, no renderer, ICS both ways, invitations already sent by calendar apps, not ranked. Its value in this product is as a property of a trip collection, not as a collected thing, and that is where it should first appear. File scores 6 and is reference-plus-metadata in the notes' sense: the alias is the external URL and the bytes are optional. Organization scores 2 and waits for a relationship vocabulary to give it a use. Software is the existing `app` row; snippet is the existing prompt, terminal, and keyboard config rows.
11. **Homepage and visual rules.** The notes' homepage is one plain line, one small interactive example, a short tour of renderers, one action. Plan 05 said the front page describes what the visitor was sent. The two agree for a link arrival; for a cold arrival the notes' shape is the right one and the current home page has the line and the action but no example or tour. Decided 2026-09-28 by the owner: the isometric type gallery (#32, #33) is the tour. One 3D object per type from plan 04, the four v1 types lit and the rest dimmed, so the page is the index into the system the notes describe and reports the build order without copy. Plan 05 amended with the homepage shape, the gallery decision, and four visual rules from the notes: color carries meaning or is absent; warmth comes from type, spacing, and content; a type keeps its own shape; cards preview and compose but are not the interface. The gallery's header comment in code still calls it a proposal not linked from the homepage; that line and the link are the first homepage change.

## Reconsider: the owner's decisions the notes reopen

### A. Immutable entities versus editable entities with revisions

Plan 01: entities are content-addressed, "editing stored entities" is not in v1, and a change is a new entity. The notes: "a wiki of things" with direct collaborative editing, revision history, property-level provenance, and corrections a person authors first and a canonical record accepts later. That is the largest gap, and the wiki framing in the notes' branding section depends on closing it.

Two ways to close it. Keep immutability and treat an edit as a new entity with a `derived_from` relation and a re-pointed member row; history is the chain, and dedup and stable ids are untouched, but two people editing the same recipe fork it, and "accept this correction" has nothing to accept into. Or add an `entity_revision` table: the entity id is stable, each revision is content-addressed with `author_id`, `via_client_id`, source, and provenance kind (sourced, extracted, authored), the entity points at its head, and the `(media_type, content_hash, scope)` uniqueness moves to the revision table so dedup on create matches any revision. Property-level provenance becomes a diff between revisions with the source recorded per revision, which is the calm form the notes ask for.

Recommendation: the second, before any copy says wiki, and not before. It rewrites step 3's store and the entity tests, and it needs items 2 and 4 first. The one thing to protect: a reference from a collection stays a reference to the entity, and a pinned reference names a revision. That gives the notes' live-versus-snapshot choice with one nullable column on the member row.

### B. Flat grants versus explicit permission ancestry

Plan 03: grants on a resource, evaluated as the highest match; items inherit the collection's; an annotation never exceeds it. The notes: an entity declares permission parents, possibly several, and authorization walks upward; containment and inheritance are different edges; caches carry generations; revocation is synchronous; the system can explain a grant path.

The case the plans do not cover is nesting. A collection can already be a member of a collection, and today the child has only its own grants, so sharing a trip does not share the day lists inside it. The notes' router-in-two-networks case is the same shape.

Recommendation: one relation kind, `inherits_from`, from a resource to a permission parent, with `roleFor` walking it to a fixed depth (four) with a visited set, taking the maximum role found. No cache, because `roleFor` is two or three indexed queries today and nothing has measured it. No deny rules, as the notes also say. The explain-path the notes want is a debug response from the same walk, listing each parent visited and the grant matched. Multiple parents come free from the relation table. This is small, and it is a model change, so it waits for the owner. If taken, the listing-side workload the notes describe ("all visible entities tagged X") is answered as it is today: `visibleWhere` expands to the union of what the viewer can see, and inherited grants are materialized into that predicate on write, keyed by revision, which is a derived index under item 8's rule.

### C. Registry mode per type versus scope per entity, with promotion

Plan 04 sets `global`, `global_override`, or `personal` per type. The notes make resolution scope (local, namespace, global) a property of the entity, independent of type and of visibility, so that a private place uses the Place schema from day one and can be published later. The storage already agrees with the notes: `entity.scope` is a column, empty or the owner id. What the plans lack is the namespace level (a group's scope) and the promotion operation.

Recommendation: adopt the notes' three-way vocabulary; the per-type mode becomes the default scope for a new entity of that type, not a constraint; `promote` from item 2 moves an entity from personal to global keeping its id; namespace scope waits until a group wants a private registry. Small once item 2 exists. Owner's call because plan 04's mode table is one of the decisions the owner took.

### D. Person as an entity in the graph

Plan 03 keeps Person in the social tables behind the extraction seam, with the rule that no query joins a moving table to a staying one; `contact` is a personal-mode mecard entity. The notes make Person "a general platform entity," able to appear in contact collections, authorship, groups, and relationships, with a profile as its renderer and field-level privacy.

Recommendation: keep the seam. Add a `Person` JSON-LD entity type in the second wave, aliased `person:{id}` to the social row only when that person opts in, with the profile page rendering the entity and the social row supplying handle and avatar through `describe(kind, id)`. Private fields live on the entity under the entity's grants, which is where the notes' "seeing a collection containing a Person must not expose private fields" is enforced for free. This satisfies the notes without breaking the seam rule. It is a second-wave type and should be scored in plan 04's rubric when the wave is ordered.

### E. Tags as entities and typed relationships

The plans have no tags and a fixed relation vocabulary. The notes make a Tag an entity with explicit subtags and computed members, warn that member counts leak, and want arbitrary typed edges (manufactured-by, works-at, inspired-by).

Recommendation: typed edges need no decision; `relation.kind` is a string, and the vocabulary grows as a resolver needs a kind. Tags as entities: a `tag` media type, a `tagged` relation, members computed as the backlink filtered by `visibleWhere`, no count shown. Second wave, after B, because a tag page is the first listing whose membership crosses collections and it needs the materialized visibility predicate B describes.

### F. Query collections and the document mode

Not in the plans. The notes list query and hybrid collections and a document/sequence mode. The notes' own low-cost model argues against computing membership on read.

Recommendation: defer both. If a query collection is wanted, it is materialized on write into ordinary `member` rows stamped with the revision that produced them, and re-run from the queue when a source changes. The document mode overlaps with setups; plan 04's reopen condition ("a setup needs structure an item list cannot hold") is the test for whether it is needed, and it has not fired.

### G. Native surfaces

The notes want thin native pieces: share extension, capture, auth, notifications. The plans are web only.

Recommendation: a Web Share Target in the web manifest and a bookmarklet first, both near zero cost and both reaching the share sheet on Android and the desktop. An iOS share extension is the first native piece if usage asks for it. Owner's call on whether native is in scope at all.

### H. Naming and URL grammar

The notes say no name or domain is selected, list TLD candidates, and sketch `nicholas.[brand].fyi/places/favorites`. Plan 05 and naming.md record `menagerie.fyi` registered on 2026-09-22, and none of naming.md's reopen conditions has fired. The notes' section is the older text.

Two things in it are still live. First, "a wiki of things" as a descriptor. Plan 05's one line is "Keep things, make lists, share them"; the notes' line is stronger on what makes the product different and weaker on what a person does with it. Recommendation: test it as the second line on the homepage, and do not put wiki in copy until A is taken, since a wiki that cannot be edited invites the wrong expectation. Second, handle subdomains. They are cheap on Cloudflare (wildcard DNS, one route) and they make a person's space read as theirs. Two costs: a session cookie set on the apex flows to every handle subdomain unless it is host-only, and the render origin argument in plan 02 must stay a separate registrable domain, which it is. And the path grammar the notes sketch (`/places/favorites`) assumes collections are addressed by type and slug, which they are not; they are `/c/{id}`. Recommendation: defer subdomains until collections have slugs, and record the cookie rule now.

### I. The v1 type set

The notes' stress set is Place, Product, Person, Event, Color, Recipe, Link. The plans' v1 is places, recipes, colors, setups (product). The difference is Link, Person, Event. Recommendation: Link enters v1 by item 1 because it is the fallback, not a type. Person and Event join film, music, and books as candidates for the second wave, and the rubric in plan 04 orders them: Person is unscored, Event scores 5. The owner orders the wave.

## Stale in the notes

- "No final product name or domain has been selected." Superseded by plan 05 and naming.md.
- "Assuming Cloudflare is the substrate." Decided and deployed; the two Workers, the database, and the buckets are in owner-tasks.md.
- "Add Durable Objects only for real coordination problems." That is what plan 02 does; the notes and the plans agree, and the count is two.
- Manifest and Folio are rejected in the notes; neither appears in naming.md, so nothing to record.

## What changes in the sibling plans today

- [02](02-technical.md): Queues replace the queue exclusion; revision, ETag, `If-Match`, `Idempotency-Key`; the deletion vocabulary; the search rule; the schema-evolution sentence.
- [03](03-social-fabric.md): `contribute` recorded as a proposed role, not built.
- [04](04-entity-types.md): `link` into v1 as the fallback; event, file, organization rows.
- [05](05-brand-and-positioning.md): homepage shape; visual rules; "a wiki of things" as a candidate second line, gated on A.
- [07](07-implementation.md): a pointer to this plan for the order of the second wave.

Nothing under "Reconsider" is applied.

## Proposed order for the second wave

Items 2 and 4 first, because A, C, and every later type depend on them. Then item 1 and 3 together, since enrichment is the first queue consumer. Then A if the owner takes it, then B, then the types (film, music, books, Person, Event) each as one step with plan 07's exit test shape: messy input returns candidates with confidence, and two people adding the same thing produce one row. E and the homepage (gallery moved out of the lab, the interactive example) can run alongside the types. G and H's subdomains last.

## Calibration

Gray: whether `roleFor` with a four-deep walk stays under a few milliseconds without a cache; whether `entity_revision` can keep the store's read path as simple as it is; whether "a wiki of things" tests better than the current line. Certain: every "strong working decision" in the notes' section 13 except editable canonicalization and explicit permission ancestry is already true of the code, because each maps to a table or a function named above.

## Reopens when

The owner takes or declines A, B, C, D, or G, which moves that section into the plan it belongs to. A second-wave type cannot be expressed as one step. The notes are revised.

The notes confirm the model and reorder the second wave; the two decisions that matter are whether entities become editable and whether grants inherit.
