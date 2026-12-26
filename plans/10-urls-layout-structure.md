# URLs, layout, and structure: what the reference check changes

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): `/following` now redirects to `/friends` ([24](24-pages-and-people.md)); signed in, `/` is the Gallery ([11](11-brand-and-shell.md)); "Set status" became marks ([25](25-marks.md)); ranking became a sort ([35](35-single-type-lists.md), [54](54-ranking-as-a-sort.md))._

_Plan 10 of 10. 2026-10-03. Siblings: [00](00-summary.md) through [09](09-interface.md). Plan 09 describes the shell and pages and was corrected on this date from a signed-in look at the reference; this plan takes the next step and says what that look should change in the product's addressing, its layout, and its structure. The reference is an old product and this plan does not copy it; it borrows the parts that are structural and declines the parts that are habits of a single-type image product. Items marked **owner** wait on a decision; everything else is applied to the sibling plans today. Plan [11](11-brand-and-shell.md) (2026-10-04) replaces this plan's one top bar with a column shell; the addressing here is unchanged._

## Summary

Three changes to addressing: a collection gets a readable URL under its owner's handle with the opaque id as the permanent fallback, every mode of a page is a route, and an open item is a child route of the list it was opened from. Two changes to layout: the shell loses the drawer and rail and keeps one top bar, and a collection page is a centered document under that bar with its view remembered per collection. Four changes to structure: Saved is a real collection, Add grows a picker step for pages that yield many things, bulk select with add, move, and remove joins the collection page, and a share link is the collection's own URL with a key that a browser exchanges once. Everything the reference does because it is an image product, or because it is one feature inside a search engine, is declined and named.

## The received view is that a well-structured old product is a template; the thesis is that its structure is right and its content model is wrong

The reference has had years to settle its skeleton: one library, collections as the unit, a pseudo-collection for everything saved, modes as routes, an item that opens beside its list. That skeleton is worth keeping because it came from use, not from a design review. But every item in it is an image with a caption, there is one owner per collection, and the only other person is "anyone with the link." Its content model is the thing this product exists to replace. The thesis: **take the skeleton, replace the content model, and let the typed entity, the grant, and the person change what the skeleton holds without changing its shape.**

## URLs

What the reference does: one prefix, nouns under it, an opaque 22-character id per collection, a fixed id for the all-items collection, every mode as its own path (`reorder/list/{id}`, `select/list/{id}`, `list/{id}/add-from-url`), a search path with the query as a segment, and the open item as a fragment on the collection's URL rather than a page of its own. One URL per collection no matter who may see it; access changes what the URL shows, not what the URL is.

### Take

- **Modes are routes.** Reorder, select, add, and share are child routes of the collection, so back closes a mode, a reload keeps it, and a mode can be linked. The reference puts the mode before the noun; here the noun comes first.
- **The open item is a child of the list.** Opening an item from a collection does not leave the collection; the URL gains a segment and the side sheet shows the item. Closing it is back. The reference does this with a fragment; here it is a path so the server can render it and a shared link to an item in a list opens the list with that item open.
- **One URL per collection, for everyone.** A collection's address does not change when its visibility does. Who may see it is a grant, not a different URL.

### Evolve

- **Readable addresses under the handle.** Plan 08 item H deferred handle subdomains until collections have slugs and nothing gave them slugs. A collection gets `slug`, unique per owner, set from the title at creation and changeable; `slug_redirect(owner_id, old_slug, entity_id)` keeps old links resolving, as `HandleRedirect` does for handles. The readable form `/@{handle}/{slug}` is the canonical URL for every collection; `/c/{id}` resolves every collection forever and redirects to it. Entities keep `/e/{id}`: an entity is global and deduplicated, nobody owns a ramen shop, so it has no handle to live under. People move to `/@{handle}`; `/p/{handle}` redirects. Subdomains stay deferred; the path form gives most of the readability at none of the cookie cost. Decided 2026-10-03: the `@` form is taken, and every list gets a slug, set from the title at creation and present whether or not the list is shared, so sharing never changes an address.
- **The share key rides the URL once.** The reference's link is the collection URL made visible to anyone. Here a link grant is a token ([02](02-technical.md), `link_token`), and the plan had it in the path. Instead the shared form is the collection's URL with `?key={token}`; the server checks the key, writes a host-only cookie granting that one resource, and redirects to the clean URL. The link a person pastes is the same link anyone with access sees, plus a key; the page they land on is the clean one; revoking the token ends the cookie's effect at the next request. Costs: the grant lives in a browser, so a second browser needs the link again, which is the same as the reference. The ephemeral fragment export ([02](02-technical.md)) is unchanged; it is not a grant. Decided 2026-10-03: taken.
- **Search as a query string.** `/search?q=`, not a path segment, so a query with a slash or a question mark survives. Filters on Saved are also query strings (`/saved?type=place`), so a chip's state is a link.

### Do differently

- **Entities have addresses.** The reference's item has no URL of its own because an image saved from a page is not a thing anyone refers to twice. Here an entity is referred to constantly: by two friends' lists, by an agent, by an export. `/e/{id}` is a real page showing the entity, the lists the viewer may see it in, and its provenance; the in-list form adds the list's context. Both exist, and the canonical tag on the in-list form points at the list, not the entity, so an unfurl of a shared item shows the list it came from.
- **The Add route is the share target.** `/add?url=&title=&text=` is the Web Share Target in the manifest ([08](08-design-notes-review.md), G) and the bookmarklet's destination, and `/c/{id}/add` is the same flow started inside a list. The reference's add flows are three pages for three sources; here one route takes a URL, text, a file, or nothing and lets the resolver decide.

### The route table

| Route | Holds | Notes |
| --- | --- | --- |
| `/` | logged out: the type gallery; signed in: the library | unchanged |
| `/saved`, `/saved?type=` | the Saved collection with type chips | a real collection, below |
| `/@{handle}` | a person | `/p/{handle}` redirects |
| `/@{handle}/{slug}` | a collection, readable form | canonical for every list; the slug exists from creation |
| `/c/{id}` | a collection, permanent form | always redirects to the readable form; `/c/{slug}` (the form people guess) redirects to the signed-in person's own collection by that slug, otherwise not found. Every collection the API returns carries `url`, the readable form, so no client composes one (added 2026-10-28) |
| `…/e/{title-slug}-{entity_id}` | an item open in the side sheet, under either collection form | server-rendered; back closes; the bare id redirects (plans/68) |
| `…/reorder`, `…/select`, `…/add`, `…/share` | modes of a collection | each a child route with its own bar and Done |
| `/e/{title-slug}-{id}` | an entity on its own | "In your lists," provenance, export; the bare id and older titles redirect (plans/68) |
| `/add` | the global Add flow and the share target | query prefill |
| `/search?q=` | results | sections by kind |
| `/following`, `/settings`, `/import`, `/new`, `/login` | as plan 09 | `/new` stays a page so the share target can land on it |
| `?key={token}` on any collection form | a link grant, exchanged for a cookie and stripped | replaces the token-in-path form; without cookies the page is read at `?token=` (plans/68) |

## Layout

What the reference does: a top bar with the mark, a search field, help, and the account, present only on the library and results pages. A collection page replaces the bar with a back arrow and a menu, centers its title and description, puts the count and age at the left of a row whose right end holds Share, Add, and Select, and remembers a grid or list layout per collection. The grid is a masonry of image cards. The open item is a side panel about a third of the window wide, in the flow, with the grid reflowing beside it. Dark is a cool-tinted near-black set from the parent product's settings.

### Take

- **The collection page as a document.** Title, description under it, one row with the count and age at the left and the actions at the right, then the items; left-aligned, by the owner's decision of 2026-10-03, where the reference centers. No sidebar, no persistent chrome competing with the list. This is what makes a shared list read as something a person made rather than a screen in an app, and it is the page a logged-out visitor lands on, so it carries the product.
- **The side sheet, in the flow.** An item opens beside its list and the list reflows; the sheet is about a third of the window; previous and next move through the list without closing it. Plan 09 has this since its correction.
- **The view remembered per collection.** A collection carries its default view; the reference remembers grid or list. Here the owner picks List, Grid, Map, or Ranked and the collection opens that way for everyone; a viewer can switch for the session. The default follows the kind until the owner sets one: places open on the map, palettes in the grid, a ranked list ranked, everything else as a list.
- **The dark palette tinted, following the device.** Already plan 09's position; the reference confirmed it.

### Evolve

- **One top bar, no drawer, no rail.** Plan 09 proposed a drawer at large widths and a rail at medium for five destinations. The reference has three real destinations and no side navigation at all, and it does not feel underpowered. Three destinations do not need a drawer: Library, Saved, and Following sit in the top bar as text tabs from medium up and as a bottom bar on compact; People is reached through search and through any avatar; Add is a button in the bar on medium and up and a floating button on compact. The top bar stays on every signed-in page, unlike the reference, because search and the account should be one click away from a list. The size-class table in plan 09 loses its navigation column's drawer and rail rows and the content region gains the width they held. This removes two components, `NavigationDrawer` and `NavigationRail`, from the build. Decided 2026-10-03 and applied to plan 09, with one addition from the owner: navigation is a zooming hierarchy. Library, collection, and item are three levels, each a route; entering a level is a container transform from the tapped card; leaving is back, as the browser's button, the arrow in the bar, or a swipe from the left edge. The tabs choose a root; everything else is depth.
- **The empty state has two actions.** The reference's empty collection offers Add and a way to go find things. Plan 09's rule 7 allowed one action. An empty list offers Add and Import; an empty Saved page offers Add and a link to the gallery. Rule 7 changes to "one or two actions."
- **Count and age as the row's left end.** "6 items · 2 days ago" at the left of the actions row, in `label-medium`, is cheap, honest, and it tells a visitor whether the list is alive. Taken into plan 09's collection header, replacing the count in the metadata line.

### Do differently

- **The grid is typed, not masonry.** The reference's masonry suits a wall of photographs. Here a card's height comes from its renderer: a palette is a swatch row, a recipe is a fixed card, a place is a pin on a map that is not a card at all. Grid columns are fixed; a card's height is its renderer's, within a cap; the Map and swatch views are not grids. Plan 05's visual rule 4 already said this; the reference is the counterexample that shows why.
- **The top bar does not leave on collection pages.** Said above; repeated because it is the one place the layout rejects the reference's choice outright. A logged-out visitor gets the reduced bar (mark and Sign in), which is the reference's back-arrow-and-menu bar made useful.
- **No illustration in empty states.** The reference's spot illustrations are a brand voice this product does not have. One icon, one line, one or two actions (plan 09, rule 7, amended above).

### The open item

An item opens as a dialog over its list (`ItemOverlay`), grown from its thumbnail by a view transition; under 600 pixels it fills the screen. The owner asked (2026-11-19) that the page behind it not scroll while it is open, and that on a phone dragging it down dismiss it.

- **The page behind holds still.** While the item, or any dialog (`Dialog`), is open, no wheel, touch, or key scrolls the page: the root's overflow is hidden, which keeps the page where it was, so closing returns to the same scroll position to the pixel. Where scrollbars take room the gutter stays, so the page doesn't widen and shift when the scrollbar goes. iOS scrolls and rubber-bands the page under a moving finger whatever the root says, so a touch that moves is let through only when something inside the dialog can still scroll that way (its body, a strip of pictures, a text box), and frames such as maps keep their own touches. The dialog's body scrolls and stops at its ends instead of handing the scroll to the page (`overscroll-behavior: contain`). One count holds the lock, so a dialog opened over the item (Saved's "Remove from Saved?") keeps the page still until both close. `lib/scrollLock.ts`.
- **Drag down to dismiss, on a phone.** Where the item fills the screen it is a sheet. A drag starts on the header, or anywhere once the body is scrolled to its top; it is taken only when the finger moves down and more down than sideways, past 8 pixels, so sideways swipes (back from the edge, a strip of pictures) and scrolling the body stay what they were, and a touch on a text field, a frame, or a canvas is never taken. The sheet follows the finger with rounded top corners, and the page behind comes forward with it. Let go past a quarter of the screen's height, or flick down faster than half a pixel per millisecond, and it slides off; otherwise it springs back. Dragged away, it closes without the view transition, which would grow back into the thumbnail from below the screen. With reduced motion it follows the finger and closes at once. `lib/sheetDrag.ts`. An item opened by its address now takes focus and the drag once the page has hydrated; before, the first pass rendered no panel and both were skipped.
- **Not in this pass.** The card the item is from 600 pixels up does not drag; the unused `SideSheet` gets neither.

## Structure

What the reference does: an all-items pseudo-collection with a fixed id; collections with a 40-character name and a 280-character description, a per-collection recommendations toggle, and a layout; items that are an image, a title, a source domain, and an optional note; an item menu with Edit, Add to a collection, Move to a collection, Remove, Report; a select mode with Select all, Add, Move, Remove; a reorder mode; an Add page with three sources, the link source fetching every image on a page into a multi-select picker; sharing as Only you or Anyone with link, with a Collaboration toggle that asks once before the link grants editing; a visually-similar grid under every open item.

### Take

- **Saved is a collection.** The all-items collection is the reference's one cross-collection surface and it works because it is a collection: same page, same modes, same sheet. Plan 02 already reserves the `saved` subtype. Saved becomes a real entity row per person, created with the account, owner-only, that every save writes a `member` row into, so `/saved` is `/c/{saved_id}` with chips. Removing from Saved removes from no other list; removing from the last list does not remove from Saved. The chips filter on `media_type`. The API's `/me/saved` becomes a redirect to the collection.
- **Add to a collection is not Move to a collection.** An entity sits in many lists; the item menu offers both, and the API gains `move_items(from, to, ids)` as one operation that writes the new `member` rows and deletes the old in one batch, with one activity row. Select mode's Move uses it.
- **Bulk select with three verbs.** A select mode with Select all, Add to, Move to, and Remove, as a child route. `add_items` already batches; `remove_items` and `move_items` join it. Agents get the same three as tools.
- **Limits on name and description.** The reference caps at 40 and 280 and the pages look the way they do because of it. Here 80 and 280: titles here carry type words ("Tokyo ramen, ranked") that 40 cannot hold. Enforced in the spec, shown as a counter in the dialog.
- **One confirmation when a share widens to editing.** The reference asks once when the link starts granting edit. Plan 09 asks once for Public. Both: a dialog confirms once when a change lets strangers write (link with `contribute` or above) and once when it lets strangers read (Public). Narrowing never asks.
- **A picker when a page yields many things.** The reference's link import fetches every image on a page and lets the person choose. Here `resolve_entity` can return many candidates from one URL: a page listing ten restaurants, a palette site showing six palettes, a Takeout file. When it returns more than one candidate above the confidence floor, the Add flow shows a picker with multi-select and one Save, and each chosen candidate becomes an item. One candidate skips the picker. This is the single largest change to plan 09's Add flow and it is what makes import of a whole page a two-step act.

### Evolve

- **Item menu.** Edit note, Set status, Add to a collection, Move to a collection, Remove, Report (as built 2026-11-15: Report is offered on items someone else added, and reports the item by its id). The reference's "Edit" edits the caption; here the note and the status are the editable parts of an item and the entity itself is not edited from a list.
- **Reorder as a mode, with drag in place as the shortcut.** The reference's reorder is a mode because its grid is a masonry that drag would fight. Here drag reorders in List and Grid directly for `edit` and above, and the mode exists for keyboards, for touch on compact, and for agents through `reorder`. Both write the same fractional position. (Drag in place, between sections, to the rail, and in and out of the browser is planned in [52](52-drag-and-drop.md).)
- **The collection Edit dialog.** Name, description, kind, default view, and visibility as a link to the Share dialog. No recommendations toggle.

### Do differently

- **Nothing suggests anything.** The reference's open item ends with a grid of visually similar images from other sites, and its collections can personalize recommendations. Plan 05 refused this and the refusal stands. The need those features meet, "what else is like this," is met here by "Saved by," the friends who hold the same entity, which is a fact about the viewer's grants and not a model's guess ([03](03-social-fabric.md)).
- **Sharing is grants.** Two presets and a toggle cannot express "my hiking group can add, the link can view, this one person can admin." The four presets and named grants with roles stay ([03](03-social-fabric.md)), with the reference's one good habit, the single confirmation before a widening, taken above.
- **The item is typed.** The reference's item is an image, a caption, a domain. Here it is an entity with a renderer, a note, a status, and provenance. This is the product.
- **Add is one field.** Three source pages collapse into one route that takes anything; the picker appears only when the resolver finds many things. An image from the device is one of the things the field accepts, not a separate source.

## Fetching a URL

What the reference does: the link source fetches a page, lists every image on it, preselects the first, and saves the chosen ones as items titled with the page title and the domain. The page itself is not a thing; its images are.

What the plans already say: a Worker fetches OpenGraph and caches it under `cache/og/`, the client is the fallback for sites that refuse datacenter fetches, any URL stores as a Link entity before a resolver runs, enrichment is a queue consumer, and a product's identity is its canonical URL after redirects and parameter stripping ([02](02-technical.md), [04](04-entity-types.md), [08](08-design-notes-review.md)). What follows fills the gaps between those sentences.

### One fetch, one snapshot, many readers

A URL is fetched once per add and the result is a page snapshot: the final URL after redirects, the `rel=canonical` URL, the title, description, site name, language, favicon, every `og:` and `twitter:` field, every JSON-LD block, any oEmbed endpoint, and an image candidate list. The snapshot is stored under `cache/og/{sha256(url)}` with `fetched_at`, the response status, and the content type, and every resolver reads it rather than fetching again: the recipe resolver takes the JSON-LD `Recipe`, the place resolver the `Place` or `LocalBusiness`, the product resolver the `Product` and the `og:` fields, and the Link fallback the title, description, and first good image. A snapshot is good for 30 days; "Refresh" on an item re-fetches; a snapshot older than 30 days is re-fetched by the queue when its entity is next opened.

### Canonicalization

Before anything is stored or matched: follow at most five redirects; unwrap known redirectors (search-engine result links, social outbound links, URL shorteners) by following them; prefer `rel=canonical` when it is on the same registrable domain, which also turns an AMP page into its origin; strip tracking parameters by a list (`utm_*`, `fbclid`, `gclid`, `mc_*`, `ref`, and the rest of the usual set) and nothing else, since some sites key content on a query; drop fragments; lowercase the scheme and host; drop credentials. The result is the alias the Link entity carries and the identity the product and recipe resolvers hash from. The unstripped URL is kept on the snapshot for the Visit link, so a person lands where they pasted from.

### Images

The snapshot's image candidates are ranked, not scraped wholesale: `og:image` and `twitter:image` first, then JSON-LD `image`, then content images in document order that pass a floor (at least 200 pixels on the short side by declared size or by fetching the header, not a sprite, not a tracking pixel, not inside `nav`, `header`, or `footer`), capped at 24. The first candidate becomes the preview without asking. The others are offered under "Change image" on the item and in the Add picker's detail, which is where the reference's pick-every-image flow survives, as a secondary control rather than the main path. A chosen image is copied into `preview/{entity_id}/{variant}` at a display size (1200 pixels on the long side, EXIF stripped, two variants), never hotlinked: hotlinks rot, leak the viewer's referrer to the source, and break under mixed content. The source URL stays on the snapshot as attribution, and the Visit link is always present. A collection's cover mosaic reads from the same previews. _Reversed by [plan 29](29-image-previews.md) on 2026-10-07 for images that come from elsewhere: those are referenced at their source, sized for a card, with a ThumbHash kept as the placeholder; R2 keeps only drawn covers and uploads._

### Where the fetch runs, and what happens when it cannot

Four sources of a snapshot, tried in this order, and the first that yields a title wins:

1. The Worker, which hides the person's address from the site and caches for everyone. Declared user agent naming the product, a five-second timeout, a two-megabyte cap on HTML, HTML and JSON content types only.
2. The client, for sites that refuse datacenter addresses, when the site's CORS allows it. The plans had this; it is rarer than it sounds and is kept as the second step, not the first.
3. The page itself, when the add started from the bookmarklet, the share target, or an agent. The bookmarklet posts the page's extracted metadata and JSON-LD with the URL; the share target carries title and text; an MCP client that already has the page passes it. `resolve_entity` gains an optional `page` input holding what the caller already knows, and the Worker does not fetch when it is enough.
4. Nothing. The Link entity stores with the domain as its title and the person edits the title. A save never waits on a fetch and never fails for one.

Paywalls, sign-in walls, and empty single-page-app shells land at step 4 with whatever `og:` fields the shell carried, which is often enough.

### Built, 2026-10-06

`worker/src/pages/snapshot.ts` is the snapshot: one guarded fetch per URL (redirects followed by hand through the address guard, five hops, five seconds, two megabytes of HTML), parsed into URLs, title, description, site name, language, favicon, `og:`/`twitter:`/`product:`/`article:` fields, JSON-LD, and ranked image URLs, with no page text kept. It is cached under `cache/og/` for thirty days, or one hour when the page was an error or a bot wall (a robot check, a challenge screen), and a wall lends no title or image. The declared agent is `MenagerieBot/1.0` with `/bot` explaining it. Every resolver reads one snapshot per resolve; products claim only pages that are products (Product JSON-LD, `og:type` product, price or identifier fields, an Amazon item URL); a new resolver takes any JSON-LD type the type catalog knows (plans/18); and the link fallback now titles and images every other URL from the snapshot. Candidates carry the page's canonical and given URLs as aliases and an `image`, which the save copies as the preview. `resolve_entity` takes a `page` from the caller (step 3): the extension, the share sheet, and the web Add flow send what they have, which fills a wall and, when it already has a title and structured data or an image, skips the Worker's fetch; it is never cached for others. Not built: content images below the meta ones, "Change image", oEmbed, and many-things pages.

### Many things on one page

A page that is a list of things yields candidates, not one entity: a JSON-LD `ItemList`, several `Recipe` or `Place` blocks, or a snapshot whose links include many of one resolvable kind (ten map links, six palette links). `resolve_entity` returns each as a candidate with its confidence and the Add flow shows the picker ([Structure](#structure), above). Heuristic extraction from headings and prose is not in v1; JSON-LD and explicit links are.

### Safety

The Worker refuses to fetch loopback, private, link-local, and metadata addresses, resolved after DNS and again after each redirect, so a pasted URL cannot reach inside the deployment. It fetches `http` and `https` only. It sends no cookies and no referrer. It honors `noindex` and `noimageindex` only in the sense that they are recorded on the snapshot; they are not a reason to refuse a person their own bookmark. Deleting an entity deletes its previews and its snapshot, as the deletion vocabulary requires ([02](02-technical.md)).

### Declined from the reference

Scraping every image as the main path, titling an image with its page's title, and a per-image save. Here the page's images serve the typed thing the page is about, and a person who wants the images themselves adds them as image entities through the same picker.

## What changes in the sibling plans today

- [02](02-technical.md): `slug` on collection entities and a `slug_redirect` table; `?key=` exchange for link grants with a host-only cookie; `move_items` and `remove_items` as batched operations; the Saved collection as a row per person with the `saved` subtype; the page snapshot under `cache/og/` as the one artifact every resolver reads, the image candidate list and the preview copy rule, the canonicalization list, the four-step fetch order, and the address guard.
- [03](03-social-fabric.md): the link-grant URL form; the confirmation rule for widening.
- [06](06-agents-and-mcp.md): `move_items` and `remove_items` as tools; `resolve_entity` returning many candidates is already its shape.
- [09](09-interface.md): the shell (one top bar, no drawer or rail, pending the owner), the route table above, the per-collection default view, the Add picker step, select mode, the empty-state rule, the count-and-age row, limits in the Edit dialog.
- The OpenAPI document: `slug` on collection create and update; `GET /@{handle}/{slug}` resolution; `POST /collections/{id}/items/move`; `DELETE /collections/{id}/items` with a list; the `key` query parameter on the collection page route; an optional `page` object on `resolve_entity` for a caller that already holds the page's metadata; `POST /entities/{id}/refresh`; a `candidates` array on the snapshot for Change image.

Applied today: this plan's route table and the Add picker are referenced from plan 09; the schema additions are listed in plan 02's amendment line. Nothing waits on the owner. The `@` form, the slug on every list, the key exchange, and the top bar with the zooming hierarchy were decided 2026-10-03 and are in plan 09.

## Steelman: copy the reference's addressing as is

Opaque ids everywhere, no slugs, no handle paths, the item as a fragment. It is simpler, it never leaks a title into a URL, and it has no redirect table to maintain. It assumes nobody reads or types a URL, which is true inside a search engine's saved-items feature and false for a product whose shared link is its front door. A URL that says whose list it is and what it holds is the cheapest unfurl there is.

## Calibration

Gray: whether the key-exchange cookie confuses people who open a link in two browsers; whether `@` in a path reads well in chat clients that linkify; whether 80 characters is the right title cap; whether three text tabs in the top bar hold up when Following has unread work. Decided 2026-10-03: a person's page reached from inside a collection sits one level under it, so back returns to the collection. Not verified: the reference on a narrow window, so the compact layout here is this plan's own; the picker's behavior on a page with hundreds of candidates; how many sites refuse the Worker's user agent, which decides how often step 2 and step 3 of the fetch order run. Certain: every route above maps to an existing API operation or one of the four additions named, and none changes a table beyond adding a column and a redirect table.

## Reopens when

A collection needs a second owner, which breaks the handle path. Link grants need to work without cookies, for a client that is not a browser. The top bar's three tabs become five. A type arrives whose renderer cannot fit a card of any height, which reopens the grid rule.

Take the skeleton, keep the typed entity, the grant, and the person, and let three additions to the schema give every list an address a person can read.
