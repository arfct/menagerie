// Assembles the render origin's static files into render/public: the frame
// page, render.js and link.js, the registry, the module renderers from src/
// bundled under /r/ (each with what it imports, so the frame loads nothing
// else), the frame-only scripts, and the vendored itty-bitty renderers.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, "../render/public");
rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, "r"), { recursive: true });

cpSync(path.join(here, "scripts"), path.join(out, "r"), { recursive: true, filter: (src) => !/(render|host|tokens|batch|gallery|gallery-page)\.js$|link\.d\.ts$/.test(src) });
// Classic itty-bitty scripts, when any are vendored (src/README.md, Legacy itty-bitty scripts).
if (existsSync(path.join(here, "vendor"))) cpSync(path.join(here, "vendor"), path.join(out, "r"), { recursive: true, filter: (src) => !/LICENSE$|ATTRIBUTION\.md$|README\.md$/.test(src) });
cpSync(path.join(here, "scripts/link.js"), path.join(out, "link.js"));
const { build, buildSync } = require("esbuild");
buildSync({ entryPoints: [path.join(here, "scripts/render.js")], bundle: true, format: "esm", minify: true, outfile: path.join(out, "render.js"), logLevel: "warning" });
const modules = readdirSync(path.join(here, "src")).filter((f) => /^[a-z]+(-[a-z]+)*\.js$/.test(f) && !/^(el|index|registry|pin-icons)\.js$/.test(f));
buildSync({ entryPoints: modules.map((f) => path.join(here, "src", f)), bundle: true, format: "esm", minify: true, outdir: path.join(out, "r"), logLevel: "warning" });

// The registry, with a version for each script: a hash of the script as it is
// served and of the page's batch mode, which together decide how a preview
// looks. An app keeps the pictures it drew until this changes.
const registry = JSON.parse(readFileSync(path.join(here, "renderers.json"), "utf8"));
const batch = readFileSync(path.join(here, "scripts/batch.js"));
const scripts = new Set(Object.values(registry.renderers).flatMap((e) => [e.script, ...Object.values(e.scripts ?? {})]));
const versions = Object.fromEntries([...scripts].sort().map((script) => [script, createHash("sha256").update(readFileSync(path.join(out, script))).update(batch).digest("hex").slice(0, 12)]));
writeFileSync(path.join(out, "renderers.json"), JSON.stringify({ ...registry, versions }, null, 2));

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
buildSync({ entryPoints: [path.join(maplibreDist, "maplibre-gl-worker.mjs")], bundle: true, format: "iife", minify: true, outfile: path.join(out, "vendor", "maplibre-gl-worker.cjs"), logLevel: "warning" });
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
<style>html,body{margin:0;min-height:100%;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--md-surface,#fafaf9);color:var(--md-on-surface,#1c1917)}@media(prefers-color-scheme:dark){html,body{background:var(--md-surface,#0c0a09);color:var(--md-on-surface,#f5f5f4)}}:where(html[data-tokens]) a{color:var(--md-primary)}</style>
<body>
<script type="module" src="/render.js"></script>
`,
);

// The gallery page (src/README.md, The gallery page): the website's scene and
// models from worker/app/lib/gallery, each file under a name that changes with
// its contents, so an app that has them needs nothing more from the network.
const scene = path.resolve(here, "../worker/app/lib/gallery");
const pageDir = path.join(out, "gallery-files");
mkdirSync(pageDir);
const put = (name, ext, bytes) => {
  const file = `${name}-${createHash("sha256").update(bytes).digest("hex").slice(0, 12)}.${ext}`;
  writeFileSync(path.join(pageDir, file), bytes);
  return `/gallery-files/${file}`;
};
const drawn = [...readFileSync(path.join(scene, "types.ts"), "utf8").matchAll(/\{ key: "(\w+)", label/g)].map((m) => m[1]);
const modelUrls = Object.fromEntries(drawn.map((key) => [key, put(key, "glb", readFileSync(path.join(scene, "models", `${key}.glb`)))]));
const bundled = await build({
  entryPoints: [path.join(here, "scripts/gallery.js")], bundle: true, format: "esm", minify: true, write: false, logLevel: "warning",
  plugins: [{ name: "model-urls", setup: (b) => b.onLoad({ filter: /[\\/]gallery[\\/]model-urls\.ts$/ }, () => ({ contents: `export const MODEL_URLS = ${JSON.stringify(modelUrls)};` })) }],
});
const galleryScript = put("page", "js", bundled.outputFiles[0].contents);
const galleryStyle = put("page", "css", "html,body,#field{position:fixed;inset:0;margin:0;overflow:hidden;overscroll-behavior:none;touch-action:none;background:var(--md-surface,transparent);-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}canvas{display:block}");
writeFileSync(
  path.join(out, "gallery.html"),
  `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>Menagerie gallery</title>
<link rel="stylesheet" href="${galleryStyle}">
${Object.values(modelUrls).map((url) => `<link rel="preload" as="fetch" crossorigin href="${url}">`).join("\n")}
<body>
<div id="field"></div>
<script type="module" src="${galleryScript}"></script>
`,
);
writeFileSync(path.join(out, "404.html"), "<!doctype html><meta charset=utf-8><title>Not found</title><p>Nothing here.");
console.log(`render origin assembled in ${path.relative(process.cwd(), out)}`);
