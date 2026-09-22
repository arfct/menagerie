// Assembles the render origin's static files into render/public: the frame
// page, render.js and link.js, the registry, project renderers under /r/,
// and the vendored itty-bitty renderers under /r/ as well.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, "../render/public");
rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, "r"), { recursive: true });

cpSync(path.join(here, "scripts"), path.join(out, "r"), { recursive: true });
cpSync(path.join(here, "vendor/itty-bitty"), path.join(out, "r"), { recursive: true, filter: (src) => !/LICENSE$|ATTRIBUTION\.md$/.test(src) });
cpSync(path.join(here, "scripts/link.js"), path.join(out, "link.js"));
cpSync(path.join(here, "scripts/render.js"), path.join(out, "render.js"));
writeFileSync(path.join(out, "renderers.json"), readFileSync(path.join(here, "renderers.json")));
writeFileSync(
  path.join(out, "index.html"),
  `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Collections</title>
<style>html,body{margin:0;min-height:100%;background:#fafaf9;color:#1c1917}@media(prefers-color-scheme:dark){html,body{background:#0c0a09;color:#f5f5f4}}</style>
<body>
<script type="module" src="/render.js"></script>
`,
);
writeFileSync(path.join(out, "404.html"), "<!doctype html><meta charset=utf-8><title>Not found</title><p>Nothing here.");
console.log(`render origin assembled in ${path.relative(process.cwd(), out)}`);
