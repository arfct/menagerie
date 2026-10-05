// Draws the static brand images into public/ with resvg (the same renderer
// the Worker uses for share cards) and the site's own typefaces:
//   apple-touch-icon.png  180, full bleed (iOS rounds the corners itself)
//   icon-192.png, icon-512.png  the rounded tile, for the manifest
//   icon-maskable-512.png  full bleed, the mark inside the safe zone
//   favicon.ico  16 and 32, for browsers and crawlers that skip SVG
//   og.png  1200×630, the homepage and about page preview
// Run: node scripts/brand-images.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { initWasm, Resvg } from "@resvg/resvg-wasm";

const here = import.meta.dirname;
const root = path.join(here, "..");
const pub = (f) => path.join(root, "public", f);
const require = createRequire(import.meta.url);
await initWasm(readFileSync(require.resolve("@resvg/resvg-wasm/index_bg.wasm")));

const fonts = ["InstrumentSans-Regular", "InstrumentSans-SemiBold", "LibreBaskerville-Italic", "Lora-Italic"].map((f) => readFileSync(path.join(root, "src/exports/fonts", `${f}.bin`)));
const render = (svg, width) => new Resvg(svg, { fitTo: width ? { mode: "width", value: width } : { mode: "original" }, font: { fontBuffers: fonts, loadSystemFonts: false, defaultFontFamily: "Instrument Sans" } }).render().asPng();

// The mark from brand/ (plans/14): the rounded tile as is, or full bleed
// without the corner radius. The favicon is a copy of the source.
const tile = readFileSync(path.join(root, "../brand/menagerie-mark.svg"), "utf8");
writeFileSync(pub("favicon.svg"), tile);
const bleed = tile.replace(/ rx="\d+"/, "");
// For the maskable icon, shrink the mark into the inner 80% safe zone.
const maskable = bleed.replace(/<g transform="translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+) -([\d.]+)\)">/, (_, x, y, s) => {
  const k = 0.8;
  return `<g transform="translate(${(64 - (64 - x) * k).toFixed(2)} ${(64 - (64 - y) * k).toFixed(2)}) scale(${(s * k).toFixed(4)} -${(s * k).toFixed(4)})">`;
});

writeFileSync(pub("apple-touch-icon.png"), render(bleed, 180));
writeFileSync(pub("icon-192.png"), render(tile, 192));
writeFileSync(pub("icon-512.png"), render(tile, 512));
writeFileSync(pub("icon-maskable-512.png"), render(maskable, 512));

// The browser extension's icons, one set per target.
for (const target of ["chrome", "safari"]) {
  for (const n of [16, 32, 48, 128]) writeFileSync(path.join(root, "../extension/targets", target, "icons", `icon-${n}.png`), render(tile, n));
}

// favicon.ico: an icon directory holding two PNGs.
const pngs = [16, 32].map((n) => ({ n, data: render(tile, n) }));
const header = Buffer.alloc(6 + 16 * pngs.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(pngs.length, 4);
let offset = header.length;
pngs.forEach(({ n, data }, i) => {
  const at = 6 + i * 16;
  header.writeUInt8(n, at);
  header.writeUInt8(n, at + 1);
  header.writeUInt16LE(1, at + 4);
  header.writeUInt16LE(32, at + 6);
  header.writeUInt32LE(data.length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  offset += data.length;
});
writeFileSync(pub("favicon.ico"), Buffer.concat([header, ...pngs.map((p) => Buffer.from(p.data))]));

// og.png: the about page's pitch beside the gallery. The headline keeps the
// page's setting: three lines at 0.94, so the y above sits where the
// dotless i's dot would be.
const gallery = readFileSync(path.join(here, "brand/gallery.jpg")).toString("base64");
const size = 108;
const step = size * 0.94;
const top = 236;
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs>
  <linearGradient id="gx" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.3" stop-color="#fff" stop-opacity="1"/></linearGradient>
  <linearGradient id="gy" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.12" stop-color="#fff" stop-opacity="1"/><stop offset="0.88" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <mask id="mx" maskUnits="userSpaceOnUse" x="0" y="0" width="1200" height="630"><rect x="400" y="30" width="880" height="570" fill="url(#gx)"/></mask>
  <mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="1200" height="630"><rect x="400" y="30" width="880" height="570" fill="url(#gy)" mask="url(#mx)"/></mask>
</defs>
<rect width="1200" height="630" fill="#eceee4"/>
<image href="data:image/jpeg;base64,${gallery}" x="400" y="37" width="880" height="556" mask="url(#m)"/>
<text x="80" y="104" font-family="Libre Baskerville" font-style="italic" font-size="38" fill="#23241f">menagerie<tspan fill="#1f5a3f">.</tspan></text>
<g font-family="Libre Baskerville" font-style="italic" font-size="${size}" fill="#1f5a3f">
  <text x="76" y="${top}">collect</text>
  <text x="76" y="${top + step}">any</text>
  <text x="76" y="${top + step * 2}">thıng.</text>
</g>
<g font-family="Instrument Sans" font-weight="600" font-size="28" fill="#23241f">
  <text x="80" y="${top + step * 2 + 82}">curate together,</text>
  <text x="80" y="${top + step * 2 + 118}">with your friends and agents.</text>
</g>
</svg>`;
writeFileSync(pub("og.png"), render(og));
console.log("wrote apple-touch-icon.png, icon-192.png, icon-512.png, icon-maskable-512.png, favicon.ico, og.png");
