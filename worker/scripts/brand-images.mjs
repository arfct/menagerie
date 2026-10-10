// Draws the static brand images into public/ with resvg (the same renderer
// the Worker uses for share cards) and the site's own typefaces:
//   apple-touch-icon.png  180, full bleed (iOS rounds the corners itself)
//   icon-192.png, icon-512.png  the rounded tile, for the manifest
//   icon-maskable-512.png  full bleed, the mark inside the safe zone
//   favicon.ico  16 and 32, for browsers and crawlers that skip SVG
//   og.png  1200×630, the homepage and about page preview
// and, outside public/, the extension icons and the iOS app icon.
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
// resvg reads a Display P3 color() as black rather than falling back to the
// plain fill beside it, so rasters drop the style and use the sRGB fill.
const render = (svg, width) => new Resvg(svg.replace(/ style="fill:[^"]*color\(display-p3[^"]*"/g, ""), { fitTo: width ? { mode: "width", value: width } : { mode: "original" }, font: { fontBuffers: fonts, loadSystemFonts: false, defaultFontFamily: "Instrument Sans" } }).render().asPng();

// The app icon from brand/ (plans/14), drawn full bleed. The tile adds the
// rounded corners for the places that show the icon as is (the favicon, the
// manifest, the extension); the platforms that round it themselves get it full
// bleed. The favicon is the tile.
const bleed = readFileSync(path.join(root, "../brand/menagerie-icon.svg"), "utf8");
const tile = bleed.replace('<rect width="120" height="120"', '<rect width="120" height="120" rx="26.25"');
writeFileSync(pub("favicon.svg"), tile);
// For the maskable icon, shrink the glyphs into the inner 80% safe zone.
const maskable = bleed.replace('<g id="glyphs">', '<g id="glyphs" transform="translate(12 12) scale(0.8)">');
if (tile === bleed || maskable === bleed) throw new Error("brand/menagerie-icon.svg changed shape: update brand-images.mjs");

writeFileSync(pub("apple-touch-icon.png"), render(bleed, 180));
writeFileSync(pub("icon-192.png"), render(tile, 192));
writeFileSync(pub("icon-512.png"), render(tile, 512));
writeFileSync(pub("icon-maskable-512.png"), render(maskable, 512));
// The iOS app icon: full bleed at 1024, since iOS rounds it.
writeFileSync(path.join(root, "../apple/Menagerie/Assets.xcassets/AppIcon.appiconset/icon-1024.png"), render(bleed, 1024));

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
console.log("wrote icon-1024.png (iOS), apple-touch-icon.png, icon-192.png, icon-512.png, icon-maskable-512.png, favicon.ico, og.png");
