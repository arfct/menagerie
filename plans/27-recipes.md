# Recipes: the itty-bitty renderer as a module

_Plan 27. 2026-10-07. Decided and built 2026-10-07. Takes up what [13](13-editors-and-renderers.md) deferred: "the vendored recipe renderer stays [in the frame] until it takes the module shape." Siblings: [02](02-technical.md) (the render origin), [18](18-type-catalog.md) (Recipe in the catalog), [25](25-marks.md) (Made, Want to make)._

## Summary

Menagerie's recipe renderer is [itty-bitty](https://github.com/arfct/itty-bitty)'s `docs/render/recipe.js`, copied unchanged into `renderers/vendor/itty-bitty/` and served from the render origin as a frame-trusted script. Plan 13 said it "loaded without edits". It did not, and does not: itty-bitty's `recipe.html` calls `render()` after the `message` event, and nothing in Menagerie's `scripts/render.js` does, since the script has no default export. A recipe opened in the product today is an empty frame. (Checked in a browser 2026-10-07; the vendored file matches upstream `main` byte for byte, so this is not drift.) Also, local development could not show the frame at all: the render origin's `frame-ancestors` names only the production origins unless `render/.dev.vars` is copied from its example, and the README did not say so.

This plan brings the renderer in properly, in two parts. First, the frame learns to run a classic itty-bitty script as its own page would (load it by script tag, call `render()`), so the vendored recipe draws today and any other itty-bitty renderer can be dropped in the same way; that is built. Second, a page-trusted module at `renderers/src/recipe.js` that keeps what itty-bitty's renderer does well (ingredient parsing with fractions and emoji, ingredient-to-step highlighting, timers, the hero image, print) and drops what belongs to itty-bitty the site (share links, QR codes, the watch layout, wake lock, the beep videos). It draws in all four modes, speaks the module contract, and is the worked example of a module that runs in the page or, flipped by one registry line, in the frame.

## Why a module and not only the fix

The frame fix makes the frame show a recipe. On its own it would still leave recipes behind every other first-party type:

- **No preview.** The grid, the share card, and the list row show the frame's loading state or a generic tile; the card renderer handles Recipe only by falling through to `application/ld+json`. The catalog already names `recipeYield` and `totalTime` as the card fields, so a preview has what it needs.
- **No many.** A collection of recipes has no view of its own; plan 13 names "a grid of recipe cards" as the natural one.
- **A frame per recipe.** Every open recipe is a cross-origin iframe with a postMessage handshake, a ResizeObserver, and a reload on every param change. The renderer runs no content, only JSON-LD it parses itself, so it has no reason to be in the frame; plan 13's rule is "page trust only for `renderers/src`", and the recipe renderer qualifies the moment it stops using `innerHTML`.
- **Two helpers, two styles.** The script carries its own `m()` DOM helper and a 900-line stylesheet written for a standalone page with its own light and dark palette, not the product's `[data-theme]` and tokens.

itty-bitty keeps its renderer; Menagerie stops vendoring it. The two serve different pages and will drift; the ephemeral link format in `scripts/link.js` is the piece that has to stay compatible, and it is untouched here.

## What carries over

From `recipe.js` (743 lines), the parts worth keeping, each as a plain function with no DOM:

| Piece | Lines (upstream) | Keep |
|---|---|---|
| `FRACTION_MAP` and `replace` | 3-27 | yes: `1/2` to `½` in quantities and steps |
| `ignoredTerms`, `emojiMap`, `replacements` | 32-186 | yes: the emoji picked for an ingredient, the terms skipped when matching |
| `getStringProperty` | 243 | yes: schema.org strings that may be arrays or `{ "@value" }` |
| `formatTime` | 292 | yes: ISO 8601 durations as "15 min", "1 h 30 min" |
| `ingredientMatch`, `ingredientEl` | 327-343 | yes, rebuilt with `el` (it uses `innerHTML` for the highlighted name) |
| `highlightTerms`, `highlightTimes` | 345-360 | yes, returning arrays of nodes and strings instead of HTML |
| `markIngredient`, `highlightStep`, the hover and click listeners | 188-240, 310-325 | yes, scoped to the host instead of `window`, as the inline ticking plan 13 §Inline edits names |
| `startTimer`, `dismissTimer` | 362-413 | yes, without the sound (see below) |
| `render` | 431-704 | the layout, rebuilt with `el`; this is where the `innerHTML` icons and description live |
| `faviconForTitle` | 421 | yes, for the emoji in the preview tile when there is no image |

Dropped: `share` (itty-bitty's link), the QR code (commented out upstream already), `keepAwake` (an AudioContext trick; the product can ask for `navigator.wakeLock` in `one` mode on a user gesture if wanted later), `playSound` and the two `.mp4` files (a timer ending can flash the step instead), `isWatch`, the `<base target=_blank>` the script injects into `document.head`, and the `window.startTimer` global.

`recipe.css` (905 lines) is reduced to what the module's root class needs, scoped under `.r-recipe`, with colors from the product's tokens and `[data-theme]` as the other modules do. Print rules stay, since cooking from paper is the one case itty-bitty designed for. The eighteen icon SVGs under `recipe/` become the product's icons where there is a match (servings, timer, info, print) and inline `el("svg")` otherwise; none are loaded by URL.

## The body

The body is JSON-LD, the cleaned Recipe that `worker/src/resolvers/recipes.ts` writes: `name`, `image` (one URL), `description`, `recipeYield`, `totalTime` or `prepTime` and `cookTime`, `recipeIngredient` (strings), `recipeInstructions` (strings, sections flattened), `url`, `author`. The module parses leniently as the script does, taking a `@graph` or array and finding the Recipe, since a body pasted by hand or written by an agent may be the page's whole JSON-LD.

## Modes

- **one**: the hero image, the title, yield and time, the ingredient list, the numbered steps with ingredient terms highlighted and times tappable to start a timer. Hovering or tapping an ingredient highlights it in the steps and back. Ticking an ingredient is local state unless the viewer may edit (below).
- **preview**: the image cover, or the title and the emoji on a plain tile when there is none; one line of yield and time. No handlers. Matches `card.js`'s preview shape so the grid stays uniform.
- **many**: a grid of recipe cards (image, title, yield, time), each posting `select` with its id, `more` at the end, `focus(id)` scrolls to and marks the card. The registry's `many.label` is "Recipes", no icon, the same as a collection's grid, so a recipe collection gains nothing until the cards are good; this is the mode to cut if the plan needs to shrink.
- **edit**: not in this plan. A recipe comes from a URL (the resolver) or pasted JSON-LD; writing one by hand is a form the catalog could generate for any type, which is a plan of its own.

**Ticked ingredients.** Plan 13 names "ticking off a recipe's ingredients" as the example of an inline edit. Ticks are a reader's state while cooking, not a change to the recipe; writing them to the body would change the thing for everyone who shares it (recipes are `global_override`, one row per identity). So ticks stay in the module (and in `sessionStorage` under the entity id, so a reload mid-cook keeps them) and the module does not post `draft`. Nothing in the registry marks it `inline`.

## Registry

```json
"application/ld+json;Recipe": {
  "script": "/r/recipe.js",
  "modes": ["one", "many", "preview"],
  "many": { "label": "Recipes" }
}
```

`style`, `source`, and `trust` go from the recipe entry. `index.js` adds `"/r/recipe.js": () => import("./recipe.js")`. The vendored copy under `renderers/vendor/itty-bitty/` is deleted; the directory, its `build.mjs` copy step, and the frame's `source` path stay for the next itty-bitty script (below). The attribution moves to a comment at the top of `recipe.js` (MIT, © 2018 Nicholas Jitkoff, from arfct/itty-bitty `docs/render/recipe.js`) and to the README's existing credit.

## One module, two hosts

The point of porting, beyond recipes: a module in `src/` should run wherever the registry puts it. `trust` is a registry decision, not a module property. The recipe module is page-trusted, and it is also the worked example of how an untrusted one is framed, since the frame serves the same file from `/r/recipe.js`. Three things make that real, all built on this branch (2026-10-07) ahead of the port:

- **The frame and the page share `el`.** `scripts/render.js` had its own copy; it now imports `src/el.js` (so a module's links and images are filtered the same way in both hosts) and adds `el.trust` for frame scripts only.
- **The lint rule says what "either host" means.** Beyond `innerHTML`, a `src/` module may not touch `document.body`, `document.head` (only `ensureStyle`), or add listeners on `window` or `document`. A module that passes lint draws only into its host and can be flipped to `trust: "frame"` by editing one line of the registry.
- **`?trust=frame` in development.** On any product page, every page-trusted renderer runs in the frame for the rest of the tab (`?trust=page` ends it). That is how a new module is checked in both hosts; previews and the editor stay in the page since the frame answers neither.

And one rule the registry now states: a frame-trusted entry answers `one` only. One iframe per grid tile is too much; the product draws its own tile for those types, and a collection of them has no `many` view.

**The legacy path stays, and now works.** A classic itty-bitty script has no default export; its top-level `render()` is a global only when it loads by script tag, and `import()` makes it module-scoped, which is the whole reason the vendored recipe never drew. The registry's `source` field (already on the recipe entry, naming where it came from) now tells the frame to load the script classically and call `render()`. So any `docs/render/*.js` from itty-bitty drops into `vendor/` and runs in the frame unchanged, which is the compatibility worth keeping even after recipe leaves `vendor/`. The other direction, itty-bitty's render page learning the module shape, is written up as itty-bitty's `plans/01-module-renderers.md` for its later upgrade; nothing there is built.

## Local development

`render/.dev.vars.example` already carries `FRAME_ANCESTORS=http://localhost:5173`; the README's develop section did not say to copy it, so a fresh checkout showed every frame-trusted renderer (HTML sites, ephemeral-link lists, and this one) as a refused embed. The README line is added on this branch, 2026-10-07. Independent of the recipe work.

## Steps

1. The README line for `render/.dev.vars`; the shared `el`, the lint rule, `?trust=frame`, and the frame's classic-script path for `source` entries. (Done; the vendored recipe draws in the frame from this step.)
2. `renderers/src/recipe.js`: the parsing and formatting functions, ported with tests in `renderers/tests/recipe.test.mjs` (fractions, durations, ingredient split, term matching against the upstream examples; `node --test` runs without a DOM, so these are the pure parts). The lint rule for `innerHTML` already covers `src/`.
3. The `one` mode and its styles; the registry entry switches to the module; the vendored copy is deleted (`vendor/` and the `source` path stay for the next itty-bitty script). Open a recipe in the browser, with `?trust=frame`, and in an ephemeral link (`scripts/link.js` plus the render origin serve the same module from `/r/recipe.js`, so the link path is checked for free).
4. `preview`, and the grid, the share card, and the list row show it.
5. `many`, with `select`, `more`, and `focus`.
6. Timers: start from a time in a step, show the countdown on the step, flash when done.

Each step is one commit; 2 and 3 are the plan's substance, 4 to 6 can follow as their own PRs.

## Open questions

- **Nutrition.** Shown when present (settled below).
- **Scaling.** "Make 2×" is the most asked-for recipe feature and the ingredient parser already splits quantity from name. It changes the ticked-ingredients answer (scaled quantities are per reader, too) and belongs with ticks if either is done. Not in this plan.
- **Original link.** The script hides "Open original" behind a comment. The product shows the thing's `url` in the item header already; the renderer need not repeat it.

## Not in this plan

Editing or writing recipes; scaling; importing from sites without JSON-LD (the resolver's "microdata and heuristics are not implemented" note, and itty-bitty's `recipe.py` over `recipe_scrapers`, which would be a Worker-side resolver change, not a renderer one); the bookmarklet (`docs/extractrecipe.js`), whose job the extension does.

## What the build settled

- **All six steps landed on one branch**, with `many` and the timers included; the pure parts (`fractions`, `duration`, `splitIngredient`, `terms`, `flattenSteps`, `sentences`, `pieces`, `minutesOf`, `parse`) are exported and tested under `node --test` with no DOM.
- **`display` joins the params**: `inline` (the product's item view, which has the title and the picture already) or `full` (an ephemeral link, the frame opened as a page). The product always says `inline`; the frame says `full` when it is the top window. Inline, the recipe skips its hero and heading and starts at the meta line; full, it is the page, with a 40vh hero and a large title. Any renderer may read it; the recipe is the first.
- **The product gives every `one` renderer a fixed box** (320 to 420 px, `overflow: hidden`), which is right for a map or a marble and wrong for a page to cook from. The module first scrolled inside its box; plan 28's harness now reports the drawing's height and the page grows the box to it, so the recipe lays out at its full length.
- **Timers read compound times**: "1 hour 30 minutes" is one 90-minute timer, not two; a range such as "2 to 3 minutes" takes its longer end.
- **Ticks are per reader and per tab**, keyed by the recipe's title in `sessionStorage`; the module never posts `draft`.
- **The frame page gets a system font**, so a module forced into the frame with `?trust=frame` reads the same as in the page. The frame has no product tokens, so a module must not depend on them for legibility; the recipe uses `rgba(127,127,127,…)` tints that work on either background, as `card.js` does.
- **Nutrition shows** when the body has `nutrition.calories`, as "320 cal" beside the time. Cheap, and itty-bitty's renderer did it too.
- The entity's `url` shows as its hostname in the meta line (a `target="_top"` link), since the module runs in a frame sometimes and the product's own header is not there.
- **The page to cook from looks like itty-bitty's** (`docs/render/recipe.css`): no rules between ingredient lines, quantities and step numbers in itty-bitty's red, the section names in red capitals, the ingredient words bold rather than underlined, timers as bold text with the clock rather than grey pills, and a light tint on the line under the pointer. The red and the highlight yellow are the recipe's own, with dark-page values from itty-bitty, chosen by `isDark` so they follow the product's theme rather than only the system's.
- **Steps are split into sentences, on by default** (2026-12-26). itty-bitty's renderer splits every step; the port split only a recipe written as one long paragraph. Now the first sentence of a step carries its number, each later one a dot, and each is ticked on its own. The checklist button beside "Steps" shows the steps as paragraphs instead, where a click ticks the whole step. It appears only when a step has more than one sentence, and the choice is kept in `localStorage` for every recipe in that browser. The body is not changed. Both forms are one drawing under a class, so switching keeps running timers and ticks. A recipe written as one long paragraph still becomes numbered steps in either form.
- **A recipe keeps the screen on while its page is open** (2026-12-26), which this plan had dropped. The module posts `awake` in `one` mode and the host decides: the website holds a `navigator.wakeLock` from the item's page and dialog (`worker/app/lib/awake.ts`), asking again when the page shows and at a tap if the browser refused; the iOS app turns off the idle timer while the drawing is on screen. A recipe drawn in a collection's stack does not hold it, and neither does an ephemeral link on the render origin.
- **Section names survive the import** (2026-12-26). `cleanRecipe` flattened every `HowToSection` to its steps, so "Batter" and "Cook" were lost before the module could draw them. A named section is now stored as a `HowToSection` with plain-string steps; an unnamed one is still flattened. Recipes saved before this have no names to show until they are imported again.
