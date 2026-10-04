# 13. Editors and renderers for every type

## Summary

Every type of thing gets two scripts on the render origin: a renderer, which shows one thing or a set of them, and an editor, which creates one or changes one. The product knows nothing about any type beyond the registry. Marbles, the first type with an editor, stop being a special case: the marble maker becomes `/r/marble.edit.js`, the marble cover becomes the renderer's own still, and the hex field and the collection page learn about marbles the same way they learn about places. Along the way, "kind" becomes "type" wherever it means a thing's type.

## Vocabulary

- **Thing** is the plain word in copy ("8 things"). **Entity** is the same object in the API, the database, and the code (`Entity`, `/api/entities`). Decided in [plan 04](04-entity-types.md) and kept in [plan 11](11-brand-and-shell.md); nothing here changes it.
- **Type** is what a thing is: a place, a recipe, a marble. In the API that is `media_type` plus `subtype`; in copy it is the label ("Marble"). "Kind" has meant the same thing in the Gallery and its code since plan 11; it becomes "type" ([Replacing kind with type](#replacing-kind-with-type)).
- A collection's `kind` (list, ranked, saved, setup) is a different idea and keeps its name in the API, where renaming it would break every client and MCP tool. The one place copy shows it, the New collection form's "Kind" field, becomes "Layout", which is what list and ranked are.
- **Renderer**: a script that draws things of one type, given their bytes. **Editor**: a script that produces or changes the bytes of one thing of one type. Both are modules on the render origin, registered by media type.

## What itty-bitty got right, and what it left out

itty-bitty's contract is small enough to hold in one hand: the renderer is a module, the host puts `window.params` (body, media type, subtype, title) in place before loading it, a global `el` helper builds DOM, and nothing in the renderer talks to a server. Registration is one JSON file keyed by media type, with a fallback chain (exact type and subtype, then type, then `application/json` for `+json`, then `text/plain` for `text/*`, then `*/*`). The render origin here speaks that contract unchanged, which is why the recipe renderer loaded without edits.

It left out three things this plan adds:

1. **An editor.** Nothing in the contract makes bytes; it only shows them. So the product grew the marble maker as a React component, which is the special case this plan removes.
2. **Sets.** A renderer gets one body. The collection page shows a set of places on a map only because it builds a GeoJSON FeatureCollection itself and hands that to the map renderer as if it were one thing (`CollectionPage.tsx`, `featureCollection(features)`). That trick works for places because GeoJSON has a set type. Marbles have no such thing, so a tray of marbles needs the contract to carry an array.
3. **Stills.** A renderer draws live, so nothing gives the product an image of a thing for grids, mosaics, and share cards. Previews come only from image URLs in the bytes. Marbles worked around this with `MarbleCover`, a second special case.

## The registry

`renderers/renderers.json` gains editor entries, the set flag, and a still flag. The lookup chain stays the same.

```json
"application/vnd.menagerie.marble+json": {
  "script": "/r/marble.js",
  "editor": "/r/marble.edit.js",
  "set": true,
  "still": true,
  "label": "Marble",
  "verb": "Make"
}
```

- `script`: the renderer, as today.
- `editor`: the editor module, optional. A type without one can't be made from scratch in the product; it arrives through resolvers, files, or agents, as every type does today.
- `set`: the renderer accepts `params.items`, an array, as well as `params.body`. Map and marble set it; the recipe renderer doesn't.
- `still`: the renderer can answer a `still` request with a PNG. Marble sets it. Map could later (a static map of the collection's pins).
- `label` and `verb`: what the Add composer shows for the editor's button ("Make · Marble"). Copy belongs beside the code that needs it; the product stops carrying a `MARBLE` string.

The product reads the registry through the API (`GET /renderers`, a passthrough of the JSON with the render origin's base applied), so the Add composer, the type gallery, and the collection page can ask "does this type have an editor" and "can this type draw a set" without a build-time import.

## The renderer contract, extended

`window.params` keeps `body`, `media_type`, `subtype`, `title`, `theme`, and `origin`. Two additions:

- `params.items`: when present, an array of `{ id, body, title, media_type, subtype }`. The renderer that declares `set` shows them together: pins on a map, marbles in a tray. `body` is absent then. A renderer without `set` never receives `items`; the product shows a set of that type as a list of single frames, as it does now.
- `params.mode`: `"view"` (the default), `"still"`, or `"edit"`. In `still` mode the renderer draws once to a square canvas of `params.size` pixels and posts `{ still: <Blob> }` back, then stops. The frame is offscreen and torn down after. The product never asks for a still from a renderer that didn't declare it.

Messages from the frame to the product, all through `postMessage` as today:

- `{ ready: true }` and `{ rendered: true, media_type }`, as now.
- `{ still: Blob }`, the answer to a still request.
- `{ select: id }`, when a set renderer wants the product to open one item: a pin tapped on the map, a marble picked from the tray. Today the map renderer has no way to do this; the list beside it is the only way in.
- `{ resize: height }`, so a renderer can ask for the height its content needs instead of the fixed 360.

## The editor contract

An editor is a module at the registry's `editor` path. It loads into the same kind of frame as a renderer, with `params.mode = "edit"` and, for a change rather than a creation, `params.body` holding the current bytes. It owns its whole UI inside the frame, built with `el` or whatever it likes, styled by its own stylesheet. The marble editor draws the live marble, the color row, the style chips, and Shuffle. A palette editor would be a column of color fields.

It posts two messages:

- `{ draft: { body, title, subtype? } }` whenever its state changes, so the product can enable Save and show the title. The product never parses `body`.
- `{ resize: height }`, since editors vary in height more than renderers.

The product supplies the chrome around the frame: the heading ("New marble", or the thing's title), Cancel, and Save. On Save it turns the last draft into an `EntityInput` and runs the same path as every other candidate: `next([candidate])`, then the collection step, then `POST /collections/{id}/items`. An editor is a candidate source, like a resolver or a dropped file, and the Add flow gains no code that knows what a marble is.

For a change, the product opens the editor from the thing's page with its bytes. Saving creates a new entity (bytes are content-addressed) and swaps it into the item, through a new `PUT /collections/{id}/items/{item}/entity`. The old entity stays, since others may hold it; an entity nothing holds is a garbage-collection question for later.

Agents don't use editors. They write bytes with `create_entity` and `add_items`, as they do now; the server's validation is the contract they meet. The editor is for people.

## Stills and covers

The server keeps `PUT /entities/{id}/preview` (owner only, PNG, 1 MB) and `DRAWN_COVERS`. What changes is who draws. `DRAWN_COVERS` becomes "the types whose registry entry says `still`", read from the registry at request time instead of a hard-coded set. And the drawing moves from `MarbleCover.tsx`, which imports the marble shader into the product bundle, to the renderer in still mode, so the product bundle carries no three.js at all. The product keeps a small `DrawnCover` component that knows only: this type can draw a still, I have no `preview_url`, so ask the frame for one, show it, and if I'm the owner, store it.

The still's background is clear. The share route lays a clear cover on the card's paper before serving it, so social sites don't fill it with black.

## Sets on the collection page

The collection page's view logic generalizes from "every item is a place, so offer Map" to "every item's type is one type with `set`, so offer that renderer's set view". The `View` enum stays (`list`, `grid`, `map`, `ranked`); a fifth value, `set`, means "the type's set renderer", and `map` becomes an alias of it for places so saved `default_view` values keep working. The split layout (renderer beside the list, sticky from 768 pixels, expandable) is already type-agnostic; it stops being named `map-*` in CSS.

The page passes `params.items` instead of building a FeatureCollection. The map renderer learns to read `items` whose bodies are Places, which is a few lines, and the GeoJSON path stays for a single GeoJSON entity. A `{ select: id }` from the frame scrolls the list to that item and opens it.

## The type gallery

`GALLERY_TYPES` and the models stay as they are; the gallery is the product's own scene, not a renderer. Two changes: the type card's action comes from the registry ("Make your first" when the type has an editor, "Save your first" when it has a resolver), and the hard-coded `kind === "marble"` branch goes.

## Replacing kind with type

Where "kind" means a thing's type:

- API: `GET /me/kinds` becomes `GET /me/types` with `{ types: [...] }`; the operation `getKinds` becomes `getTypes`. The old path answers for one release with the same body, then goes.
- Code: `KindCount` → `TypeCount`, `KindCard` → `TypeCard`, `KINDS` → `TYPES` (in `Gallery.tsx`), `hoveredKind` → `hoveredType`, the `kinds` prop → `types`, `galleryCounts(kinds)` → `galleryCounts(types)`. In `scene.ts` the comments and the `lit` option's docs say type; the `Entry.type` field already does.
- CSS: `.kind` (the small tracked label) → `.type-label`, `.kind.accent` → `.type-label.accent`, `.kind-filter` → `.type-filter`, `.kind-tag` → `.type-tag`, `.kind-card` → `.type-card`. One pass with the squircle rule updated.
- Copy: "3 kinds saved, 10 things in all. Faded kinds are ones you haven't saved yet. Click any kind to read about it." becomes "3 types saved, 10 things in all. Faded types are ones you haven't saved yet. Click any type to read about it." The Add composer's "this kind of file" becomes "this type of file". The collection page's "Follow the kind" (the default view option) becomes "Follow the layout".
- Plans 11 and 12 get a note that "kind" in their text reads as "type" from this plan on, rather than a rewrite.

Where "kind" means something else, it stays: `Collection.kind`, `CollectionKind`, `principal_kind`, `resource_kind`, `target_kind`. The marble generator's internal `baseKind` becomes `base`.

## What the marble special cases become

| Today | After |
|---|---|
| `MarbleMaker.tsx`, a React component in the Add composer | `renderers/src/marble.edit.js`, an editor on the render origin, opened by the composer's generic "Make" button |
| `AddFlow.saveMarble`, `marbleMode`, `make="marble"` prop, `/add?make=marble` | `AddFlow` opens any editor by media type: `/add?make=<media type>`, with the registry supplying label and verb |
| `MarbleCover.tsx` importing the shader into the product | `DrawnCover.tsx`, which asks any `still` renderer for a PNG |
| `storeMarbleCover` called from `AddFlow` after saving | `DrawnCover` stores on first view by the owner, for every `still` type |
| `DRAWN_COVERS = new Set([MARBLE_MEDIA_TYPE])` in `types.ts` | The server reads `still` from the registry |
| `CollectionPage` default view: `key === "palette" \|\| key === "marble"` | Grid when every item has a cover or a `still` type |
| `Gallery` card: `kind === "marble" ? "Make your first"` | "Make your first" when the registry has an editor |
| `marbleName` and `parseMarble` imported into `src/entities/store.ts` | Stay. Validation and naming are the server's job for every type with a schema, and the marble module is the first `src/entities/schemas/<type>.ts` |
| `app/lib/marble/scene.ts` in the product bundle | Moves to `renderers/src/marble/`; the product imports nothing from it |
| `/lab/marbles` | Stays as a lab page, loading the renderer in a frame like any other page would |

`app/lib/marble/params.ts` is the one module both sides share: the server validates with it, the renderer and editor draw with it. It moves to `shared/marble.ts`, with no DOM or Worker imports, and both bundles import it.

## Build order

1. **Registry and API.** Add `editor`, `set`, `still`, `label`, `verb` to `renderers.json`; add `GET /renderers`; make `DRAWN_COVERS` read the registry. Tests for the lookup chain with the new fields.
2. **Renderer contract.** `render.js` accepts `items` and `mode`, and forwards `still`, `select`, `resize`. `RenderFrame` gains `items`, `mode`, `onSelect`, `onStill`, and auto-height. Map reads `items`.
3. **Stills.** `DrawnCover` replaces `MarbleCover`; the marble renderer answers still mode; the share route composites clear covers on paper.
4. **Editors.** `EditorFrame` and the composer's generic Make button; `marble.edit.js`; `AddFlow` loses every marble line. `/add?make=` takes a media type.
5. **Sets.** The `set` view on the collection page; the marble renderer's tray; `select` from the frame.
6. **Change.** Open an editor from a thing's page; `PUT /collections/{id}/items/{item}/entity`.
7. **Kind to type.** The rename, in one commit, after the above so nothing is renamed twice.

Steps 1 to 4 remove the special cases; 5 and 6 add what the editor contract makes possible; 7 is independent and can go first if that's easier to review.

## Steelman: keep editors in the product

Editors in React, inside the product, would share its components, its theme tokens, and its focus and keyboard handling for free, and they'd never cross a frame boundary. Against that: every editor would ship in the product bundle (the marble maker alone brings three.js, 100 KB gzipped), each would need its own React code paths in the Add flow, and the render origin's isolation, which exists so user bytes and the code that reads them never run in the product's origin, would stop at the editor, which reads the bytes most closely. The frame is the right line, and the marble maker already lives mostly in a canvas where React gives nothing.

## Calibration

The renderer contract extension is small and additive; the recipe renderer keeps working unchanged. The editor contract is new but mirrors the renderer's shape, so a type's two scripts look alike. The riskiest step is 5, since the collection page's map code is the most tangled; doing it after 2 means `RenderFrame` already carries `items`, and the map change is subtraction.

## Reopens when

- A second type wants an editor (palettes are the obvious one), which will show whether the draft message carries enough.
- A renderer needs to write back from view mode (a checklist recipe, a map that reorders pins), which this plan keeps out of view mode on purpose.
- Someone wants an editor that isn't a frame, such as a native photo editor, which would need a different line.
