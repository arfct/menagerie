// Assembles the render origin's static files into render/public: the frame
// page, render.js and link.js, the registry, project renderers under /r/,
// and the vendored itty-bitty renderers under /r/ as well.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, "../render/public");
rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, "r"), { recursive: true });

cpSync(path.join(here, "scripts"), path.join(out, "r"), { recursive: true });
cpSync(path.join(here, "vendor/itty-bitty"), path.join(out, "r"), { recursive: true, filter: (src) => !/LICENSE$|ATTRIBUTION\.md$/.test(src) });
cpSync(path.join(here, "scripts/link.js"), path.join(out, "link.js"));
cpSync(path.join(here, "scripts/render.js"), path.join(out, "render.js"));
writeFileSync(path.join(out, "renderers.json"), readFileSync(path.join(here, "renderers.json")));

// MapLibre GL (ESM) and the Protomaps basemap style, served from the render
// origin so the frame's CSP stays first-party.
const maplibreDist = path.dirname(require.resolve("maplibre-gl/package.json")) + "/dist";
mkdirSync(path.join(out, "vendor"), { recursive: true });
for (const f of ["maplibre-gl.mjs", "maplibre-gl-shared.mjs", "maplibre-gl.css"]) {
  cpSync(path.join(maplibreDist, f), path.join(out, "vendor", f));
}
// MapLibre's worker, bundled with its shared chunk into one classic script.
// Inside the product's sandboxed frame the origin is opaque, and Chrome
// won't start a module worker there; scripts/map.js starts this one as a
// classic worker from a blob.
const { buildSync } = require("esbuild");
buildSync({ entryPoints: [path.join(maplibreDist, "maplibre-gl-worker.mjs")], bundle: true, format: "iife", minify: true, outfile: path.join(out, "vendor", "maplibre-gl-worker.cjs"), logLevel: "warning" });
// The marble renderer shares the product's generator and shader; it is
// bundled with three.js into one module so the frame loads nothing else.
buildSync({ entryPoints: [path.join(here, "src/marble.js")], bundle: true, format: "esm", minify: true, outfile: path.join(out, "r", "marble.js"), logLevel: "warning" });
const basemaps = require("@protomaps/basemaps");
for (const [name, flavor] of [["light", "light"], ["dark", "dark"]]) {
  const style = {
    version: 8,
    glyphs: "https://protomaps.github.io/basemaps-assets/fonts/{fontstack}/{range}.pbf",
    sprite: `https://protomaps.github.io/basemaps-assets/sprites/v4/${flavor}`,
    sources: { protomaps: { type: "vector", tiles: ["/tiles/{z}/{x}/{y}.mvt"], maxzoom: 15, attribution: '<a href="https://protomaps.com">Protomaps</a> © <a href="https://openstreetmap.org">OpenStreetMap</a>' } },
    layers: basemaps.layers("protomaps", basemaps.namedFlavor(flavor), { lang: "en" }),
  };
  writeFileSync(path.join(out, "vendor", `basemap-${name}.json`), JSON.stringify(style));
}
writeFileSync(
  path.join(out, "index.html"),
  `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Menagerie</title>
<style>html,body{margin:0;min-height:100%;background:#fafaf9;color:#1c1917}@media(prefers-color-scheme:dark){html,body{background:#0c0a09;color:#f5f5f4}}</style>
<body>
<script type="module" src="/render.js"></script>
`,
);
writeFileSync(path.join(out, "404.html"), "<!doctype html><meta charset=utf-8><title>Not found</title><p>Nothing here.");
console.log(`render origin assembled in ${path.relative(process.cwd(), out)}`);
