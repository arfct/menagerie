# Menagerie: keep things, make lists, share them

_Plan 00 of 06. 2026-09-22. The summary. Plans [01](01-intent-and-strategy.md) through [06](06-agents-and-mcp.md) hold the decisions._

## The idea

People already keep lists of things they like: coffee shops, recipes, the gear on their desk, a color palette, a hiking route. Each list lives inside the app that produced it. Google Maps holds the places, Letterboxd the films, a notes app the recipe links, a screenshot the desk setup. None of them talk to each other, none of them export cleanly, and sharing one with a friend means sending a link into an app they may not use.

Menagerie is one place for all of it. A thing is stored once, with its type. A list is an ordered set of things with a note on each. A person owns their lists and decides who sees them. Anything can be exported, and any list can be sent as a link that opens for someone who has never signed in.

## How it works

Everything is a typed thing. A place, a recipe, a palette, a product, a person, and a list itself are all entities with a media type. The type picks a renderer from a registry, so a recipe shows as a recipe and a palette as swatches, and adding a new type means adding a renderer, not a schema.

Identity is solved once. The same coffee shop saved by two friends is one row, matched on its Google Place ID. The same recipe pasted from two sites is one row, matched on its ingredients. Where a public identifier exists it is used; where it does not, the content itself is the identity.

Lists are relationships. Membership in a list, position on a canvas, a pairwise "this beats that" ranking, a note on an item: each is a relation between two entities with attributes, authored by one person. A new kind of container is a new set of attributes on the same table.

Sharing is a grant. Private, link, friends, or public, plus named people and groups with view, comment, edit, or admin. One function answers every access question, for a person or for an agent acting as one.

Ranking is comparison. Adding a place to a ranked list asks "better or worse than this one?" three to six times. The order falls out. Nobody assigns a score.

## Agents are users

Every action in the interface is one API call and one MCP tool. An assistant connected with a person's permission can save the ramen spot from the group chat, import a Google Takeout file, merge two lists and remove duplicates, or run the ranking conversation. It sees exactly what the person sees and every write is labeled with its name.

## What ships first

Places (maps, restaurants, trails), recipes, colors, and setups: how someone has arranged their desk, home, or network, as a list of products, apps, and configs with the reasoning attached. Renderers for recipes and colors already exist.

## What it is not

Not a social network. There is a friends graph because sharing needs one, and no feed algorithm, no discovery page, no ads, no growth loops. Not a walled garden. Export is a first-class tool, every public list carries machine-readable markup, and a list can leave as a self-contained link that needs no server.

## Who and where

A project of Artifact (the full legal name, Artifact Creative Foundation, appears only on the legal pages, by the owner's decision of 2026-10-04), open source, non-commercial, on Cloudflare so it costs little and needs no upkeep. The name is Menagerie, at `menagerie.fyi` (renamed 2026-10-03 from Collections).

## The plans

1. [Intent and strategy](01-intent-and-strategy.md): what is being built and why.
2. [Technical decisions](02-technical.md): schema, storage, renderers, hosting, prices.
3. [Social fabric](03-social-fabric.md): identity, graph, access control, phone-auth cost.
4. [Entity types](04-entity-types.md): the inventory, the rubric, the build order.
5. [Brand and positioning](05-brand-and-positioning.md): name, domain, promises, refusals.
6. [Agents and MCP](06-agents-and-mcp.md): what a person authorizes and what an agent can do.
7. [Implementation plan](07-implementation.md): the order of the work, exit tests, and the decisions that gate each step.
8. [Design notes review](08-design-notes-review.md): the owner's September design notes read against plans 00 to 07; what to keep, add, and reconsider, and the order of the second wave.
9. [Interface](09-interface.md): the shell, the pages, light and dark from one Material 3 token system, and the build order for the web UI.
10. [URLs, layout, and structure](10-urls-layout-structure.md): what the signed-in look at the reference changes in addressing, layout, and structure; readable collection URLs, modes as routes, Saved as a collection, the Add picker, bulk select.
11. [Brand and shell](11-brand-and-shell.md): the herbarium set in type, three typefaces, collection instead of list, a 240-pixel column under an 80-pixel band, the Gallery as the landing page, agents as curators, and the "collect anything" homepage.
12. [Marbles](12-marbles.md)
13. [Renderers for every type, in four modes](13-editors-and-renderers.md)
14. [Apps and extensions: the share sheet, the browser, and the agent hosts](14-apps-and-extensions.md)
15. [Typed collections: what a collection holds, said once](15-typed-collections.md)
16. [The share sheet is a web page: one Add flow, hosted by whatever shares](16-web-share-sheet.md)
17. [Fast by default: fewer trips, fewer calls, and a client that remembers](17-fast-by-default.md)
18. [The type catalog: lightweight types, inherited, with their identifiers](18-type-catalog.md)
19. [Proposal: move Menagerie's web app to TanStack Start and TanStack Query](19-tanstack-proposal.md)
20. [Tags, type subtitles, and type display](20-tags-and-type-display.md)
21. [Marbles as gifts and karma](21-marbles-as-currency.md)
22. [Comments: marginalia on items, replies, and likes](22-comments.md)
23. [Moving the web app to TanStack Start](23-tanstack-implementation.md)
24. [Pages and people](24-pages-and-people.md)
25. [Marks](25-marks.md): want, done, own, and love as typed edges from a person to a thing in the graph, with fixed kinds, per-type words, row-level visibility, and the heart as like; replaces the one-of-four status.
26. [Friends and notifications](26-friends-and-notifications.md): friends only for people (follow removed), a friend link that becomes a request the opener accepts, and the two places where requests wait, with one count.
27. [Recipes](27-recipes.md): the itty-bitty recipe renderer as a page-trusted module with preview and many modes, replacing the vendored frame script that never rendered; one module runs in the page or the frame, and the frame runs classic itty-bitty scripts.
28. [The renderer harness](28-renderer-harness.md): `defineRenderer` owns mode dispatch, cleanup, `rendered`, `resize`, and the readonly port; the page grows a renderer's box to its drawing; the marble's code moves into the renderer package so renderers depend on nothing in the product.
29. [Image previews](29-image-previews.md): fetched images are referenced at their source, not copied; each preview keeps a ThumbHash, its size, and its source URL, and the 1,446 fetched copies in R2 are hashed, then deleted.
30. [Sections](30-sections.md): every collection is an ordered list of sections, each with a markdown header, its own view and type, and its own ordered things; one section is today's collection and the description is its header; a `stack` view draws things inline for trip plans and setups.
31. [Menus, popovers, and dialogs on Base UI](31-base-ui-surfaces.md): the four hand-rolled overlay surfaces become one set on `@base-ui/react`, styled as the app's own after iPadOS: an icon column, submenus and radio groups in menus, and a dialog over a dialog stepping the one beneath back in a stack.
32. [Same-name places](32-same-name-places.md): a name that matches several branches of one place is never stored from the name alone; the candidates carry `same_name` and sit under the auto-add line, and a street address (`hint.address`), a neighborhood, or a point clearly nearer one branch settles it.
33. [Place photos](33-place-photos.md): a place candidate carries its website's `og:image` as `entity_input.image`, read through the shared page snapshot under one budget per resolve, so `add_items` with `resolve` stores the preview in the same call; Google's place photos are designed with their cost and attribution and left for a measurement.
34. [The map on a phone](34-map-on-mobile.md): the audit of the map at a phone's size with touch, and what it settled: one finger scrolls the page and two move the map, a pin is a finger wide, north stays up, the pane is half the screen with a Bigger map button, controls keep to their own corners, and the no-basemap note asks for itself.
35. [Single-type lists](35-single-type-lists.md): when every thing in a list shares a type, the rows leave the type out and the list says it once in its header; a mixed list names it on every row, and the answer follows the list as things are added.
36. [Map pins with icons](36-map-pin-icons.md): each pin on the map carries a glyph for what the place is (restaurant, cafe, park, shop, hotel, …), colored by family, read from the place's own schema.org type and Google primary type, with the catalog's icon for anything else and the location pin when nothing says.
37. [Item attribution](37-item-attribution.md): an item says who added it (`added_by`), the agent they used (`agent`: a personal token's or an outside client's name, never the product's own apps), and where the thing came from (`source`: a name, an http or https link, a Menagerie person, or any together), stored in the item's attrs; set on `add_items`, `update_item`, and `update_items`, filled in from `from_item_id` when a thing is saved from someone else's item (naming their collection only when it is public), shown on the item detail and on rows and cards, carried by moves and exports.
38. [Canonical pages](38-canonical-pages.md): a shared thing's link preview comes from its canonical page, for a Google place its Maps page; Google short links of every form expand from their redirects alone, and the page's preview (photo, rating, count), which Google refuses the Worker, is read on the phone and checked (Google's own photo, the place's name and id) before it is remembered; pictures rank by origin so the page's replaces a client's, items can carry their own picture, and places show "4.8★ (4,981) · maps.google.com".
39. [The page fetcher](39-page-fetcher.md): a generic fetcher on Netlify (`fetcher/`) sends Apple's link-preview request, header for header, for the pages the Worker can't fetch itself: Google's Maps pages, which Google refuses Cloudflare, and walled pages. The phone stays the first source; places with no phone read get their Maps preview through it, asked for with a share's `g_st` and `lucs` so the rating comes too.
40. [The share sheet saves to Saved, then moves](40-share-sheet-saved.md): a share lands in Saved at once and the sheet's collection picker moves it, the way a browser bookmark works, with a note and tags that travel with it; what the share added moves, what was already there stays; the shared link shows as an iOS-style link preview of what the phone passed in.
41. [One save surface](41-unified-save.md): the share sheet is a content card above and an options card below (collection, note, a chips row of tags and marks that add rows), with the buttons held at the bottom; on iOS the content card opens the page inside the sheet, and the browser extension's popup frames the same sheet. The Add popover is proposed as the same two-card stack, saving on resolve and sharing one `SaveOptions` component.
42. [Every type in the Gallery](42-every-type-in-the-gallery.md): the sixteen dimmed types land the way marbles and recipes did, one catalog entry, one registry line, one module, a resolver where the thing lives outside its bytes; pages first, as `WebPage` things drawn from their OpenGraph metadata with the live page in a frame where the site allows it, then books, films, music, and apps from one free lookup, markdown for notes and prompts, palettes that can be made, routes on the map, sites that can be written, contacts, fonts, configs, and the small file formats; a mixed collection stays a grid of each type's preview, sections give it typed views, and wine waits for a source.
43. [One vocabulary](43-vocabulary.md): Menagerie's own types become JSON-LD, with the terms schema.org lacks (Palette, Marble, Prompt, Typeface, Contact, Route, Wine) defined in one overlay, `spec/vocab/types.jsonld`, in schema.org's own structure and served on a neutral home, `types.artifact.com`, shared with itty-bitty; each class names the media types it is stored as, so a type is found by class or media type, and our own media types move to `vnd.artifact.*`; fonts and routes become links to the pages that keep them, file types leave the Add flow, and agents get `get_type_schema` (class chain, properties, JSON Schema, example), with writes that miss the schema reported as `problems`, not refused.
44. [Emailed invites](44-email-invites.md): each emailed invite, to a collection or to be friends, carries its own link, `/i/<token>`, hashed, single-use, and good for 14 days; opening it changes nothing and never names the address, and accepting with any account grants the collection or makes friends and adds the invited address to that account; an address already on an account becomes a grant or a friend request at once; addresses are shown only to whoever typed them, and a person removes added ones in Settings.
45. [Welcome](45-welcome.md): a new account's first sign-in (except mid-flow) and an accepted invite land on `/welcome` before where they were headed: "welcome" in the band, the handle to change on the spot, who invited you (read from the invites, never the link) with a checked box that sends them a friend request from you, and the addresses on the account with Remove; a collection invite never makes a friendship by itself, and a friend invite already has.
46. [Color as place](46-object-color.md): adopted 2026-10-18; the Gallery's accents take their seat's hue in a wheel around the mark (accent, wheel, two axes). Tony Cragg's floor spectra as a model for the Gallery's objects: an object's accent (or its whole body) takes its hue from its seat in the field, recolored at render time from the baked textures, first by hue key and then by a baked mask; color means place on the signed-out tour and type in the signed-in Gallery; decided from a lab experiment.
47. [Easy friends](47-easy-friends.md): superseded by 48; its reasoning, and the pieces 48 keeps (QR and share sheet, one email, the default-visibility setting, people you already share with).
48. [Friends as a group](48-friends-as-a-group.md): built. Everyone has a Friends group; adding someone is your own act and shares at once, they're told in the app with Add back (never by email; an address not yet on Menagerie waits until it joins), and both having added is friends. Your feed is the people you added; being added puts nothing in it. Removing is quiet. No new tables: the friend edge already reads one-way. Following is deferred until public profiles; more groups are #130.
49. [The bell](49-the-bell.md): built. A bell above the account holds only what asks for attention: a collection shared with you, and requests for yours, answered in the Share dialog. A dot, not a count; opening it marks read. Comments, likes, friend adds, and friends' activity stay out. Reverses 26's "no bell" for this narrow list.
50. [Anchors](50-anchors.md): built. A thing is anchored to one or more links that define it and supply its data (a Google Knowledge Graph page, Google Maps, Yelp, Wikipedia, IMDb, Open Library, its own page), each shown on its page as an iOS link preview, so the picture and words read as the source's. Links only: a Knowledge Graph id is kept inside its URL, never as an identifier. A Knowledge Graph link becomes a thing of the type its collection expects. Someone who holds a thing can add a link from a known source and take off what they added. Source notes in docs/sources.
51. [The cover item](51-cover-item.md): API built, UI next. An admin picks one item as the collection's cover (`update_item` with `cover: true`); it then stands alone in place of the mosaic everywhere the collection is drawn and is its share image, using the item's own picture when it has one. Only a thing in the collection can be the cover, and it lapses when its item leaves.
52. [Drag and drop, and the clipboard](52-drag-and-drop.md): built (steps 1 to 5), Pragmatic drag and drop. Drag in place in List and Grid and between sections, onto collections in the rail (spring-loaded), and in and out of the browser; one drop model with defaults (move within a collection and out of Saved, copy between collections, a copy carrying note and tags) and the platform's modifiers (⌥ copy, ⌘ move); ⌘C, ⌘X, and ⌘V write and read the same representations (uri-list, plain text, an HTML card, Menagerie's own JSON); Undo on every drop; phones keep the modes. Starts by measuring what each browser delivers.
53. [The shell at every width, and the map above the list](53-responsive-shell.md): built. The 280-pixel column collapses to 80 pixels of icons, by choice at any width (kept per browser) and by default from 640 to 1023, so a folding phone opened sideways (iPhone Duo, 890 × 626) gets the page; short windows get the phone's band and a column that scrolls; safe-area insets on both sides. A collection's map can stand above the list on a wide screen too (`display.pane`: `side` or `top`).
54. [Rank as a sort, ranked by several people](54-ranking-as-a-sort.md): built (phases 1 to 3). Rank becomes a sort on any one-type collection, with each person's placement in their own rows so hand order is kept; Beli's tier question (skipped where the collection implies one), too close, and undo; the search runs on the device so taps are instant; everyone with the comment role can rank, and the page sorts by mine, the owner's, or everyone's (a shrunk mean of scores).
58. [Public people, credits, and types made from things](58-public-people-and-credits.md): built (decision 7's read-time resolution not yet). A Person is a public figure (one shared record per Wikidata or IMDb id; users stay profiles, people you know stay contacts); `wikidata:` is an identity for any type; one `credits` read for any work from Wikidata and Wikipedia, no key; a type can declare it is made from another class, and its renderer's `edit` mode gets the source and its credits. A type built on these needs no Worker or app code.
59. [Dream Cast](59-dreamcast.md): built. A person's recasting of a film, built only on plan 58: a personal type whose body names the work and the people by id with the names kept, a catalog entry whose `from` puts "New Dream Cast" on films and series, and one renderer: original portraits, character names and replacement portraits in three rows.
