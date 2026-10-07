# Vendored renderers

Classic itty-bitty scripts (`docs/render/*.js` upstream), one directory per project, each with its LICENSE. `build.mjs` copies this tree to the render origin under `/r/`, so a script at `vendor/itty-bitty/color.js` is served at `/r/itty-bitty/color.js`; its entry in `renderers.json` names that path with `source: "itty-bitty"` and `trust: "frame"`, and the frame loads it by script tag and calls its `render()`. See `src/README.md`, Legacy itty-bitty scripts.

Empty today. The recipe renderer was here until plans/27 ported it to `src/recipe.js`.
