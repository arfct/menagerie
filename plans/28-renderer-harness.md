# The renderer harness

_Plan 28. 2026-10-07. Decided and built 2026-10-07. Follows [13](13-editors-and-renderers.md) (the module contract) and [27](27-recipes.md) (one module, two hosts). What reading the marble renderer taught about the contract, and the changes that followed._

## Summary

With six module renderers written against the plan 13 contract, the same code was in every one: a `draw(p)` that picks the mode, disposes what the last drawing made, draws, and returns `{ update: draw, unmount }`. Each got some of it wrong in its own way. Four of the six (text, json, card, colors) never posted `rendered`, so the product's loading state never cleared for a note or a palette. Marble posted it per mode and skipped it when a tray was empty or a preview failed to parse. Only the frame forwarded a drawing's height; in the page every `one` renderer sat in a fixed box, which recipe worked around by scrolling inside it. And the marble renderer imported its scene and parameters from `worker/app/lib/marble/`, so the renderer package depended on the product it was supposed to be independent of, and the frame's bundle carried 750 lines of product code.

This plan moves the repeated part into one place, `renderers/src/harness.js`, and turns the dependency around.

## Decisions

- **`defineRenderer({ style, one, preview, many, edit })` is how a module is written.** A mode function draws into the host and returns nothing, a disposer, or a handle `{ dispose, focus, update }`, possibly as a promise. The harness owns mode dispatch (a missing mode falls back to `one`), cleanup before the next drawing, `rendered` after each drawing settles, `resize` for `one` and `edit`, a readonly port that drops `draft` and `reorder`, and the stale-async guard (a preview still that resolves after the next `update` is thrown away, not drawn). The plan 13 `mount(host, params, port)` contract is unchanged underneath; `defineRenderer` returns one, so the frame, the product, and any host that speaks plan 13 see no difference.
- **A handle may keep its drawing.** When a mode function returns `update(params)`, the harness calls it for later params in the same mode instead of redrawing. The map does this: a theme change swaps the style and a data change swaps the pins, and the WebGL context stays. Everything else redraws, which is cheap for DOM.
- **The page honors `resize`.** `PageRenderer` grows its box to what the renderer reports, never below the height it was given, so a map or a marble keeps its box and a recipe or a long note gets its length. The frame already did this when told `height: "auto"`. The harness posts one measurement at once and watches for changes with `ResizeObserver`; the first post matters because a background tab may never deliver the observer's callback.
- **`renderers/` depends on nothing outside itself except `spec/`.** `worker/app/lib/marble/{params,scene}.ts` move to `renderers/src/marble/`, exported as `@menagerie/renderers/marble` and `marble-scene`; the product's three importers (the entity store, the type registry, the lab page) and the test import from there. The worker's tsconfig includes the directory so `tsc -b` sees the TypeScript it imports.
- **Modes return their own cleanup.** Marble's three closure variables (`scene`, `trayScene`, `objectUrl`) that every mode had to null out are gone; each mode returns a function that disposes what it made, and the harness calls it. Nothing is shared between modes.

## What the build settled

- Every module (text, json, card, colors, map, marble, recipe) is on the harness; each lost its dispatcher and cleanup and is shorter. Behavior checked in the browser for all seven paths: text, recipe (one, preview, many, inline and full), marble (edit, preview, one), map (one, and a theme `update` that kept the canvas), and recipe forced into the frame with `?trust=frame`.
- The map posts `rendered` itself once its style has loaded, after the harness has posted it on return; both reach the product and the second is harmless. Letting the map return a promise that resolves on `style.load` would make the harness's post the right one; left as is.
- The item view's recipe box grows from 360 to the recipe's height, so the scroll-inside-the-box rule from plan 27 is gone from the recipe's CSS. The open question there (should `one` renderers ask for their height) is closed: they do, through the harness.
- `host.scrollHeight` reads 0 for the recipe's root in Chrome (the box above it clips); `getBoundingClientRect().height` is what the harness measures.

## Not in this plan

Tokens in `params` so a module draws with the product's colors inside the frame; the frame's `render.js` becoming a harness consumer itself (it still speaks `mount` directly, which is fine since `defineRenderer` returns one); a `many` contract for frame-trusted entries.
