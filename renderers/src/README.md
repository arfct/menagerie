# Renderers

One module per type, in `src/`, drawing a thing in four modes (plans/13). Each is an ES module with one default export:

```js
export default function mount(host, params, port) {
  // draw into host; return a handle
  return { update(params) {}, unmount() {} };
}
```

- `host`: the element to draw into. In the product, a `div` it owns; in the render origin's frame, `document.body`.
- `params`: `media_type`, `subtype`, `title`, `theme` (`light` or `dark`), `mode`, `base` (the render origin, where `/vendor` assets live), and then `body` (modes `one`, `preview`, and `edit`) or `items` and `next` (mode `many`). `edit` with no `body` means making a new thing. `preview` with `image: true` asks for a PNG back. `readonly` means the viewer may change nothing. `frame` is true inside the render origin's frame.
- `port.post(message)`: the way back. Messages: `{ rendered: true }`, `{ resize }`, `{ select: id }`, `{ more: true }`, `{ draft: { body, title, subtype } }`, `{ reorder: [ids] }`, `{ image: Blob }`.
- `update(params)` carries later state: a theme change, more items, a changed body. `unmount()` releases what `mount` took.
- `focus(id)`, optional, in `many` mode: the reader is pointing at that item in the list beside the view, so bring it into view and mark it; `null` lets go. The map centers on the pin without changing the zoom.

Build DOM with `el` from `./el.js`, which drops any `href` or `src` that isn't a web address, and add styles once with `ensureStyle(id, css)`, scoped under the module's root class (`.r-map`, `.r-marble`). Bytes become text nodes, attribute values, and numbers; a lint rule forbids `innerHTML` and its relatives here. A renderer that needs to run content belongs in `scripts/` with `trust: "frame"` in `renderers.json`.

`index.js` lists the modules the product imports as lazy chunks; `build.mjs` bundles the same modules to `/r/<name>.js` on the render origin for frames and ephemeral links. `registry.js` is the lookup both sides and the API share.
