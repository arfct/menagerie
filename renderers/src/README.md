# Renderers

One module per type, in `src/`, drawing a thing in four modes (plans/13). Each is an ES module whose default export comes from `defineRenderer` (plans/28):

```js
import { defineRenderer } from "./harness.js";
export default defineRenderer({
  style: ["recipe", CSS],
  one(host, params, port) { /* draw into host */ return () => cleanup; },
  preview(host, params, port) {},
  many(host, params, port) { return { dispose, focus(id) {} }; },
  edit(host, params, port) {},
});
```

A mode function draws into `host` and returns nothing, a function to call before the next drawing, or `{ dispose, focus, update }`; it may return a promise of any of those when the drawing is async. The harness picks the mode (a missing one falls back to `one`), tears the last drawing down before the next, posts `rendered` when a drawing is up, posts `resize` with the drawing's height in `one` and `edit` so the product's box can fit it, and in `readonly` hands the module a port that drops `draft` and `reorder`. A handle with `update(params)` keeps its drawing across later params in the same mode (the map swaps data and style rather than rebuild); otherwise the harness draws again. The underlying contract, which `defineRenderer` returns, is:

```js
export default function mount(host, params, port) {
  // draw into host; return a handle
  return { update(params) {}, unmount() {}, focus(id) {} };
}
```

- `host`: the element to draw into. In the product, a `div` it owns; in the render origin's frame, `document.body`.
- `params`: `media_type`, `subtype`, `title`, `theme` (`light` or `dark`), `mode`, `base` (the render origin, where `/vendor` assets live), and then `body` (modes `one`, `preview`, and `edit`) or `items` and `next` (mode `many`). `edit` with no `body` means making a new thing. A thing whose media type is binary (fonts, images other than SVG, audio, video, archives, PDF, FIT) arrives as `bytes`, an `ArrayBuffer`, in place of `body` (plans/42); every other type, `application/toml` and `application/yaml` included, arrives as text. `preview` with `image: true` asks for a PNG back. `readonly` means the viewer may change nothing. `frame` is true inside the render origin's frame. `display` says where the drawing sits: `inline`, a box on a page that already has the thing's title and chrome (the product's item view, where a renderer skips its own hero and heading and keeps to the content), or `full`, the whole page (an ephemeral link, a standalone frame), which is what absent means. `preview` (modes `one` and `preview`, and on each of `items`) is the picture the product keeps for the thing: `url`, sized for a card, and `hash`, a ThumbHash to draw until it loads and in its place if it fails; prefer it to an image the body names, and load outside images with `referrerpolicy="no-referrer"` (plans/29). `page` (modes `one` and `preview`) is the thing's canonical page as the product keeps it (plans/38, plans/42): `url`, `domain`, `site_name`, the `rating` and `rating_count` the site gives, and `embeddable`, whether the page's own headers let it be framed (null when not read); a renderer offers the live page only when that is true, only on a click, and never inside the render origin's frame.
- `port.post(message)`: the way back. Messages: `{ rendered: true }`, `{ resize }`, `{ select: id }`, `{ more: true }`, `{ draft: { body, title, subtype } }`, `{ reorder: [ids] }`, `{ image: Blob }`.
- `update(params)` carries later state: a theme change, more items, a changed body. `unmount()` releases what `mount` took.
- `focus(id)`, optional, in `many` mode: the reader is pointing at that item in the list beside the view, so bring it into view and mark it; `null` lets go. The map centers on the pin, or on the middle of a route, without changing the zoom.

Build DOM with `el` from `./el.js`, which drops any `href` or `src` that isn't a web address, and add styles once with `ensureStyle(id, css)`, scoped under the module's root class (`.r-map`, `.r-marble`). Bytes become text nodes, attribute values, and numbers; a lint rule forbids `innerHTML` and its relatives here. A renderer that needs to run content belongs in `scripts/` with `trust: "frame"` in `renderers.json`.

## One module, two hosts

A module in `src/` is written once and runs wherever the registry says: `trust: "page"` mounts it into a `div` in the product; `trust: "frame"` serves the same file from the render origin's `/r/` and mounts it into `document.body` of a sandboxed iframe, with `params.frame` true and `params.base` the render origin. Trust is a registry decision, not a module property, so a module never reaches past its host: no `document.body`, no `document.head` (only `ensureStyle`), no listeners on `window` or `document` (the lint rule). In development, `?trust=frame` on any product page runs every page-trusted renderer in the frame for the rest of the tab (`?trust=page` ends it); that is the check for a new module.

A frame-trusted entry answers `one` only, unless `scripts` names a page-trusted module for `edit` or `preview` (plans/42: a site is written in the page and drawn in the frame; the product mounts a `one` frame under the editor, fed the draft). Otherwise one iframe per grid tile is too much, so the product draws its own preview tile for those types, and a collection of them has no `many` view. A page-trusted module draws its own `preview` and `many`.

## Legacy itty-bitty scripts

A classic itty-bitty renderer (`docs/render/*.js` upstream) is not a module: it reads `window.params` and the global `el` as it loads, or defines a global `render()` for its page to call. Vendor it under `vendor/<project>/` (served at `/r/<project>/<name>.js`), give its entry `source: "<project>"` and `trust: "frame"`, and the frame loads it with a script tag and calls `render()`. It runs only in the frame. `vendor/` is empty today; the recipe renderer lived there until plans/27 ported it.

`index.js` lists the modules the product imports as lazy chunks; `build.mjs` bundles the same modules to `/r/<name>.js` on the render origin for frames and ephemeral links. `registry.js` is the lookup both sides and the API share. A renderer depends on nothing outside this package except `spec/`; what the product needs from a type (the marble's `marbleName`, `parseMarble`) it imports from here (`@menagerie/renderers/marble`), never the other way around.

A type that moves to JSON-LD (plans/43) keeps one renderer for both shapes: the registry lists it under `application/ld+json;<Class>` with `edit`, `label`, and `make`, and under its former media type without them, so old rows draw and the Add composer offers one maker. The reading of both shapes lives in a framework-free module beside the renderer (`palette/body.ts`, `prompt/body.ts`, `marble/params.ts`), exported as `@menagerie/renderers/palette`, `/prompt`, and `/marble`, so the Worker converts a former body on write with the reading the renderer draws with. An editor drafts the JSON-LD body with `subtype` set.
