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
- `port.post(message)`: the way back. Messages: `{ rendered: true }`, `{ resize }`, `{ select: id }`, `{ more: true }`, `{ awake: true }` (keep the screen on while this thing is open), `{ draft: { body, title, subtype } }`, `{ reorder: [ids] }`, `{ image: Blob }`, `{ lookup: { class, q } }` (below).
- `params.from`, in `edit` with no `body` (plans/58): making a type made from things. `{ entity, credits? }`: the thing the person chose it from (`id`, `media_type`, `subtype`, `title`, its `body` when it has text, `aliases`, `preview_url`), and its credits when the type's catalog entry asks for them, as `GET /entities/{id}/credits` answers: `[{ role, characterName?, person: { name, sameAs, image? }, uncredited?, order, source }]`, `role` one of `actor`, `director`, `author`, `performer`, `composer`, `sameAs` a `wikidata:Q…` id or null.
- `update(params)` carries later state: a theme change, more items, a changed body. `unmount()` releases what `mount` took.
- `focus(id)`, optional, in `many` mode: the reader is pointing at that item in the list beside the view, so bring it into view and mark it; `null` lets go. The map centers on the pin, or on the middle of a route, without changing the zoom.

Build DOM with `el` from `./el.js`, which drops any `href` or `src` that isn't a web address, and add styles once with `ensureStyle(id, css)`, scoped under the module's root class (`.r-map`, `.r-marble`). Bytes become text nodes, attribute values, and numbers; a lint rule forbids `innerHTML` and its relatives here. A renderer that needs to run content belongs in `scripts/` with `trust: "frame"` in `renderers.json`.

## Types made from things, and lookup

A catalog entry (spec/catalog/types.json) may say its type is made from things of other types (plans/58, decision 5):

```json
"CastSheet": { "parent": "CreativeWork", "label": "Cast sheet", "from": { "classes": ["Movie", "TVSeries"], "with": ["credits"] } }
```

Exactly those two keys: `classes` are catalog types, and every thing whose type reaches one of them by `isA` offers "New <label>" in its context menu and on its page, when the registry gives the type a renderer with `edit`. Choosing it opens `/add?make=application/ld+json;<Type>&from=<thing id>`, which mounts that renderer in `edit` with no `body` and `params.from`; the platform runs the reads `with` names first (`credits` is the only one). The editor posts `draft`s as any new thing does. A new type built this way needs no Worker or app code: vocabulary terms, a catalog entry, a `TYPES` line, and this module.

An editor can ask for shared records by name (plans/58, decision 6). `port.post({ lookup: { class: "Person", q } })` asks; the host answers with `update({ ...params, lookup: { q, results: [{ name, sameAs, image, description }] } })`, from Wikidata's name search kept to the catalog's Wikidata classes for `class` (any catalog type that lists some: `Person`, `Movie`, `Book`). Under `defineRenderer`, `await port.lookup("Person", q)` does both and resolves with `results`; the harness hands the answer to the handle's `lookup(answer)`, or its `update(params)`, and never redraws for it, so what was typed stays. Write a chosen result into the draft as `{ "@type": "Person", "sameAs": "wikidata:Q…", "name": … }`; the shared record is made when the body is saved. `harness.d.ts` types the modes, the port, and the handle.

## One module, two hosts

A module in `src/` is written once and runs wherever the registry says: `trust: "page"` mounts it into a `div` in the product; `trust: "frame"` serves the same file from the render origin's `/r/` and mounts it into `document.body` of a sandboxed iframe, with `params.frame` true and `params.base` the render origin. Trust is a registry decision, not a module property, so a module never reaches past its host: no `document.body`, no `document.head` (only `ensureStyle`), no listeners on `window` or `document` (the lint rule). In development, `?trust=frame` on any product page runs every page-trusted renderer in the frame for the rest of the tab (`?trust=page` ends it); that is the check for a new module.

A frame-trusted entry answers `one` only, unless `scripts` names a page-trusted module for `edit` or `preview` (plans/42: a site is written in the page and drawn in the frame; the product mounts a `one` frame under the editor, fed the draft). Otherwise one iframe per grid tile is too much, so the product draws its own preview tile for those types, and a collection of them has no `many` view. A page-trusted module draws its own `preview` and `many`.

## In an app's web view

An app draws a type it has no view of its own for by loading the render origin's frame page, `<render origin>/`, at the top of a web view, and handing it the thing. `GET /renderers` gives the render origin with each script's address. `scripts/host.js` picks who the page talks to: its parent when it is framed, the app when it is at the top of a web view that offers the channel below, and itself in a plain browser tab. A framed page never uses the app's channel.

| | iOS | Android |
|---|---|---|
| Page to app | a `WKScriptMessageHandler` named `menagerieRender`; the body is an object | `WebViewCompat.addWebMessageListener` with the object name `MenagerieRender` and the render origin as its only allowed origin; the data is a JSON string |
| App to page | `evaluateJavaScript("window.menagerie.receive(<json>)")` | `evaluateJavascript("window.menagerie.receive(<json>)", null)` |

Add the handler or the listener before loading the page. Write `<json>` with a JSON encoder, never by joining strings. `receive` returns nothing, and exists only in an app.

**Page to app.** The messages the product's iframe gets, in the same shapes (`RendererMessage` in `index.d.ts`), one or more keys each:

- `{ ready: true }`: the page is listening. Answer every one with the params, and send nothing before it: a page that has to start over (a list given new params, or params that arrive while a renderer is loading) reloads itself and says `ready` again. Do not also send when the page finishes loading, as the share sheet's host does.
- `{ rendered: true }`, then `{ rendered: true, media_type }`: a drawing is up. Expect either or both. A failure to load the renderer says it too, with a line of text drawn in place of the thing.
- `{ resize: 915 }`: the drawing's height in CSS pixels (points, dp). In an app this is the drawing's own height and can go down; in a frame it is never less than the frame's.
- `{ awake: true }`: keep the screen on while this thing is showing, and let go when it leaves. A recipe posts it.
- `{ select: id }`, `{ open: id }`, `{ more: true }`, `{ heart }`, `{ reorder }`, `{ draft }`, `{ lookup }`, `{ from }`: from the renderers that post them. Ids are the product's; check that they look like one before using them. `{ image }` is a Blob and is not sent to an app.

**App to page.** The params the product's iframe gets, as one object, whole each time: `media_type` and `body` (or `items`) are required, then `subtype`, `title`, `mode` (`one`), `theme` (`light` or `dark`), `display` (`inline` when the app draws the title and the picture; absent means the whole page), `tokens` (below), and `preview` and `page` when the thing has them. Send it again with a new `theme` and `tokens` to change colors in place. `{ hello: true }` asks for another `ready`. One page draws one thing: for another, load the page again. `bytes` has no way in, so binary types (fonts) don't draw here.

**Height.** Give the web view its full width before it loads, and follow `resize`. Types that fill the box they are given (`text/html`, a map, a marble) need a height from the app, and following `resize` for `text/html` can creep up a pixel at a time.

### The product's colors

`tokens` is an object of the product's color tokens by the names `worker/app/app.css` gives them, for the theme being shown: `{ "--md-surface": "#121511", "--md-on-surface": "#e3e5db", "--md-primary": "#8fd2a8", … }`. The page sets them on its root, where its own background and text and the renderers' `var(--md-…)` read them, with `color-scheme` from `theme`. Send the whole set. `scripts/tokens.js` lists the names; a test keeps the list equal to `app.css`. Any other name is dropped, and so is any value that is not a hex color or `rgb()`/`rgba()` of plain numbers, so a value can carry no `url()` and no CSS. Without `tokens` the page looks as it does without them. Any host may send them; the product's own iframe does not yet.

### Many previews from one page

An app that lists things needs many small pictures, and a page load for each is slow. In batch mode (`renderers/scripts/batch.js`) the page loads once and draws previews one after another, each in a new box, with no reload. Only an app's page has it; window messages can't reach it.

| Direction | Message | Meaning |
| --- | --- | --- |
| App to page | `{batch: {hello: true}}` | Is there a batch mode? |
| Page to app | `{batch: {ready: 1}}` | Yes, and its version. A page from before it says nothing. |
| App to page | `{batch: {draw: id, size, params}}` | Draw this as a `preview` in a box `size` CSS pixels square (16 to 1024) at the top left. `params` needs `media_type` and a text `body`, and takes `subtype`, `theme` and `tokens`. |
| Page to app | `{batch: {drawn: id, png}}` | Done. `png` is base64, from a renderer that answers `image: true` (marbles). |
| Page to app | `{batch: {drawn: id}}` | Done, and on the page until the next `draw`: take a snapshot of the box. |
| Page to app | `{batch: {failed: id}}` | Not drawn: no preview, nothing to show, a picture that didn't load, or a type that isn't allowed here. |

The app sends one `draw` at a time and keeps the queue itself. A new `draw` replaces one that hasn't answered, whose answer then never comes, so the app needs a time limit. A script that never yields holds the whole page, so after a time limit the app should load a new one.

Everything drawn in a batch shares one page. An entry with `trust: "frame"`, or with a `source`, is refused, and an app must not send one.

`renderers.json` on the render origin has `versions`: for each script, a hash of the built file and of `batch.js`, written by `renderers/build.mjs`. An app keeps a picture until its script's version changes. The map from the API (`GET /renderers`) doesn't have it.

### What an app must refuse

`text/html` and `application/vnd.menagerie+json` hold documents that run their own script, in sandboxed frames inside the page. The page passes nothing from them to the app and, in an app, ignores window messages altogether. The app has to hold the rest:

- **iOS shows a message handler to every frame**, so a hostile document can call `menagerieRender` itself with any object. Act only on a message whose `frameInfo.isMainFrame` is true and whose `frameInfo.securityOrigin` is the render origin. From a document, it is false and the origin is empty.
- **Android's listener is not shown to those documents**, whose origin is opaque; check `isMainFrame` and `sourceOrigin` anyway. Do not use `addJavascriptInterface`: it shows its object to every frame and cannot say which one called.
- **Cancel every navigation of the main frame** but the first load and the page's own reload, and open a web address the person tapped in the browser. Links in a drawing aim at the top. On iOS the handler outlives a navigation, and `receive` would hand the next thing to whatever page is there. Open no new windows.
- **Give this web view nothing else**: no token, no cookies, no `menagerie` or `MenagerieHost` (the share sheet's channel, plans/16, which signs in, opens addresses, and dismisses), a store that is not the product's. No message here asks an app to do more than show, size, keep the screen on for, or open a thing by id; treat `draft`, `reorder`, and `heart` as requests to confirm against what the app is showing.

## The gallery page

`<render origin>/gallery` is the website's Gallery (plans/11, plans/46) with nothing around it, for an app that draws the rest itself. `build.mjs` bundles `worker/app/lib/gallery/scene.ts` from where it lives, with the models, and swaps `model-urls.ts` for its own table of addresses. Files are in `/gallery-files/` under names that change with their contents. `scripts/gallery-page.js` is the page's part; it asks no API for anything and does nothing outside an app.

It uses the channel above. The app answers every `{ ready: true }` with the whole of:

- `types`: `{ "book": { "title": "Books", "count": 3 } }`, by the keys in `worker/app/lib/gallery/types.ts`. A type left out, or with a count of 0, is drawn dimmed; with no types at all every one is lit.
- `theme` and `tokens`, as above.
- `origin`: `{ x, y }`, where the mark goes, in points from the view's center. It is read when the field is next laid out, so it does not move a field already up.
- `plainShadows`: true only in the iOS Simulator, whose WebGL has no depth comparison.

Send it again when something changes; the same params draw nothing. `{ away: true }` stops drawing and `{ away: false }` resumes it. The page also stops by itself 4 seconds after the last touch. It posts `{ rendered: true }` when the field is up, `{ select: key }` for a tap (`null` for the floor), and `{ failed: true }` when it can't draw: no WebGL, a model that didn't load, or a context lost more than three times.

Its Content-Security-Policy is its own (`render/src/index.ts`): no inline script or style, no framing, and `'wasm-unsafe-eval'`, which the models' decoder needs and the frame page is not given.

## Legacy itty-bitty scripts

A classic itty-bitty renderer (`docs/render/*.js` upstream) is not a module: it reads `window.params` and the global `el` as it loads, or defines a global `render()` for its page to call. Vendor it under `vendor/<project>/` (served at `/r/<project>/<name>.js`), give its entry `source: "<project>"` and `trust: "frame"`, and the frame loads it with a script tag and calls `render()`. It runs only in the frame. `vendor/` is empty today; the recipe renderer lived there until plans/27 ported it.

`index.js` lists the modules the product imports as lazy chunks; `build.mjs` bundles the same modules to `/r/<name>.js` on the render origin for frames and ephemeral links. `registry.js` is the lookup both sides and the API share. A renderer depends on nothing outside this package except `spec/`; what the product needs from a type (the marble's `marbleName`, `parseMarble`) it imports from here (`@menagerie/renderers/marble`), never the other way around.

A type that moves to JSON-LD (plans/43) keeps one renderer for both shapes: the registry lists it under `application/ld+json;<Class>` with `edit`, `label`, and `make`, and under its former media type without them, so old rows draw and the Add composer offers one maker. The reading of both shapes lives in a framework-free module beside the renderer (`palette/body.ts`, `prompt/body.ts`, `marble/params.ts`), exported as `@menagerie/renderers/palette`, `/prompt`, and `/marble`, so the Worker converts a former body on write with the reading the renderer draws with. An editor drafts the JSON-LD body with `subtype` set.
