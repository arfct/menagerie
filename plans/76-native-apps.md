# Native apps: iOS and Android built together, as one later release

_Plan 76. 2026-12-25. Proposed. Written from the owner's reply of 2026-12-25 to decision 3 of [75](75-agentic-collection-ui.md). Read against the code at 6cb8ad0 and the pages linked below. Amends [14](14-apps-and-extensions.md) (the iOS app as "a host, not a product", the Android app as "a share target, not a product") and replaces the Native apps section of [75](75-agentic-collection-ui.md). Siblings: [13](13-editors-and-renderers.md) and [28](28-renderer-harness.md) (the renderer system), [16](16-web-share-sheet.md) and [41](41-unified-save.md) (the web share sheet), [62](62-review-and-next-steps.md) (the roadmap and the test with five people), [63](63-types-declare-their-mechanisms.md) (types declared in the catalog), [69](69-things-on-their-own.md), [72](72-item-metadata.md), [73](73-whole-small-collections.md), [74](74-detail-views.md) (what an item and a collection show today)._

_Amended 2026-12-25 with the owner's second replies of that day: decision 1 is taken (native screens, with a type's own content on the web when it needs it), decision 4 is taken (the groundwork starts now, #286 and #287), and the list of native views is settled from production counts as four, where it had been five._

## Summary

The owner's words: "yes lets plan for proper native apps, but implementing all at once, later."

This plan read "proper native apps" as: the main screens are native on both phones, written in SwiftUI on iOS and Jetpack Compose on Android. On 2026-12-25 the owner confirmed that reading and settled the part that was uncertain, how far native drawing goes for each type of thing: "keep things web based when they need it, like recipes".

The recommendation:

1. **Screens are native.** Collections, a collection, an item, search, comments, the bell, sharing, settings and agent runs are native on both platforms. Add stays the web sheet that both apps already host.
2. **Types are drawn three ways, chosen by a rule.** Every type gets a native tile and a native item screen from data the server already sends. Four of the 19 renderer scripts get a native equivalent (card, place map, link, plain text). Every other type is drawn by its existing web renderer in a web view. The list was five; production counts read on 2026-12-25 moved Markdown to the web. A new type then reaches both apps with no app release.
3. **Two codebases, one contract.** SwiftUI and Compose, sharing the OpenAPI spec, the type catalog, the renderer registry and test fixtures. No shared code framework.
4. **One release.** Both apps are built in eight workstreams and released together. No workstream ships to people alone.
5. **A trigger for "later".** Work starts when plan 75's phases 1 and 2 and plan 63 pass their exit tests, and the test with five people has a written record. The fourth condition, decision 1 below, was met on 2026-12-25. Plan 75's phases 1 and 2 are planned, in [77](77-agent-runs.md) and [78](78-pointing-and-limits.md), and not scheduled, so the trigger cannot be met until the owner asks for both to be built.

Five decisions were put to the owner. Two are taken (1 and 4) and three are open (2, 3 and 5). They are listed under "Decisions for the owner".

Loop steps (plan 62: "Every new plan names the loop step it moves"): the apps move all five. The table under "What the apps are for" says how.

## The received view, and the thesis

The received view is plan 14: "Four front doors to one Add flow, each a few hundred lines, and the website stays the product". Its steelman declined "lists shown natively, offline, with a Swift renderer per type" because it "would also be a second product with a second renderer system, the exact duplication plan 13 removed from the web". Plan 75 proposed a middle position: native system features (intents, search, widgets, notifications) around a web view of every collection.

The owner chose further than that. The thesis of this plan: **the apps can have native screens without a second renderer system, because the item screen and the collection screen are already separate from the renderers on the web.** `EntityDetail.tsx` draws what surrounds a thing for every type (plan 74 lists it: the title, the picture, tags, metadata, the page line, the links) and mounts a `Renderer` only for the type's own content (`EntityDetail.tsx:182`). The apps copy that split. Plan 14's objection holds for the renderers and is answered by keeping most of them on the web.

This plan is not about the web product, new types, or what the apps cost in time. It does not change plan 75's phases 0 to 5.

## What exists today

Counted from the code at 6cb8ad0.

- **iOS.** `apple/Menagerie/Sources` is 1,554 lines of SwiftUI in seven files: a home screen whose main button opens Safari, guides (`Guide.swift`, 677 lines), and an item view with Details and Links tabs. `apple/MenagerieKit/Sources` is 1,321 lines in twelve files: the API client with eight calls, OAuth with PKCE, the Keychain token store, the App Group inbox, a page reader, and the gathered view of a thing's links. The share extension and the Safari extension host are separate targets. The project is generated by XcodeGen, built on Xcode Cloud, and uploaded by `Menagerie/scripts/testflight.sh`.
- **Android.** `android/app` is 1,343 lines of Kotlin in seventeen files, with Compose screens for home, an item and its Links tab, and `ShareActivity`. `android/core` is 570 lines in six files: a plain Kotlin module with the API client (nine calls), OAuth, models and the same links view, tested on the JVM. `minSdk` is 31 and `targetSdk` is 37. `fastlane/` has `check`, `preview` and `publish` lanes.
- **Both** sign in with the scope `read write:collections` (`worker/src/oauth/firstparty.ts:61`), host the web share sheet (`/share`, plan 16), and hold no cache of collections.
- **The API** has 143 operations in `spec/generated/operations.json`. The spec is OpenAPI 3.1.0 (`spec/openapi.yaml`, 3,946 lines).

## What the apps are for

Each loop step, what a phone app adds to it, and what it needs.

| Loop step | What the app adds | Needs |
|---|---|---|
| Save | Saving from any app with no connection; saving by voice or from a shortcut | The share sheet (built), a save queue, App Intents and AppFunctions |
| Shape | Reordering, noting, tagging and moving with native lists and gestures; reading an agent's run and undoing it | Native collection and item screens; plan 75's phase 1 |
| Share | The system share sheet for a collection's link; a notification when someone shares with the person | Native sharing screen; push |
| Keep | Collections readable with no connection; a thing found from system search; a collection on the Home Screen | A local cache, the search index, widgets |
| Leave | An export handed to the system share sheet or the Files app | `GET /collections/{id}/export` (built) |

## Screens

Native means SwiftUI on iOS and Compose on Android, reading from the local cache. Web means the web product's page in a web view inside the app. The same choice is made on both platforms for every row.

| Screen | Native or web | Why | API it reads (built unless marked) |
|---|---|---|---|
| Sign in | System browser sheet | Built: `ASWebAuthenticationSession` on iOS, a Custom Tab on Android. Google, Apple and email sign-in stay the website's | `/oauth/authorize`, `/oauth/token` |
| Collections (the first screen) | Native | It is the first screen, and it must draw from the cache with no connection | `listCollections`, `getNav`, `getSaved` |
| Gallery | The field is a web view on the render origin's `/gallery`; the cards, the lists and the navigation are native. Built on iOS; see "The Gallery" | The field is one three.js scene shared with the website. A second one in each app would have to be kept the same | None: counts and things come from the local library |
| A collection | Native list and grid; the type's own view by the rendering rule | Rows and tiles need only title, type and picture, which each item already carries (`image`, `image_hash`, the entity's preview) | `getCollection`, `getCollectionBySlug` |
| An item | Native: picture, title, note, tags, metadata (plan 72), facts, Links tab (built on iOS and Android). The type's own content by the rendering rule | This is the split `EntityDetail.tsx` makes on the web | `getEntity`, `listAnchors`, `getEntityBytes` |
| Add | Web: the sheet at `/share` | Plan 16's thesis is one Add flow hosted by every client, and seven registry entries make their type in the renderer's `edit` mode. Both apps already host it. Decision 5 | The bridge of plan 16 |
| Search | Native | A text field and a result list; results open native screens. Works over the cache with no connection | `search` |
| Sharing a collection | Native: people and their roles, the link, the system share sheet | Share is a loop step, and the system sheet is the reason to be an app | `getAcl`, `grant`, `revoke`, `createLink`, `invite`, `listFriends` |
| Comments and hearts | Native | Short text, a list, one button | `listComments`, `comment`, `heart`, `unheart` |
| The bell | Native, with push | A notification must open the native screen it is about | `notifications`, `markNotificationsRead`; device tokens are new |
| Agent runs | Native: a run as one entry in a collection's activity, with Undo; "Ask an agent" hands its text to the system share sheet | Plan 75's phases 1 and 2. A run is the unit this product adds, so it is shown on the phone too | `collectionActivity` grouped by run and `restore` with a run (both new in plan 75) |
| Settings | Native: account, sign out, notifications, the guides, connected agents and their limits (plan 75, 2.3) | Short lists. The guides exist (`Guide.swift`) | `getMe`, `updateProfile` |
| Rarely used settings | Web: tokens, webhooks, email addresses, import, deleting the account | Each is a form the web already has. Tokens, webhooks and email addresses declare no scope in the spec, so whether a bearer token reaches them is not checked. See "What the Worker must provide" for account deletion | The web pages |
| Ranking | Web | The compare flow is one screen of the web product with its own state; nothing about a phone changes it | The web page |
| Recently deleted | Native list with Restore; emptying it stays on the web | Plan 62's decision 4 keeps permanent operations in the web app | `listDeleted`, `restoreDeleted` |

The iPhone app also runs on iPad (`apple/README.md`). The same screens are laid out in two columns there. No iPad-only screen is planned.

### The Gallery

Built on iOS, 2026-12-25. The app hands the page the counts, the words, the theme and the color tokens, and hears which type was tapped ([renderers/src/README.md](../renderers/src/README.md), "The gallery page"). A tap opens a native card with the type's description and the person's things of it, each opening the native item screen. There is no endpoint for "my things of a type", so the app derives the list from its library: each thing once, from the collections the person owns, which is how `GET /me/types` counts.

- **Where it sits.** The first row of the collections list on iPhone; what the second column shows until a collection is picked on iPad. Collections stay the first screen. The website lands on the Gallery instead; doing that on iPhone is a change to the value `openCollection` starts with.
- **Without the page.** The same types as a native list, with the same cards. The page is kept in a store of its own after the first load, so the field draws with no connection from then on. VoiceOver and Switch Control always get the list, and a button in the bar shows it to anyone.
- **Order of release.** The render Worker deploys before the app. Until then the page answers 404 and the app shows the list.

## Rendering

### What the renderer system is

Plan 13 gives every type one renderer: a JavaScript module that draws a thing in four modes (`one`, `many`, `preview`, `edit`). Plan 28 put the shared part in `renderers/src/harness.js`. A module runs in the product's page when its registry entry has `trust: "page"`, or in a sandboxed frame on a separate render origin when it has `trust: "frame"`. `renderers/build.mjs` bundles every module to `/r/<name>.js` on the render origin, with a frame page (`renderers/scripts/render.js`) whose header comment says: "Nothing here talks to the API: bytes arrive by postMessage or in the fragment."

Counts, from the files:

- `renderers/renderers.json` has 40 entries, keyed by media type or by media type and schema.org class. They name 19 distinct renderer scripts, and a twentieth (`site.js`) is named for two modes of `text/html`.
- 7 entries have an `edit` mode, 8 have a `many` mode, and 2 are frame-trusted (`text/html` and `application/vnd.menagerie+json`).
- `spec/catalog/types.json` has 52 entries (28 keyed by class, 24 by media type) and a `parents` table of 96 schema.org types that inherit from them. 18 entries name `card` fields, the facts shown for the type.
- `spec/vocab/types.json` defines 13 classes of Menagerie's own.

The API serves both tables: `GET /types` and `GET /types/{type}` for the catalog, `GET /renderers` for the registry with each script's address on the render origin (`worker/src/renderers.ts`).

### The rule this plan proposes

For a thing of any type, each app draws in this order:

1. **The tile and the row**, natively, for every type: the item's picture (`image` with its ThumbHash, else the entity's preview), the title, and the type's icon from the catalog. No code per type.
2. **The item screen**, natively, for every type: picture, title, the catalog's `card` fields read from the thing's JSON-LD, note, tags, metadata, links. No code per type.
3. **The type's own content**:
   - a native view, when the app has one for the type;
   - otherwise the registry's renderer, in a web view that loads the render origin's frame page and is handed the bytes;
   - otherwise nothing more than step 2, with "Open on the web".

Step 3's web view is the frame the web product already uses for frame-trusted types, with the app in the place of the parent page. It has no session cookie and no token.

### Drawn pictures

Many things have no stored preview: palettes, marbles, notes. The iOS app draws those itself, so rows, tiles, search results and collection covers show the thing and not only its type's icon. A stored `preview_url` always wins.

- One hidden web view loads the render page once and draws a queue in its batch mode (`renderers/src/README.md`, "Many previews from one page"). Marbles come back as PNG; the rest are snapshots of the page.
- What is on screen is drawn first, then up to 60 of the open collection's things. A tile that scrolls away gives up its place.
- Pictures are files in Caches, named by a hash of the content hash, type, script, script version, pixel size and theme. They show with no connection, stay under 64 MB with the least recently shown dropped first, and are deleted on sign-out.
- A thing whose type runs its own code (`trust: "frame"`, saved sites) never enters the shared page and keeps its icon. The app and the page each check.
- A drawing has 10 seconds. After that the app loads a new page and moves on, and doesn't try that thing again until the next launch. Three lost pages in a row stop the drawing until the next sync.
- A render origin with no `versions` in its `renderers.json`, or no answer, leaves the icons.

The render origin must deploy before the app can draw.

### How a new type reaches the apps without a release

A type built under plan 63 lands as a catalog entry, vocabulary terms and a renderer module. When the Worker and the render origin deploy, `GET /types` and `GET /renderers` carry it. Each app refetches both on launch and keeps the last copy. The new type then has a tile and an item screen (steps 1 and 2) from the catalog entry, and its own content (step 3) from the registry's script in the web view. An app release is needed only to give the type a native view, which is optional.

One limit: a catalog entry names its icon from the product's icon set. An app carries a copy of that set, so an icon added after the app was built shows as the generic `tag` icon until the next release.

### Which types get a native view

Four native views, settled from production counts on 2026-12-25. Each stands in for one renderer script. The proposal had been five.

| Native view | Replaces | Registry entries it covers | Rows in production |
|---|---|---|---|
| Card | `card.js` | `Product`, `SoftwareApplication`, and plain `application/ld+json`, which is every class with no entry of its own (a person, a film, a book, a restaurant) | 3,455 |
| Place map, for one place and for a collection of places | `map.js`, for `Place` only | `Place`, 1 of the 4 entries that name `map.js` | 622 |
| Link | `page.js` | `WebPage`, `text/uri-list` | 12 |
| Plain text | `text.js` | `text/plain`, `*/*` | 1 |

Images need no renderer: the catalog has an `image/*` entry and no registry entry names one, so the item screen's picture is the content. Production has 4.

The other 15 scripts stay web: colors, recipe, dream-cast, marble, markdown, contact, html, font, code, keyboard, filters, search, json, list, typeface, and the map for GeoJSON, GPX and routes. Every `edit` mode stays web, which is one reason Add stays web.

The rule: a type earns a native view when it is in the first rows of the count below and its content is data the app can lay out without running the type's code.

#### The counts

The rule's query, run against production on 2026-12-25 (the table and columns are in `worker/migrations/0001_init.sql`):

```
npx wrangler d1 execute collections --remote --command "select media_type, subtype, count(*) from entity group by 1, 2 order by 3 desc limit 20"
```

The result given to this plan has 25 rows and 5,521 things, so it was run with a higher limit or none. Whether 25 rows is the whole table is not known to this plan; a type that is missing has no rows or was cut off. Grouped by the script that draws each row:

| Script | Types and their rows | Rows |
|---|---|---|
| `card.js` | Person 2,475; Product 467; Book 294; Movie 154; VideoGame 31; Organization 19; SoftwareApplication 8; Thing 4; CreativeWork 1; Game 1; Restaurant 1 | 3,455 |
| `colors.js` | Palette 1,278 | 1,278 |
| `map.js` | Place 622 | 622 |
| `list.js` | `application/vnd.menagerie+json`: list 39, saved 24. These are collections, which have a native screen | 63 |
| `recipe.js` | Recipe 26 | 26 |
| `dream-cast.js` | DreamCast 25 | 25 |
| `marble.js` | `application/vnd.menagerie.marble+json` 13; Marble 6 | 19 |
| `markdown.js` | `text/markdown` 16 | 16 |
| `page.js` | WebPage 7; `text/uri-list` 5 | 12 |
| none | `image/png` 3; `image/jpeg` 1 | 4 |
| `text.js` | `text/plain` 1 | 1 |

Which script draws a row is the registry's lookup (`renderers/src/registry.js`): the exact media type and class, then the media type. Person, Book, Movie, VideoGame, Organization, Thing, CreativeWork, Game and Restaurant have no entry of their own, so they fall to `application/ld+json`, which names `card.js`.

#### What the counts show, and what they do not

They count rows of things. They do not count what people saved or opened.

- **A shared record is one row however many people hold it,** and a row may be in no collection at all.
- **Person rows are made without anyone saving a person.** A `credits` read makes a shared Person for each cast or crew member it finds, up to 30 a read (`CREDIT_PEOPLE_BUDGET`, `worker/src/credits/credits.ts:42`), owned by the system. Saving a Recast makes one for each person it names, up to 80 a save (`MAX_PEOPLE`, `worker/src/entities/recast-people.ts:20`). Production has 25 Recasts. A person can also save a Person. The 2,475 cannot be split between these from the count.
- **No code in the repo makes a Palette on its own.** A Palette arrives through a save: `create_entity`, `add_items` with an `entity`, or the paste resolver (`worker/src/resolvers/colors.ts`). It is stored once per distinct body. So 1,278 different palettes were written by some client. Whether that was many people or one import through an agent or a script, the count does not show. `worker/scripts/menagerie-collections.json`, the seed for `@menagerie`, names Palette once.
- **Production today is the project's own use.** The test with five people has not happened.

The query that would show what is kept, in how many collections and by how many people, was not run:

```
npx wrangler d1 execute collections --remote --command "select e.media_type, e.subtype, count(distinct e.id) as things, count(distinct r.from_id) as collections, count(distinct r.author_id) as people from entity e join relation r on r.to_id = e.id and r.kind = 'member' group by 1, 2 order by 3 desc"
```

#### The rule, applied

A native view replaces a script, so the rule is applied to each script.

- **Card: earned.** First by rows, and its content is the catalog's `card` fields. With every Person row set aside it still has 980.
- **Place map: earned.** Third by rows, and its content is coordinates.
- **Palette: second by rows, and it fails the second test.** `colors.js` says: "The browser parses the color, so oklch(), color(display-p3 ...), and lab() render where the display supports them." A native swatch needs a parser and a conversion for every CSS Color 4 form, which is the type's code written twice more. It stays web. It is the first candidate if the second query shows palettes kept by more than one person.
- **Markdown: not earned, and it leaves the list.** 16 rows, fewer than the 26 recipes, and recipes are the owner's own example of what stays on the web. `markdown.js` is its own parser (headings, lists, quotes, code, tables, images), 274 lines by `wc -l`, and a native view is that parser twice more. The cost: a person's notes are read offline only if a web-view renderer draws from its cache, which is untested (see "Data").
- **Link and Plain text: kept, and the rule does not earn them.** 12 rows and 1. They are kept for a reason outside the rule: neither needs a view beyond the item screen. A link's picture, site, title and description are fields the item screen draws for every type, and a plain text body is one text view. They are native the way images are.
- **Recipe, Recast, Marble: web.** 26, 25 and 19 rows.

So the rule earns two views, two more are kept because the item screen already draws them, one leaves, and one was weighed and left on the web.

#### The registry and catalog counts, rechecked

At 4edd275 on 2026-12-25:

```
jq -c '.renderers | [length, ([.[].script] | unique | length), ([.[] | select((.modes // []) | index("edit"))] | length), ([.[] | select((.modes // []) | index("many"))] | length), ([.[] | select(.trust == "frame")] | length)]' renderers/renderers.json
```

prints `[40,19,7,8,2]`: 40 entries, 19 distinct `script` values, 7 with an `edit` mode, 8 with a `many` mode, 2 frame-trusted. `site.js` is the twentieth name, under `scripts` for two modes of `text/html`.

```
jq -c '[(.entries | length), ([.entries | keys[] | select(contains("/"))] | length), (.parents | length), ([.entries[] | select((.card // []) | length > 0)] | length)]' spec/catalog/types.json
```

prints `[52,24,96,18]`: 52 entries, 24 keyed by media type and so 28 by class, 96 parents, 18 that name `card` fields. 22 entries have a `card` key, and 4 of those are empty.

```
jq -c '[.["@graph"][] | select(.["@type"] == "rdfs:Class")] | length' spec/vocab/types.json
```

prints `13`. Every count under "What the renderer system is" holds.

### The three options, argued

**Native for every type.** Every item draws without a web view, scrolls as one native surface, and works offline with no cached scripts. Against it: 19 scripts on two platforms is 38 native renderers to write and keep equal to the web's. Two types cannot be done at all, because `text/html` and `application/vnd.menagerie+json` run content and need a sandboxed web view by plan 13's trust rule. A new type would be missing from the apps until a release, which contradicts the rule plan 63 exists to make true: a type lands in `spec/` and `renderers/` alone.

**Web for every type's content.** The apps carry no renderer at all, and the web and the apps can never draw a type differently. Against it: the most common things (a place, a link, a note) would each start a web view to show content the app could lay out from JSON it already holds. A collection of places would have a web map inside a native list. Offline reading would depend on cached scripts for every item.

**Native for common types, web for the rest (recommended).** The common things draw natively and offline. Everything else draws exactly as on the web, and new types arrive without a release. Against it: four renderers exist twice more, and can drift from the web's. The size of that cost is set by the list, which is why the list is short and chosen by count.

## System surfaces

What the operating systems offer an app, and what each app does with it. The pages are the ones plan 75 read on 2026-12-25; its quotations are not repeated here.

- **App Intents and Siri (iOS).** Four intents: Save to Menagerie (a URL or text, an optional collection), Find in Menagerie, Open Collection, Add to Collection. Two entities, Collection and Thing, answered from the local cache. App Shortcuts for the first two. The same intents carry `@AppIntent(.tool)` under an availability check for the Siri AI preview, whose API "may change". ([App Intents](https://developer.apple.com/documentation/appintents); [Bringing custom actions and content to Siri](https://developer.apple.com/documentation/appintents/bringing-custom-actions-and-content-to-siri))
- **Spotlight (iOS).** The cached collections and things are indexed for system search, and a result opens the native screen.
- **Widgets (iOS and Android).** One collection, and Saved. On iOS, a control that saves the clipboard.
- **Share sheet (both).** Built, as the web sheet. It gains the save queue: with no connection, a shared link is queued as images and files already are on iOS.
- **Safari extension (iOS).** Built. Unchanged.
- **Push (both).** For what the bell shows: a friend request, a collection shared with the person, an agent run that someone else's agent made in a collection the person owns (plan 77 gives the bell that line). Apple's guideline 4.5.4 says push "must not be required for the app to function", and it is not.
- **AppFunctions (Android).** The same four actions as the intents, on Android 16 and later; the app's `minSdk` is 31, so older devices get every other part of the app. Gemini reaches them through the Connected Apps Platform developer preview, which is decision 7 of plan 75. ([AppFunctions overview](https://developer.android.com/ai/appfunctions); [appfunctions releases](https://developer.android.com/jetpack/androidx/releases/appfunctions))
- **Links (both).** A `menagerie.fyi` address for a collection or a thing opens the app. The association files exist (`worker/src/oauth/server.ts:417` and `:427`) and today name `/oauth/app` only. They widen in the same release as the apps, because an installed app that claims an address must be able to draw it.

A save or an edit made through an intent, a function or a widget carries the app's own client, which `agentOf` in `worker/src/collections/serialize.ts` does not label as an agent. It is recorded as the person's and makes no run. Which assistant asked is not available to the app.

## Data

- **Cache.** Each app keeps a local database of the person's collections, their items, each thing's record and its small text body, and the catalog and registry. Pictures are kept by the platform's image cache. Screens draw from the database and refresh it.
- **Staying current.** The app asks the server what changed since its last cursor and refetches those collections. Each activity row has a `seq`, and exports are already keyed on it. A route that answers "which of my collections changed since this `seq`" does not exist and is new. Plan 73 loads a collection of at most 1,000 things whole on the web; the apps do the same.
- **Offline reading.** Everything in the database draws with no connection: lists, tiles, item screens, and the four native views. A web-view renderer draws offline only if its script was fetched before. Since the list was revised a Markdown note is one of those, so reading one's own notes offline depends on this. Whether a web view serves a script from its cache with no connection was not tested, on either platform. If it does not, the app carries a copy of the render origin's files and updates it from the registry.
- **Queued saves.** A save made with no connection is written to a queue and sent when a connection returns, with an `Idempotency-Key` so a retry cannot save twice. The header is built (`worker/src/api/idempotency.ts`) and seven operations take it, `addItems`, `createEntity` and `createCollection` among them. On iOS the App Group inbox (`SharedInbox.swift`) is that queue's start. Android has none.
- **Conflicts.** No offline edits in this release. Changing a note, tags, an order, or removing an item needs a connection, and behaves as the web does: the last write is kept. Plan 62's decision 8 struck revisions, `ETag` and `If-Match` "until something needs them", so the server has nothing to detect a conflict with. An offline edit queue would be the thing that needs them.
- **#274.** That issue asks how collections could be held by people and reconciled. A read cache and an append-only save queue need no answer to it. If #274 concludes that a collection lives on the device, the cache becomes the store and this section is rewritten.

## Technology

### The options

**SwiftUI and Jetpack Compose, two codebases (recommended).** Both apps are already this. Much of what exists must be native in any approach: the share extension, the Safari extension host, the Keychain and App Group, picture in picture for the guides on iOS; the share activity, App Links and the encrypted token store on Android. App Intents are Swift types and AppFunctions are Kotlin functions, so the assistant surface is written per platform whatever draws the screens. The cost is that every screen and the cache are written twice and can differ.

**Kotlin Multiplatform for the data layer, native screens.** `android/core` is the closest thing in the repo to shared code: plain Kotlin with no Android imports, tested on the JVM. Compiled for iOS it could replace MenagerieKit's models, API client and the cache. The cost: MenagerieKit is also what the two iOS extensions link, and they would link a Kotlin framework in its place; `android/core` sends through OkHttp 4.12, a JVM library, so the transport is rewritten first; and the Swift package's tests on a Mac (`swift test`, no simulator) are replaced by a Gradle build. Compose Multiplatform would share the screens too. JetBrains describes it as a toolkit that "extends Google's Jetpack Compose toolkit for Android by supporting additional target platforms" ([kotlinlang.org](https://kotlinlang.org/docs/multiplatform/compose-multiplatform-and-jetpack-compose.html)). The iOS screens would then not be SwiftUI, which this plan's reading of "proper native apps" rules out.

**React Native.** The web product is React, so one team's language would cover three clients, and `spec/generated/types.ts` could be imported as is. The renderers would not come along: they are DOM modules (`el.js` builds DOM nodes), and React Native has no DOM, so they would run in a web view exactly as in this plan. The cost is a third toolchain beside Xcode and Gradle, native modules for every system surface in the section above, and extensions that stay Swift and Kotlin and cannot share the JavaScript. The React Native site says its new architecture "has been proven at scale" ([reactnative.dev](https://reactnative.dev/architecture/landing-page)); nothing in this repo uses it.

### The recommendation

Two codebases, kept the same by what the repo already generates from one source:

- **The API contract.** `spec/openapi.yaml` is the source for the Worker's validation, the web client's types and the MCP tool list. The apps' models and calls come from it too.
- **A generated client, tried first.** Apple's Swift OpenAPI Generator "Works with OpenAPI Specification versions 3.0 and 3.1" ([apple/swift-openapi-generator](https://github.com/apple/swift-openapi-generator)), and the spec is 3.1.0. Whether it accepts this spec, with its `x-` fields and 143 operations, is not tested. The first step of workstream 0 runs it over the operations the Screens table names. No Kotlin generator was evaluated. If either generator fails, the fallback is what exists: hand-written clients, with models generated by a script in `spec/scripts/` beside the one that writes `types.ts`.
- **Shared fixtures.** Both test suites decode the same recorded API responses, so a field one client reads and the other drops fails a test.
- **The catalog and the registry**, fetched as JSON, so neither app has a type list of its own.

**MenagerieKit and `android/core` are kept and grow.** OAuth, PKCE, the token stores, the inbox, the page reader and the links view stay as written. The cache and the queue are added to them, so the extensions and the intents use the same store as the app.

**`Guide.swift` is kept unchanged.** Its header says it is copied from `arfct/ops` and that fixes go back there. The guides move from the home screen to Settings and to the first run.

## What the Worker must provide

One list. "Built" cites the file; "new" is work.

| # | What | State |
|---|---|---|
| 1 | OAuth for first-party apps, with client documents | Built: `worker/src/oauth/firstparty.ts`, `worker/src/oauth/server.ts` |
| 2 | The scopes the screens need. Comments, hearts and friends are `write:social`; grants and links are `share` | New: the apps are given `read write:collections` today (`firstparty.ts:61`) |
| 3 | Reads and writes for every native screen | Built: the operations named in the Screens table, in `spec/generated/operations.json` |
| 4 | The type catalog and the renderer registry over the API | Built: `GET /types`, `GET /renderers` (`worker/src/api/index.ts`, `worker/src/renderers.ts`). Whether they answer a conditional request with 304 is not checked |
| 5 | The render origin's frame page and bundled modules | Built: `renderers/build.mjs`, `renderers/scripts/render.js`, `render/` |
| 6 | The frame page answering to an app | New: `render.js` posts to `parent`, which in an app's web view is the page itself. It needs a message path to the app, and the product's colors in `params`, which plan 28 lists under "Not in this plan" |
| 7 | A picture for every thing | Built for things with a stored preview (`GET /entities/{id}/preview`, item `image` and `image_hash`). How many things have none is not measured; the tile falls back to the type's icon |
| 8 | "What changed since" across a person's collections | New. `collectionActivity` and the feed exist per collection and per person |
| 9 | `Idempotency-Key` on saves | Built: `worker/src/api/idempotency.ts`; seven operations declare it |
| 10 | Device tokens: a table, a route to register and remove one | New. No push code exists in `worker/` |
| 11 | Sending a push when a bell line is written | New. `worker/src/social/notify.ts` writes the bell's rows and is where the send attaches. Needs an Apple push key and an Android push sender, both owner tasks |
| 12 | Runs: grouped activity, and `restore` with a run | New in plan 75, phase 1, written out in [77](77-agent-runs.md) |
| 13 | Limits per agent, readable for Settings | New in plan 75, phase 2, written out in [78](78-pointing-and-limits.md) (`listAgents`) |
| 14 | Association files that name collection and thing addresses | Built for `/oauth/app` (`server.ts:417`, `:427`). Widening is new and ships with the apps |
| 15 | Account deletion reachable from inside each app | `DELETE /me` is built (`worker/src/me/delete.ts`) and declares no scope in the spec. Whether a first-party token may call it is not checked. Both stores require an in-app path (see "The stores") |
| 16 | Export | Built: `GET /collections/{id}/export` |

## One release, eight workstreams

Both apps are built together and released together. A workstream ends when its exit test passes on both platforms. Builds go to the team through TestFlight and Play's internal track as the work proceeds; nothing goes to other people until the release test passes. Every script, route and file name below that does not exist yet is a proposal.

### What must be true before it starts

1. **Plan 75's phase 1 and phase 2 exit tests pass on `main`**: `npm test -w worker -- runs` and `npm test -w worker -- agent-limits`. Plans [77](77-agent-runs.md) and [78](78-pointing-and-limits.md) specify those tests. The activity screen, Undo and the agents list in Settings are drawn from what those phases add. Built earlier, those screens would be built twice.
2. **Plan 63's exit test passes** (plan 62's phase 3 test, unchanged). The apps draw every type from the catalog entry, and plan 63 changes what an entry declares.
3. **The test with five people (plan 62, phase 4) has a dated record in `plans/`.** It is the only evidence of what people do with the product, and the Screens table should be cut or reordered from it.
4. **Decision 1 below is taken.** Met on 2026-12-25.

The owner has not chosen an order between plan 75's phases and plan 63. This trigger needs both, so it does not depend on the order. It does depend on a start. Phases 1 and 2 are planned in plans 77 and 78 and are not scheduled, and the owner said on 2026-12-25 not to build them yet. Until he asks for both, condition 1 cannot be met and the apps cannot start. Plan 63 keeps its own status.

### What to do meanwhile, so the apps are not blocked

Each is small, belongs to the web and API work, and is useful without the apps. The owner said yes to these on 2026-12-25 (decision 4). They are tracked in [#286](https://github.com/arfct/menagerie/issues/286). The account steps only a person can do are [#287](https://github.com/arfct/menagerie/issues/287).

- Row 8: the "what changed since" route. The web page's watching (plan 75, 1.4) can use it.
- Row 2: the scopes, granted to the two first-party clients.
- Row 6: the frame page's message path and colors. It also serves plan 75's phase 5, where a host draws a run.
- Row 4: conditional requests on `GET /types` and `GET /renderers`.
- A Worker test that calls every operation in the Screens table with a first-party bearer token, so a screen's data is known to be reachable before the screen is written.
- The production count by type from "Which types get a native view". Done on 2026-12-25; the result and the revised list are in that section. The second query there, which counts what people keep, is not run.
- Owner tasks with waiting time: the Apple push key, the Android push sender, the Connected Apps Platform application (plan 75, decision 7), and finding out which kind of Play Console account Artifact holds (see "The stores").
- `apple/README.md` and `android/README.md` say the apps are hosts until this plan is built, with a pointer here (plan 75, 0.3).

### The workstreams

Order: 0 and 1 first, together. Then 2. Then 3, 4, 5 and 6, together. Then 7.

**0. Contract.** Generated or scripted models and calls for the operations in the Screens table; shared fixtures. Depends on nothing.
Exit test: `cd apple/MenagerieKit && swift test` and `cd android && ./gradlew :core:test` both pass a test that decodes every file in one shared fixtures directory.

**1. Worker.** Rows 2, 4, 6, 8, 10, 11, 14 and 15 of the table above, less whatever "meanwhile" already did. Depends on nothing.
Exit test: `npm test -w worker -- changes devices` passes: a token reads the collections changed since a cursor, registers a device, and a bell line written for that person records one send to a fake push transport.

**2. Store and sync.** The local database, the changes cursor, the save queue, in MenagerieKit and `android/core`. Depends on 0 and 1.
Exit test: on each platform, a unit test with a fake transport fills the cache, cuts the connection, reads a collection and an item, queues one save, replays it twice, and finds one `addItems` call accepted and one answered from the stored key.

**3. Screens.** Every native row of the Screens table. Depends on 2.
Exit test: a UI test on each platform (XCUITest; a Compose test) against the dev Worker signs in, opens a collection, opens an item, adds a comment, hearts it, creates a link, and finds the comment and the heart on the web.

**4. Rendering.** The web-view host for the frame page, the four native views, the lookup rule. Depends on 0 and row 6.
Exit test: on each platform, a test walks every key of `GET /renderers` with a fixture body and gets `rendered` from each, natively or from the web view. Then a registry entry and a catalog entry for a made-up type are added to the dev Worker with no app rebuild, and the same test draws it.

**5. System surfaces.** Intents, Spotlight, widgets and the control on iOS; AppFunctions and widgets on Android; the share sheet's queue on both. Depends on 2.
Exit test: `xcodebuild test` on the Menagerie scheme performs the Save intent against the dev Worker and finds the thing in Saved. `adb shell cmd app_function list-app-functions --package` with the app's package name lists the four functions.

**6. Push.** Registration, the permission prompt, opening the right screen. Depends on 1 and 3.
Exit test: on a device of each platform, a second account shares a collection with the test account and the phone shows a notification that opens that collection.

**7. The stores.** Listings, privacy forms, review notes, account deletion path, screenshots. Depends on all.
Exit test: both builds pass the release test below and are submitted on the same day.

### The release test

On one real iPhone and one real Android phone, the same script:

1. Sign in. The collections on the web are listed.
2. In airplane mode: the list draws, a collection opens, an item of a native type opens, and an item of a web-view type that was opened before opens.
3. Still in airplane mode: share a link from another app. With the connection back, the thing appears once on the web.
4. A second account shares a collection. A notification arrives and opens it.
5. The system's search finds a saved thing by its title (iPhone).
6. "Save to Menagerie" runs from Shortcuts (iPhone) and from a tool on Android's AppFunctions page (Android).
7. An agent run made from a desktop host appears as one entry in the collection, and Undo in the app restores the collection.
8. A type added to the dev Worker after both builds were made draws in both.
9. Account deletion is reachable from Settings in both.

## The stores

**App Store guideline 4.2.** "Your app should include features, content, and UI that elevate it beyond a repackaged website. If your app is not particularly useful, unique, or 'app-like,' it doesn't belong on the App Store." 4.2.2 adds that apps "shouldn't primarily be marketing materials, advertisements, web clippings, content aggregators, or a collection of links". ([App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)) Today's app is a home screen whose main button opens Safari, plus guides, which is the case the guideline describes. Native screens, an offline cache, intents, search, widgets and push are this plan's answer.

**Guideline 2.5.2** says apps may not "download, install, or execute code which introduces or changes features or functionality of the app". A renderer module arrives from the render origin and runs in a web view. This plan reads that as web content shown in a web view, which is what the share extension already does with `/share`. App Review has not been asked, and the reading is gray. If Review objects, the web renderers are opened in the system browser sheet, and the native list grows.

**Account deletion.** Apple's 5.1.1(v): "If your app supports account creation, you must also offer account deletion within the app". Google Play: an app that enables account creation must "provide users with an in-app path to delete their app accounts and associated data" and "a web link resource where users can request app account deletion and associated data deletion" ([Play Console Help](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en)). Row 15 is that path. Whether the web settings page in an in-app web view satisfies either store is not known.

**Play.** From August 31 2026, "New apps and app updates must target Android 16 (API level 36) or higher to be submitted to Google Play" ([developer.android.com](https://developer.android.com/google/play/requirements/target-sdk)); the app targets 37. Play's policy says "We do not allow apps that only have limited functionality and content" ([Play Console Help](https://support.google.com/googleplay/android-developer/answer/9898783?hl=en)), which is its counterpart to 4.2. Personal developer accounts created after November 13, 2023 "must run a closed test for their app with a minimum of 12 testers who have been opted in continuously for at least 14 days" before production access ([Play Console Help](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)). Which kind of account Artifact holds is not established here. If it is such a personal account, that closed test has to begin before workstream 7 and is the one part of the release with a fixed wait.

**What is known about submission so far.** `apple/README.md` describes a TestFlight upload script and one App Review note, for the `audio` background mode the guides use. `android/` has fastlane lanes for Play and a signing setup that reads a keystore outside the repo. Whether either app has been submitted for review, or is listed in a store, is not established: plan 62's calibration lists "whether the apps and the extension are published" as not verified, and nothing read for this plan settles it.

## macOS

No Mac app in this plan. On a Mac, agent hosts connect to `/mcp` directly and capture is the browser extension. MenagerieKit already builds for macOS 14 (`Package.swift`, for its tests), and the intents are written so a Mac target could reuse them. Reopens if the Siri AI preview on macOS becomes a way people reach apps and people ask for Menagerie there.

## Decisions for the owner

1. **How far does native drawing go for each type?** Taken 2026-12-25. The owner's words: "keep things web based when they need it, like recipes". The main screens are native, and a type's own content stays on the web when it needs it. Three options were put to him: (a) a native renderer for every type; (b) native for the common types, the web renderer in a web view for the rest; (c) the web renderer for every type's content. His answer is (b), and it confirms this plan's reading of "proper native apps". The list under (b) is settled from production counts as four views ("Which types get a native view").
2. **SwiftUI and Compose as two codebases?** Open. Recommendation: yes, sharing the spec, fixtures, catalog and registry. The alternative worth a second look is Kotlin Multiplatform for the data layer alone, and it reopens if the two caches disagree in tests.
3. **Is the trigger right?** Set aside for iOS on 2026-12-25: the owner asked for a first version of the iOS app before the trigger was met. It reads collections, items and search from the phone, with hearts and comments; [apple/README.md](../apple/README.md) describes it. For the rest of this plan the question is open. Its fourth condition is met. Recommendation: start when plan 75's phases 1 and 2 and plan 63 pass their exit tests and the test with five people is recorded. The alternative is to start on a date, which starts the screens before the things they show exist.
4. **Do the "meanwhile" items go ahead now?** Taken 2026-12-25: yes. They are tracked in [#286](https://github.com/arfct/menagerie/issues/286), and the account steps only a person can do are [#287](https://github.com/arfct/menagerie/issues/287).
5. **Does Add stay the web sheet inside the apps?** Open. Recommendation: yes, with the offline queue for links, text and files. The alternative is a native Add for links and text, which would be a second Add flow beside the one plan 16 unified, while the seven types with an editor would still need the web sheet.

## Steelman: system features around a web view

Plan 75's first proposal was the smaller one: intents, search, widgets, push and a save queue, around the web product in a web view. It could ship in stages, the first of them small. It keeps one interface to design and test. Every web improvement reaches the phone the same day. And the product has not yet been used by five people outside the project, so native screens are being planned for behavior nobody has observed.

The assumption that fails is that a web view gives the phone what the loop needs. Keeping is reading a collection with no connection, and a web view of a server-rendered page has nothing to show then. Sharing ends in the system share sheet and begins from a notification, and both hand off to native screens. The owner also decided the point. What the steelman gets right is kept: the trigger waits for the five people, and the renderers stay on the web.

## Calibration

Certain: the Worker has no push code. `grep -rn -i 'apns\|fcm\|device_token' worker/src worker/migrations` returns nothing at 6cb8ad0. A search of `apple/` and `android/` for SQLite, SwiftData, Core Data and Room also returns nothing.

Gray:

- The list of four native views rests on a count of rows, which does not show what people keep or open. The query that would show it is in the plan and was not run.
- The production counts were given to this plan. It did not run the query.
- Whether Swift OpenAPI Generator accepts `spec/openapi.yaml` is untested. No Kotlin generator was looked at.
- Whether a web view draws a cached renderer script with no connection is untested on both platforms.
- The native map on Android: no library was evaluated. The web map uses MapLibre with tiles served by the render origin.
- Android push: no page was opened and no sender chosen.
- Guideline 2.5.2 and the web-view renderers; account deletion through a web view; guideline 4.8 on sign-in services, which was not read past its title (Apple sign-in is a provider in `worker/src/auth/providers.ts`).
- Neither app was built or run for this plan. Everything about them is read from source.
- The Siri AI API is a preview. The plain intents work without it.
- Line counts are `wc -l` and include comments and blank lines.

## Not in this plan

- A macOS, watchOS or visionOS app.
- Offline edits and sync beyond the save queue (#274).
- A native renderer for any type outside the list, and any native `edit` mode.
- A native Add flow (decision 5).
- An assistant or model inside the apps. Plan 75 records that question as open.
- Tablets and foldables beyond the layout the frameworks give.
- Time and effort estimates. The record gives no basis for them.

## Reopens when

- The count of what people keep shows palettes or notes held by more than one person. Then Palette or Markdown is weighed again for a native view.
- The test with five people shows nobody uses a phone for more than saving. Then the Screens table shrinks toward plan 75's first proposal.
- App Review rejects the web-view renderers under 2.5.2, or the app under 4.2.
- Apple or Google documents a way for the phone's assistant to use a remote MCP server. Then intents and AppFunctions are weighed against doing nothing.
- #274 concludes that collections should be held on the device. Then the cache becomes the store.
- The two apps' caches or screens disagree often enough that fixtures do not catch it. Then decision 2 is reopened for a shared data layer.
- A renderer needs something a web view cannot do, which is plan 14's own condition.

When the trigger is met, both apps are built as one effort against one contract, and a type added to the catalog afterward appears in them without a release.
