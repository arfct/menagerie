# Blobs / Sharing Network — Distillation

## The one-sentence version

The lightest possible place to store **things** (entities) and let people **collect, annotate, share, and view** them as lists.

## What it's actually made of

Four primitives, nothing more:

1. **Entity** — a thing with an identity. A place, a piece of gear, a Gmail filter, a color palette, a Chrome search, a bookmark. Type-tagged, with a canonical representation (JSON, URL, file) and a human preview.
2. **Collection** — an ordered list of entities, owned by someone, with per-item notes. "My Brooklyn coffee map," "My desk setup," "My terminal config."
3. **Annotation** — a person's own details layered on an entity or collection item: a comment, a rating, a "why I use this," a local override. Every annotation has a visibility (me / list / friends / public).
4. **Person** — who owns and shares. Needed the moment two people are involved; friends/follows hang off it.

Everything from the original thread fits: a Creator Micro layout is one entity of type `keyboard-config`; a "setup" is a collection of `gear` entities with annotations; a shared map is a collection of `place` entities.

## The two hard problems (everything else is CRUD)

- **Dedup / entity registry.** Two people adding "Sey Coffee" or the same Cannondale should hit the same entity. Needs a resolver per type (Google Place ID, ASIN/UPC, URL canonicalization, content hash for configs). This is the moat if it works and the mess if it doesn't.
- **Import / export bridges.** Store what already exists (`.profile`, filter XML, `.bttpresetzip`, palette files) rather than inventing formats. Preview + partial merge is the value-add; extensions/accessibility hacks are the last resort for things with no export (Chrome searches).

## Stack ranking

The core trick, borrowed from the restaurant-ranking apps: you never assign a score. When you add a place, it asks "better or worse than X?" a few times (binary search against your existing list), and your **personal ranked list** falls out of the pairwise answers. Scores are derived, not entered.

How it maps onto our primitives:

- **A ranking is a Collection with a type of `ranked`** — ordered by comparison, not by hand. Scoped per entity type (or per category: "Brooklyn coffee," "keyboards"). You can't compare a bike to a Gmail filter.
- **The pairwise answer is an Annotation** — `A > B`, timestamped. Keep the raw comparisons, not just the resulting order, so the list can be recomputed, and so "this beat that" is shareable and disputable.
- **Insertion flow:** new entity → 3–6 comparisons against items at the midpoint of your list → slotted. Optional tiers (great / good / fine) to cut the number of comparisons and give a coarse bucket first.
- **Derived per-person score** (0–10, one decimal) from position in list, normalized. Purely a display artifact of the ordering.
- **Aggregate score** across people = mean of per-person scores, or better: Bradley–Terry / Elo over everyone's pairwise results. Pairwise aggregation is the reason this works across taste — it doesn't assume everyone's "7" means the same thing.

Why it fits this project specifically:

- It's the cheapest possible way to get **signal on entities** without asking for reviews. A comparison takes one tap.
- It works on **any dedup'd entity type**, not just restaurants — gear, palettes, terminal setups, keyboard configs.
- It gives collections a **reason to be viewed**: "my top 10 keyboards" is more interesting than "keyboards I have."
- It makes the dedup problem pay off immediately: a shared entity registry is what makes cross-person aggregation possible.

Risks: comparisons only make sense within a coherent category, so category boundaries become a product decision. And re-ranking (tastes change) needs a lightweight "re-compare these two" surface.

## Social infrastructure — the layer under everything

Maps, setups, and configs all need the same thing: people, a graph between them, and a way to say who can see and touch a collection. Build this once, generically, before the maps-specific features. Keep it small; this is not a social network, it's the plumbing for sharing.

### Identity

- `Person`: id, handle (unique, changeable with redirect), display name, avatar, bio. Sign-in via Apple / Google / passkey; email as recovery. No passwords.
- Multiple auth providers can attach to one Person; merging two accidental accounts is a support action, not a feature.
- Everything a person creates is owned by their Person id, never by the auth provider.

### Graph

Three relationships, all stored as edges on Person:

- **Follow** — one-way, no approval. Subscribes you to their public activity. Cheap.
- **Friend** — mutual, requires accept. Unlocks `friends` visibility and the aggregate views.
- **Block** — one-way, hides you from them and them from you across every surface, and silently breaks follow/friend.

Plus **Groups**: a named set of Persons owned by one of them ("Brooklyn crew," "Japan trip 2027"). Members can be added by the owner (or by any member, per group setting). Groups exist so you can share to a set of people without naming them every time, and so a shared list can have a shared audience.

### Access control

Every Collection (and, where it matters, every Annotation) has an **ACL**. The ACL is a list of grants; a grant is `(principal, role)`.

Principals:

- a **Person**
- a **Group**
- **friends** (the owner's current friends — dynamic, re-evaluated on read)
- **link** — anyone holding the secret link token (per-collection token, revocable/regenerable)
- **public** — anyone, including logged-out, indexable

Roles, strictly ordered so a higher role implies the lower ones:

- **view** — see it, save/duplicate from it
- **comment** — plus comments and reactions
- **edit** — plus add/remove/reorder items and write item notes
- **admin** — plus change the ACL, rename, delete (owner is always admin)

Rules:

- Evaluation is the **max role across all matching grants**, minus anything blocked. Block wins over every grant.
- The three common presets are just ACLs: **Private** = no grants; **Link** = `(link, view)`; **Public** = `(public, view)`. "Friends can comment" = `(friends, comment)`. The UI shows presets; the data model is always the grant list.
- Items inherit the collection's ACL. Annotations default to their author's chosen visibility but can never exceed the ACL of the collection they're attached to.
- Entity-level things (a place page, the friends' map) aren't ACL'd directly — they're **derived**: you see whatever annotations and collection memberships your grants already give you access to. No separate permission system for aggregates.
- A public collection is indexable and gets a stable canonical URL; link-only gets `noindex` and a token URL; anything narrower requires sign-in.

### Sharing surfaces

- **Share sheet** on any collection: copy link (creates/reuses token), add people or groups with a role, toggle friends/public presets. One screen, same everywhere.
- **Invite**: sharing to an email/phone that isn't a Person yet creates a pending grant that attaches on sign-up. This is how the graph seeds itself.
- **Requests**: someone with view can request edit; someone with a link can request to be added as a named person (so revoking the link doesn't lose them).

### Activity, feed, notifications

- An **activity log** per collection: who added/removed/reordered what, comments, ACL changes. Visible to anyone with view. Attribution on collaborative lists comes from here for free.
- **Feed**: activity from people you follow or are friends with, filtered by what you're allowed to see. Reverse-chron, no algorithm in v1.
- **Notifications**: mentions, comments on your stuff, saves/duplicates of your collections, friend requests, share invites, edits to lists you follow. In-app plus optional email/push; digest by default.

### Safety minimum

- Block (above), report a person or collection, delete anything you own, delete account (hard-deletes your collections and annotations, anonymizes your comments on others' lists).
- Rate limits on invites and comments.

### Data model sketch

```
Person(id, handle, name, avatar, bio)
Edge(from_person, to_person, kind: follow|friend_request|friend|block)
Group(id, owner, name)  GroupMember(group, person, added_by)
Collection(id, owner, type, title, …, link_token?)
Grant(collection, principal_kind: person|group|friends|link|public, principal_id?, role)
Item(collection, entity, position, added_by)
Annotation(id, author, target: entity|collection|item, kind, body, visibility)
Activity(collection, actor, verb, target, at)
```

## MCP — agents as first-class clients from day one

The web UI, the mobile app, and an agent talking over MCP are three clients of the same API. Design rule: **every action a person can take in the UI is one API call, and every API call is one MCP tool.** No UI-only paths. If it can't be expressed as a tool, it doesn't ship.

### Why from the beginning

- The natural way to add a place in 2026 is to tell your assistant "save that ramen spot from the group chat to my Tokyo list." Typing into a search box is the fallback, not the primary.
- Import bridges become mostly free: an agent that can read Google Maps / Apple Maps / another ranking app / a `.bttpresetzip` and call our `add_item` tool *is* the importer. We write the resolver, not the scraper.
- Curation is where agents shine: "make a list of the coffee places I've been to in Brooklyn that I ranked above 8," "merge these two lists and dedupe," "what do my friends recommend near Prospect Park?"
- It's how the non-maps content types (terminal configs, keyboard layouts, filters) get in and out without us building a UI per type.

### Server surface

**Tools** (verbs, mirror the API 1:1):

- Entities: `resolve_entity(type, hint)` → canonical id or candidates; `get_entity`, `search_entities`
- Collections: `list_collections`, `get_collection`, `create_collection`, `update_collection`, `add_item(s)`, `remove_item`, `reorder`, `duplicate_collection`, `follow_collection`
- Ranking: `compare(a, b, winner)`, `next_comparison(collection)` — so an agent can drive the pairwise flow conversationally
- Annotations: `annotate`, `comment`, `react`, `set_status(entity, been|want|recommend)`
- Sharing: `get_acl`, `grant`, `revoke`, `create_link`, `invite`
- Social: `search_people`, `follow`, `friend_request`, `list_friends`, `create_group`, `add_to_group`
- Aggregates: `friends_map(bbox|near, filters)`, `place_page(entity)`, `overlap(person)`, `feed`, `notifications`

**Resources** (nouns, read-only, URI-addressable): `blobs://person/{handle}`, `blobs://collection/{id}`, `blobs://entity/{id}`, `blobs://me/saved`, `blobs://me/feed`. Agents can subscribe to a collection resource and get change notifications — this is "follow list" for machines.

**Prompts**: a handful of canned flows — `import_from(source)`, `rank_my(category)`, `plan_trip(city, friends)`.

**Apps / embedded UI**: the same preview components (map with pins, ranked list, place card) render inside a host that supports MCP Apps, so "show me my Tokyo list" in a chat shows the actual map, not a text dump.

### Auth and ACL for agents

- MCP server speaks **OAuth 2.1 with dynamic client registration**, same as our own clients. An agent gets a token scoped to a Person: it is that person, with a **scope subset** they chose at connect time (`read`, `write:collections`, `write:social`, `share`). No agent-level identity in v1 — agents act *as* someone, never on their own behalf.
- **ACL evaluation is identical** for agents and humans; there's no privileged path. An agent holding my token sees exactly what I see.
- Every write via MCP is recorded in the **activity log with `via: <client_name>`**, so a collaborative list shows "<person> (via <assistant>) added 3 places." Revocable per client from settings.
- Destructive or high-blast-radius tools (`grant` to public, `revoke` all, `delete_collection`, `remove_item` on shared lists) require the `share`/`admin` scope and return a confirmation payload the host can surface before executing.
- Rate limits are per token, stricter than for the UI; bulk operations (`add_items` with 500 places) are the intended path for imports, not 500 calls.

### Consequences for the architecture

- API is the product. OpenAPI spec first; UI, mobile, and MCP server are all generated/thin clients over it.
- Entity resolvers are exposed, not hidden: `resolve_entity` accepts messy input (a name, a Maps URL, a photo of a menu, a pasted config) and returns candidates with confidence — this is the tool agents will call most.
- Webhooks + resource subscriptions from day one, because agents want to *react* to "a friend added a place near you," not poll.
- Export is a tool too: `export_collection(format)` returns JSON / GeoJSON / KML / CSV / the native config format. No lock-in by omission.

### Not in MCP v1

- Agent-owned identities and agent-to-agent sharing (an agent publishing a list as itself).
- Third-party tool marketplace / plugins running on our side. We expose tools; other people's servers do the fetching.

## Shared maps — the feature set

The use case: I keep track of places I like, curate them into lists, share those lists with friends, and can see what my friends have on theirs. Everything below is built from the four primitives and the social layer above; only the place-specific parts are new.

### Entities: places

- `place` entity keyed on Google Place ID (fallback: OSM ID, then name+lat/lng within ~50 m). Cached name, address, category, coordinates, hours, photo.
- Add flow: tell an agent (MCP `resolve_entity` + `add_item`), search box (Places autocomplete), paste a Google Maps / Apple Maps URL, or share-sheet from the Maps app on mobile. Each resolves to one place entity.
- Import bridge: Google Maps "Saved" lists via Takeout (JSON/CSV), Apple Maps Guides (share link), exports from other ranking apps — or an agent reading any of those and calling `add_items`. Dedup on import is the registry earning its keep.

### Personal layer: "my places"

- One implicit collection per person: **Saved** — everything you've ever added, with status per place: `been`, `want to go`, `recommend`. This is the raw material; lists are curated from it.
- Optional pairwise ranking on `been` places, scoped by category ("coffee," "dinner") and optionally by city.
- Per-place private notes (Annotation, visibility=me): "get the cardamom bun," "closed Mondays."

### Curated lists

- A list is a `Collection` of `place` entities: title, description, cover, optional city/region, ordered by hand or by rank.
- Per-item public note (Annotation, visibility=list): the one-liner that makes a curated list worth reading.
- Sharing is the generic ACL: private / link / friends / public presets, plus named people and groups with view/comment/edit. Link is the v1 default — the whole point is "here's my Tokyo list" as a URL.
- Collaborators are just `edit` grants (a group trip list = a Group with edit). Additions attributed via the activity log.
- Preview: rendered map with pins + scrollable list, works logged-out for link/public, has OG image for iMessage/Slack unfurls.

### People

- Uses the social layer as-is: friends unlock the aggregate views below; follows give you a feed of someone's public lists.
- Maps-specific seeding: contact import and "invite to this list" — these lists are only interesting when your actual friends are on them.

### Aggregate views (the payoff)

- **Friends' map**: one map showing every place any friend has saved, with pin styling by how many friends have it. Filterable by friend, category, status, and "friends who've `been` vs `want to go`."
- **Place page**: for a single entity — which friends saved it, their statuses, their notes (if visible to you), their rank/score, which lists it appears on, and the aggregate friend score.
- **Overlap**: "places we've both been / both want to go" between you and one friend. Trivial to compute, surprisingly sticky.
- **Nearby**: friends' places near me right now. Requires location permission; mobile-first.
- **List feed**: new and updated lists from people you follow.

### Adding from others' stuff

- Any place you see — on a friend's list, on the friends' map, on a place page — has one-tap **Save** (to your Saved, with status) and **Add to list…** (picker, with "new list").
- Whole-list actions: **Save all** to your Saved, **Duplicate list** to make your own copy you can edit, **Follow list** to keep it in your library live (it updates when they update it).
- Provenance kept: your copy remembers which list it came from, so a place page can show "via <person>."

### Comments

- Comments require the `comment` role on the list; place-level comments are annotations visible to friends. Threaded one level.
- Reactions (a few emoji) on list items as a cheaper-than-comment signal.
- Maps-specific notification: a friend saved a place you `recommend`ed. Everything else comes from the generic notification layer.

### Not in shared-maps v1

- Check-ins / a visit log with dates (a `been` boolean is enough to start).
- Reservations, hours-aware "open now," directions — deep-link out to Google/Apple Maps instead.
- Public discovery / explore beyond your graph. Friends-first; the aggregate-score math from the ranking section comes online once there's overlap.

## What to cut for v1

- Editing/merging configs → later. v1 is upload, preview, collect, share URL.
- Aggregate/cross-person scores → later. Personal stack ranking is in v1 (it's just an ordered collection plus pairwise prompts); the aggregation math waits until there's enough overlap between people's lists.
- Public discovery / explore → later. Friends, follows, comments, and the friends'-map aggregate views are in v1 for the maps wedge (see above); anything beyond your own graph waits.
- Voice macros, JS/CSS overrides → parked, they're their own products.

## Candidate first wedge (pick one)

- **Shared maps** — *leading candidate; feature set spelled out above.* Broadest appeal, dedup is solved by Place IDs, preview is a map.
- **Setups / gear** — strong social pull, dedup via product URLs, preview is photo + list.
- **Creator Micro configs** — smallest, already has a willing user, clean JSON.

## Open questions

- Is the entity registry global-shared or per-user-with-merging?
- Microformats: publish collections as h-feed/h-entry so they're portable and indexable?
- Domain / name direction?
