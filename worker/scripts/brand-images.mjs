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
import { crc32, deflateSync } from "node:zlib";
import { createRequire } from "node:module";
import path from "node:path";
import { initWasm, Resvg } from "@resvg/resvg-wasm";

const here = import.meta.dirname;
const root = path.join(here, "..");
const pub = (f) => path.join(root, "public", f);
const require = createRequire(import.meta.url);
await initWasm(readFileSync(require.resolve("@resvg/resvg-wasm/index_bg.wasm")));

const fonts = ["InstrumentSans-Regular", "InstrumentSans-SemiBold", "LibreBaskerville-Regular", "LibreBaskerville-Italic", "Lora-Italic"].map((f) => readFileSync(path.join(root, "src/exports/fonts", `${f}.bin`)));
// resvg reads a Display P3 color() as black rather than falling back to the
// plain fill beside it. The icon's rasters convert it first (renderP3); any
// other raster drops the style and uses the plain fill.
const render = (svg, width) => new Resvg(svg.replace(/ style="fill:[^"]*color\(display-p3[^"]*"/g, ""), { fitTo: width ? { mode: "width", value: width } : { mode: "original" }, font: { fontBuffers: fonts, loadSystemFonts: false, defaultFontFamily: "Instrument Sans" } }).render().asPng();

// Display P3 for the icon's rasters. The icon's green is a P3 color, so its
// PNGs carry P3 pixel values and say so with an embedded ICC profile, as
// Safari, Chrome, and iOS read it. Colors the SVG gives in sRGB (the white m,
// the full stop) are converted to P3, so they look as they do in the SVG.
const SRGB_TO_P3 = [[0.8224621, 0.177538, 0], [0.0331941, 0.9668058, 0], [0.0170827, 0.0723974, 0.9105199]];
const decode = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const encode = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const hex = (rgb) => "#" + rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0")).join("");
const NAMED = { white: "#ffffff", black: "#000000" };
function srgbToP3(color) {
  const h = NAMED[color.toLowerCase()] ?? color;
  if (!/^#[0-9a-f]{6}$/i.test(h)) return null;
  const lin = [1, 3, 5].map((i) => decode(parseInt(h.slice(i, i + 2), 16) / 255));
  return hex(SRGB_TO_P3.map((row) => encode(row.reduce((n, k, j) => n + k * lin[j], 0))));
}
/** The SVG with every fill as P3 numbers: color(display-p3 …) as given, sRGB converted. */
const inP3 = (svg) => svg.replace(/fill="([^"]+)"(?: style="([^"]*)")?/g, (all, fill, style) => {
  const p3 = style && /color\(display-p3 ([\d.]+) ([\d.]+) ([\d.]+)\)/.exec(style);
  if (p3) return `fill="${hex(p3.slice(1).map(Number))}"`;
  const converted = srgbToP3(fill);
  return converted ? all.replace(`fill="${fill}"`, `fill="${converted}"`) : all;
});

/** A Display P3 ICC profile (v4, matrix and curve), the same primaries, white, and curve as Apple's. */
function displayP3Profile() {
  const s15 = (v) => { const b = Buffer.alloc(4); b.writeInt32BE(Math.round(v * 65536)); return b; };
  const xyz = (x, y, z) => Buffer.concat([Buffer.from("XYZ \0\0\0\0"), s15(x), s15(y), s15(z)]);
  const mluc = (text) => {
    const str = Buffer.from(text, "utf16le").swap16();
    const head = Buffer.alloc(28);
    head.write("mluc", 0); head.writeUInt32BE(1, 8); head.writeUInt32BE(12, 12); head.write("enUS", 16);
    head.writeUInt32BE(str.length, 20); head.writeUInt32BE(28, 24);
    return Buffer.concat([head, str]);
  };
  const curve = Buffer.concat([Buffer.from("para\0\0\0\0"), Buffer.from([0, 3, 0, 0]), ...[2.4, 1 / 1.055, 0.055 / 1.055, 1 / 12.92, 0.04045].map(s15)]);
  const chad = Buffer.concat([Buffer.from("sf32\0\0\0\0"), ...[1.047882, 0.022919, -0.050201, 0.029587, 0.990479, -0.017059, -0.009232, 0.015076, 0.751678].map(s15)]);
  const tags = [
    ["desc", mluc("Display P3")], ["cprt", mluc("No copyright, use freely")], ["wtpt", xyz(0.964188, 1, 0.82489)],
    ["rXYZ", xyz(0.515121, 0.241196, -0.001053)], ["gXYZ", xyz(0.291977, 0.692245, 0.041885)], ["bXYZ", xyz(0.157104, 0.066574, 0.784073)],
    ["rTRC", curve], ["gTRC", curve], ["bTRC", curve], ["chad", chad],
  ];
  const pad = (b) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
  const table = Buffer.alloc(4 + 12 * tags.length);
  table.writeUInt32BE(tags.length);
  const datas = [];
  let at = 128 + table.length;
  const seen = new Map();
  tags.forEach(([sig, data], i) => {
    let offset = seen.get(data);
    if (offset === undefined) { offset = at; seen.set(data, at); datas.push(pad(data)); at += pad(data).length; }
    table.write(sig, 4 + 12 * i); table.writeUInt32BE(offset, 8 + 12 * i); table.writeUInt32BE(data.length, 12 + 12 * i);
  });
  const header = Buffer.alloc(128);
  header.writeUInt32BE(at, 0);
  header.writeUInt32BE(0x04000000, 8);
  header.write("mntrRGB XYZ ", 12);
  [2026, 1, 1, 0, 0, 0].forEach((v, i) => header.writeUInt16BE(v, 24 + 2 * i));
  header.write("acsp", 36);
  s15(0.9642).copy(header, 68); s15(1).copy(header, 72); s15(0.8249).copy(header, 76);
  return Buffer.concat([header, table, ...datas]);
}
const P3_ICCP = (() => {
  const data = Buffer.concat([Buffer.from("Display P3\0\0", "latin1"), deflateSync(displayP3Profile())]);
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from("iCCP"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
})();
/** A PNG with the P3 profile after its header, and any other color chunk dropped. */
function tagP3(png) {
  const src = Buffer.from(png);
  const parts = [src.subarray(0, 33), P3_ICCP];
  for (let at = 33; at < src.length; ) {
    const len = src.readUInt32BE(at);
    const type = src.toString("latin1", at + 4, at + 8);
    if (!["sRGB", "gAMA", "cHRM", "iCCP", "cICP"].includes(type)) parts.push(src.subarray(at, at + 12 + len));
    at += 12 + len;
  }
  return Buffer.concat(parts);
}
const renderP3 = (svg, width) => tagP3(render(inP3(svg), width));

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

writeFileSync(pub("apple-touch-icon.png"), renderP3(bleed, 180));
writeFileSync(pub("icon-192.png"), renderP3(tile, 192));
writeFileSync(pub("icon-512.png"), renderP3(tile, 512));
writeFileSync(pub("icon-maskable-512.png"), renderP3(maskable, 512));
// The iOS app icon: full bleed at 1024, since iOS rounds it.
writeFileSync(path.join(root, "../apple/Menagerie/Assets.xcassets/AppIcon.appiconset/icon-1024.png"), renderP3(bleed, 1024));

// The browser extension's icons, one set per target.
for (const target of ["chrome", "safari"]) {
  for (const n of [16, 32, 48, 128]) writeFileSync(path.join(root, "../extension/targets", target, "icons", `icon-${n}.png`), renderP3(tile, n));
}

// favicon.ico: an icon directory holding two PNGs.
const pngs = [16, 32].map((n) => ({ n, data: renderP3(tile, n) }));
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
<text x="80" y="104" font-family="Libre Baskerville" font-style="normal" font-size="38" fill="#23241f">menagerie<tspan fill="#1f5a3f">.</tspan></text>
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
