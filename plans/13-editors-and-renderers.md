# 13. Renderers for every type, in four modes

_Amended 2026-11-15 by [62](62-review-and-next-steps.md): the marble code moved to `renderers/src/marble/` ([28](28-renderer-harness.md)) and the recipe renderer became a module the page trusts ([27](27-recipes.md))._

## Summary

Every type of thing gets one renderer, a module that shows a thing, shows many things in order, draws a cheap preview, or edits a thing (which covers making one). The product knows nothing about any type beyond the registry. First-party renderers that treat bytes as data run in the page; renderers that execute content, such as the HTML site renderer, stay in the sandboxed frame. Marbles, the first type that is made rather than found, stop being a special case: the marble maker becomes the marble renderer's edit mode, the marble cover becomes its preview mode, and the collection page learns about trays of marbles the same way it knows about maps of places. Along the way, "kind" becomes "type" wherever it means a thing's type.

## Vocabulary

- **Thing** is the plain word in copy ("8 things"). **Entity** is the same object in the API, the database, and the code (`Entity`, `/api/entities`). Decided in [plan 04](04-entity-types.md) and kept in [plan 11](11-brand-and-shell.md); nothing here changes it.
- **Type** is what a thing is: a place, a recipe, a marble. In the API that is `media_type` plus `subtype`; in copy it is the label ("Marble"). "Kind" has meant the same thing in the Gallery and its code since plan 11; it becomes "type" ([Replacing kind with type](#replacing-kind-with-type)).
- A collection's `kind` (list, ranked, saved, setup) is a different idea and keeps its name in the API, where renaming it would break every client and MCP tool. The one place copy shows it, the New collection form's "Kind" field, becomes "Layout", which is what list and ranked are.
- **Renderer**: the one module for a type. **Mode**: how it is asked to draw. There is no separate editor; edit is a mode of the renderer, so a type's maker and its viewer are one script with one understanding of the bytes.
- **Items** is the name for many things handed to a renderer at once. They are an array, in the collection's order (position for a list, rank for a ranked collection), and they page the way the API pages. "Set" was considered and dropped because sets are unordered; "rows" and "records" read as a table, which is one way to show many things, not the idea itself.

## What itty-bitty got right, and what it left out

itty-bitty's contract is small enough to hold in one hand: the renderer is a module, the host puts `window.params` (body, media type, subtype, title) in place before loading it, a global `el` helper builds DOM, and nothing in the renderer talks to a server. Registration is one JSON file keyed by media type, with a fallback chain (exact type and subtype, then type, then `application/json` for `+json`, then `text/plain` for `text/*`, then `*/*`). The render origin here speaks that contract unchanged, which is why the recipe renderer loaded without edits.

It left out four things this plan adds:

1. **Editing.** Nothing in the contract makes bytes; it only shows them. So the product grew the marble maker as a React component, the special case this plan removes.
2. **Many things.** A renderer gets one body. The collection page shows places on a map only because it builds a GeoJSON FeatureCollection itself and hands that over as if it were one thing (`CollectionPage.tsx`, `featureCollection(features)`). That works for places because GeoJSON has a collection type. Marbles have no such thing, and neither will most types.
3. **Previews.** A renderer draws at full strength or not at all. A grid of forty things can't afford forty frames each running a shader, and nothing gives the product an image of a thing for mosaics, share cards, and crawlers. Marbles worked around this with `MarbleCover`, a second special case.
4. **A trust line.** Everything runs in the frame, including first-party code that only ever reads bytes as data. That is the right default for content that runs its own JavaScript and the wrong cost for a grid of previews.

## The registry

`renderers/renderers.json` gains the modes a renderer supports, its trust level, and the copy the product needs to offer it. The lookup chain stays the same.

```json
"application/vnd.menagerie.marble+json": {
  "script": "/r/marble.js",
  "modes": ["one", "many", "preview", "edit"],
  "trust": "page",
  "label": "Marble",
  "make": "Make",
  "many": { "label": "Tray", "icon": "marble" }
}
```

- `modes`: which of `one`, `many`, `preview`, `edit` the renderer answers. `one` is implied for every entry. A type without `edit` can't be made in the product; it arrives through resolvers, files, or agents, as every type does today.
- `trust`: `"frame"` (the default) or `"page"`. Page is for first-party modules in `renderers/src` that never run or inject content: they build DOM with `el` or draw to a canvas, and bytes only ever become text nodes, attribute values, or numbers. The HTML site renderer, and any renderer whose content carries scripts, stays `frame`.
- `label` and `make`: the type's name and its verb on the Add composer's button ("Make · Marble"). Copy lives beside the code that needs it; the product carries no `MARBLE` string.
- `many`: the label and icon for the collection page's view button when every item is this type ("Map" for places, "Tray" for marbles).

The product reads the registry through `GET /renderers`, a passthrough of the JSON with the render origin's base applied, so the Add composer, the type gallery, the collection page, and the server's preview route can ask what a type supports without a build-time import.

## The renderer contract

A renderer is an ES module with one default export:

```js
export default function mount(host, params, port) {
  // draw into host; return a handle
  return { update(params) {}, unmount() {} };
}
```

- `host`: the element to draw into. In the page, a `div` the product owns; in the frame, `document.body`.
- `params`: `media_type`, `subtype`, `title`, `theme`, `origin`, `mode`, and then `body` (modes `one`, `preview`, and `edit`) or `items` and `next` (mode `many`). For `edit` with no `body`, the renderer is making a new thing.
- `port.post(message)`: the one way back to the product. In the frame it is `parent.postMessage`; in the page it is a function call. The renderer can't tell which, and shouldn't.
- `update(params)` carries later state: a theme change, more items after paging, a body someone else just changed. `unmount()` releases what `mount` took, such as a WebGL context.

The frame's `render.js` adapts: it reads `window.params` as today, imports the module, and calls `mount(document.body, params, { post })`. A legacy module with no default export (the vendored recipe renderer) keeps the `window.params` path unchanged, so nothing vendored needs edits.

Messages from the renderer:

- `{ rendered: true }` once the first draw is up, as now.
- `{ resize: height }`, so a renderer can ask for the height its content needs instead of a fixed 360.
- `{ select: id }` from `many` mode, when a pin is tapped or a marble is picked from the tray. Today the map has no way to say this; the list beside it is the only way in.
- `{ more: true }` from `many` mode when the renderer wants the next page; the product answers with `update({ items, next })`.
- `{ draft: { body, title, subtype } }` whenever an editing renderer's state changes ([Edit mode](#edit-mode)).
- `{ reorder: [ids] }` from a `many` renderer that lets people arrange things, such as dragging pins into a route order. The product applies it as it applies the Reorder view today, and only when the viewer may edit.
- `{ image: Blob }` from `preview` mode when asked for a picture ([Preview mode](#preview-mode)).

## Modes

### One

The default, and what every renderer does today: a thing on its own page, interactive, at whatever size the page gives it.

### Many

`params.items` is an array of `{ id, body, title, media_type, subtype }` in the collection's order, and `params.next` is the API's cursor when there are more. The renderer shows them together: pins on a map, marbles in a tray, swatches from several palettes side by side. It keeps the order it was given, since for a ranked collection the order is the point. It posts `select` to open one and `more` to page.

The map renderer learns to read `items` whose bodies are Places, which is a few lines, and keeps its GeoJSON path for a single GeoJSON thing.

### Preview

What a grid, a mosaic, a list row, and a share card need: a cheap, inert picture of one thing that fits a square. Preview mode renders into the host with nothing interactive, no pointer handling, and as little work as the type allows. The marble renderer draws one frame at a modest step count and stops; the palette renderer lays out swatches with no copy buttons; the recipe renderer shows the title and the first lines.

A grid of forty things is forty `preview` mounts in the page, which is cheap in a way forty frames never were. For types with `trust: "frame"`, the product shows the type's tile instead, as it does now for everything without an image.

A preview can also be captured. When the product mounts a preview with `params.image = true`, the renderer posts `{ image: Blob }`, a PNG of what it drew. The product stores it with `PUT /entities/{id}/preview` (owner only, PNG, 1 MB, already built) so crawlers, share cards, other clients, and people whose browser can't run the renderer still get a picture. The server allows that route for types whose registry entry has `preview`, read from the registry at request time; the hard-coded `DRAWN_COVERS` set goes. A captured image's background is clear; the share route lays it on the card's paper before serving it, so social sites don't fill it with black.

### Edit

The renderer with `params.mode = "edit"`. With `body`, it edits that thing; without, it makes a new one. It owns its whole UI: the marble renderer draws the live marble, the color row, the style chips, and Shuffle, inside the host. It posts `{ draft: { body, title, subtype } }` whenever its state changes. The product never parses `body`; it only forwards it.

The product supplies the chrome around the host: the heading ("New marble", or the thing's title), Cancel, and Save, enabled once a draft has arrived. On Save it turns the last draft into an `EntityInput` and runs the same path as every other candidate: `next([candidate])`, then the collection step, then `POST /collections/{id}/items`. A renderer in edit mode is a candidate source, like a resolver or a dropped file, and the Add flow gains no code that knows what a marble is.

Editing a saved thing opens the renderer in edit mode from the thing's page with its bytes. Saving creates a new entity (bytes are content-addressed) and swaps it into the item through a new `PUT /collections/{id}/items/{item}/entity`. The old entity stays, since others may hold it; an entity nothing holds is a garbage-collection question for later.

As built 2026-11-15 (#229): the swap carries, in the same batch, the editor's marks, the item's hearts, the links the editor added, and (for a thing that was the editor's own) its links and aliases to the new entity; other people's marks stay on the old one. A shared record's aliases stay with it, so the new row's credits are read again.

**Inline edits.** Some renderers can edit from `one` mode without a separate screen: ticking off a recipe's ingredients, renaming a swatch, dragging pins into order. A renderer that can does so by posting `draft` (or `reorder`) from `one` or `many` mode; the registry marks it `"inline": true` so the product knows to offer Save in place rather than an Edit button. The product shows those controls only to a viewer who may edit; everyone else sees the same renderer, which ignores input it has no business taking because the product told it `params.readonly = true`.

Agents don't use edit mode. They write bytes with `create_entity` and `add_items`, as they do now; the server's validation is the contract they meet.

## Trust: page or frame

Today every renderer runs on the render origin in a sandboxed frame without `allow-same-origin`, so content that carries scripts runs with no credentials and no reach into the product. That stays the rule for content, and the default for any renderer.

First-party renderers that only read bytes as data get `trust: "page"`. The product imports them as lazy modules, one chunk per type, so three.js loads only when a marble is on the page, and mounts them straight into a `div`. What page trust buys: previews cheap enough for grids, `many` and `preview` without a frame per thing, no `postMessage` hop, and the product's own fonts and tokens. What it costs: a page renderer has the product's DOM and cookies, so its code is reviewed like product code, and its rule is absolute: bytes become text nodes, attribute values, or numbers, never markup. A lint rule in `renderers/src` forbids `innerHTML`, `insertAdjacentHTML`, `el.trust`, and `srcdoc` in page-trusted modules.

Both paths run the same module. `renderers/src` is built twice: into `/r/*.js` on the render origin for frames and ephemeral links, and into lazy chunks of the product for page mounts. One source, two outputs; `renderers/build.mjs` already bundles the marble renderer this way for the first.

`RenderFrame` becomes `Renderer`, which takes `entity` or `items`, `mode`, and the callbacks, reads the registry, and chooses a frame or a page mount by `trust`. Nothing else in the product needs to know which it got.

## The collection page

The view logic generalizes from "every item is a place, so offer Map" to "every item's type is one type with `many`, so offer that renderer's many view", labeled from the registry. The `View` enum gains `many`; `map` stays as an alias so saved `default_view` values keep working. The split layout (renderer beside the list, sticky from 768 pixels, expandable) is already type-agnostic and stops being named `map-*` in CSS. The page passes `items` instead of building a FeatureCollection, and a `select` from the renderer scrolls the list to that item and opens it.

The Grid view mounts each item's renderer in `preview` mode when its type is page-trusted and it has no stored image; otherwise the stored image or the type's tile, as now.

## The type gallery

`GALLERY_TYPES` and the models stay as they are; the gallery is the product's own scene, not a renderer. Two changes: a type card's action comes from the registry ("Make your first" when the type has `edit`, "Save your first" when it has a resolver), and the hard-coded `kind === "marble"` branch goes.

## Replacing kind with type

Where "kind" means a thing's type:

- API: `GET /me/kinds` becomes `GET /me/types` with `{ types: [...] }`; the operation `getKinds` becomes `getTypes`. The old path answers for one release with the same body, then goes.
- Code: `KindCount` → `TypeCount`, `KindCard` → `TypeCard`, `KINDS` → `TYPES` (in `Gallery.tsx`), `hoveredKind` → `hoveredType`, the `kinds` prop → `types`, `galleryCounts(kinds)` → `galleryCounts(types)`. In `scene.ts` the comments and the `lit` option's docs say type; the `Entry.type` field already does.
- CSS: `.kind` (the small tracked label) → `.type-label`, `.kind.accent` → `.type-label.accent`, `.kind-filter` → `.type-filter`, `.kind-tag` → `.type-tag`, `.kind-card` → `.type-card`. One pass, with the squircle rule updated.
- Copy: "3 kinds saved, 10 things in all. Faded kinds are ones you haven't saved yet. Click any kind to read about it." becomes "3 types saved, 10 things in all. Faded types are ones you haven't saved yet. Click any type to read about it." The Add composer's "this kind of file" becomes "this type of file". The collection page's "Follow the kind" (the default view option) becomes "Follow the layout".
- Plans 11 and 12 get a note that "kind" in their text reads as "type" from this plan on, rather than a rewrite.

Where "kind" means something else, it stays: `Collection.kind`, `CollectionKind`, `principal_kind`, `resource_kind`, `target_kind`. The marble generator's internal `baseKind` becomes `base`.

## What the marble special cases become

| Today | After |
|---|---|
| `MarbleMaker.tsx`, a React component in the Add composer | The marble renderer in `edit` mode, opened by the composer's generic Make button |
| `AddFlow.saveMarble`, `marbleMode`, `make="marble"` prop, `/add?make=marble` | `AddFlow` opens any `edit` renderer by media type: `/add?make=<media type>`, with the registry supplying label and verb |
| `MarbleCover.tsx` importing the shader into the product | `Renderer` in `preview` mode, for any page-trusted type |
| `storeMarbleCover` called from `AddFlow` after saving | The first owner view of a thing with no image mounts `preview` with `image: true` and stores the result, for every `preview` type |
| `DRAWN_COVERS = new Set([MARBLE_MEDIA_TYPE])` in `types.ts` | The server reads `preview` from the registry |
| `CollectionPage` default view: `key === "palette" \|\| key === "marble"` | Grid when every item has an image or a `preview` type |
| `Gallery` card: `kind === "marble" ? "Make your first"` | "Make your first" when the registry has `edit` |
| `marbleName` and `parseMarble` imported into `src/entities/store.ts` | Stay. Validation and naming are the server's job for every type with a schema, and the marble module is the first `src/entities/schemas/<type>.ts` |
| `app/lib/marble/scene.ts` in the product bundle | Moves to `renderers/src/marble/`; the product reaches it only as a lazy chunk through `Renderer` |
| `/lab/marbles` | Stays as a lab page, mounting the renderer like any other page would |

`app/lib/marble/params.ts` is the one module both sides share: the server validates with it, the renderer draws with it. It moves to `shared/marble.ts`, with no DOM or Worker imports, and both bundles import it.

## What was built

Built 2026-10-04 on the `editors-and-renderers` branch, in the order below. Three things differ from the design above:

- **Every first-party renderer is page-trusted.** Text, JSON, cards, palettes, the map, and marbles run in the page. Only the HTML site renderer and the ephemeral-link list renderer stay in the frame, since they run content, and the vendored recipe renderer stays there until it takes the module shape. `renderers/src/README.md` is the contract as it stands.
- **The shared marble code stays under `worker/app/lib/marble/`.** The Worker's composite TypeScript project can't reach a `shared/` folder outside its root, so the renderer imports the generator and the scene from the product's tree instead of the other way round. The product bundle gets them only through the renderer's lazy chunk.
- **MapLibre's worker always comes from the render origin.** A bundler's pre-bundled copy of MapLibre loses the path to its own worker file, so the renderer starts the classic worker that `renderers/build.mjs` bundles, in the page as in the frame.

Not yet built: `more` paging for many mode (collections load whole), `reorder` and `inline` edits, and `readonly` is passed but no renderer reads it. Previews draw only for things whose bytes travel with them (`Entity.body`, small JSON today), so a palette or a note shows its type's tile in a grid until the API carries small text bodies too.

## Build order

1. **Registry and API.** Add `modes`, `trust`, `label`, `make`, `many`, and `inline` to `renderers.json`; add `GET /renderers`; make the preview route read the registry. Tests for the lookup chain with the new fields.
2. **The module contract.** `mount(host, params, port)` with `update` and `unmount`; `render.js` adapts it for frames; the marble renderer and the map renderer adopt it. `Renderer` replaces `RenderFrame` and mounts page-trusted modules in place. The product build gains the lazy chunks from `renderers/src`.
3. **Preview.** The marble renderer's preview mode; `Renderer` in preview mode replaces `MarbleCover`; capture and store on first owner view; the share route composites clear images on paper.
4. **Edit.** The composer's generic Make button and the edit chrome; the marble renderer's edit mode; `AddFlow` loses every marble line. `/add?make=` takes a media type.
5. **Many.** The `many` view on the collection page with the registry's label; the marble tray; the map reads `items`; `select` and `more`.
6. **Change and inline.** Edit a saved thing from its page; `PUT /collections/{id}/items/{item}/entity`; `inline` and `readonly`; `reorder` from `many`.
7. **Kind to type.** The rename, in one commit, after the above so nothing is renamed twice.

Steps 1 to 4 remove the special cases; 5 and 6 add what the contract makes possible; 7 is independent and can go first if that's easier to review.

## Steelman: frame everything

Keeping every renderer in a frame is the simplest security story: one rule, no review burden, no lint rule standing between a first-party module and the product's cookies. Against that: a grid of forty previews would be forty frames, each with its own document and its own copy of the renderer; `many` and `preview` would stay too expensive to use where they matter most; and the marble maker, already a canvas inside the product, would have to cross a frame boundary to post a draft. The line this plan draws, content that runs in a frame and code that reads content in the page, is the line browsers themselves draw between a page and what it embeds, and the lint rule makes the page side mechanical to check.

## Calibration

The module contract is additive; the vendored recipe renderer keeps working unchanged. Modes mirror each other, so a type's four behaviors live in one file with one parser. The riskiest step is 5, since the collection page's map code is the most tangled; doing it after 2 means `Renderer` already carries `items`, and the map change is subtraction. The trust split is the biggest new idea and the easiest to get wrong; the lint rule and "page trust only for `renderers/src`" keep it from being a judgment call per module.

## Reopens when

- A second type wants edit mode (palettes are the obvious one), which will show whether the draft message carries enough.
- A `many` renderer wants to edit items themselves rather than their order, which this plan keeps to `one` on purpose.
- A page-trusted renderer needs something the lint rule forbids, which is the moment to move it to a frame rather than loosen the rule.
- Someone wants an editor that isn't a renderer, such as a native photo editor, which would need a different line.
