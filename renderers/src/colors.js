// Palette renderer for text/vnd.menagerie.colors: one CSS Color 4 color
// per line, optionally followed by a tab or two spaces and a name. The
// browser parses the color, so oklch(), color(display-p3 ...), and lab()
// render where the display supports them. Preview: the swatches alone.
import { el, ensureStyle } from "./el.js";

const CSS = `
.r-palette { display: grid; grid-auto-rows: minmax(96px, 1fr); min-height: 100%; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); font: 13px/1.3 system-ui, sans-serif; }
.r-palette .swatch { position: relative; display: flex; align-items: flex-end; padding: 12px; min-height: 96px; }
.r-palette .swatch.dark { color: #fff; } .r-palette .swatch.light { color: #111; }
.r-palette .swatch.unsupported { background: repeating-linear-gradient(45deg, #ddd 0 8px, #eee 8px 16px); color: #333; }
.r-palette .text { display: grid; gap: 2px; }
.r-palette .name { font-weight: 600; }
.r-palette code { font: 12px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace; opacity: 0.85; word-break: break-all; }
.r-palette .warn { font-size: 11px; }
.r-palette .copy { position: absolute; top: 8px; right: 8px; opacity: 0; border: 0; border-radius: 6px; padding: 4px 8px; font: inherit; font-size: 12px; background: rgba(255,255,255,0.85); color: #111; cursor: pointer; }
.r-palette .swatch:hover .copy, .r-palette .swatch:focus-within .copy { opacity: 1; }
.r-palette.preview { grid-auto-rows: 1fr; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); height: 100%; }
.r-palette.preview .swatch { min-height: 0; padding: 0; }
`;

function parse(line) {
  const m = /^(\S.*?)(?:\s{2,}|\t)(.+)$/.exec(line);
  return m ? { color: m[1], name: m[2] } : { color: line, name: null };
}
const supported = (color) => (typeof CSS !== "undefined" && window.CSS?.supports ? window.CSS.supports("color", color) : true);

/** sRGB hex for copying, computed by the browser. */
function toHex(color) {
  const c = document.createElement("canvas").getContext("2d");
  c.fillStyle = "#000";
  c.fillStyle = color;
  const v = c.fillStyle;
  if (/^#[0-9a-f]{6}$/i.test(v)) return v;
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(v);
  return m ? "#" + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("") : v;
}
function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export default function mount(host, params) {
  ensureStyle("colors", CSS);
  const draw = (p) => {
    const preview = p.mode === "preview";
    const lines = (p.body || "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#!") && !l.startsWith("//"));
    const swatches = lines.map(parse).map(({ color, name }) => {
      const ok = supported(color);
      const hex = ok ? toHex(color) : null;
      const dark = hex && /^#[0-9a-f]{6}$/i.test(hex) ? luminance(hex) < 0.4 : false;
      return el("div.swatch", { style: ok ? { background: color } : undefined, class: `swatch ${ok ? "" : "unsupported"} ${dark ? "dark" : "light"}` }, preview ? null : [
        el("div.text", [
          name ? el("div.name", name) : null,
          el("code", color),
          hex && hex.toLowerCase() !== color.toLowerCase() ? el("code", hex) : null,
          ok ? null : el("div.warn", "Not supported by this browser"),
        ]),
        el("button.copy", { type: "button", title: "Copy", onclick: () => navigator.clipboard?.writeText(color) }, "Copy"),
      ]);
    });
    host.replaceChildren(el("div.r-palette", { class: `r-palette ${preview ? "preview" : ""}` }, swatches.length ? swatches : el("p", "No colors.")));
  };
  draw(params);
  return { update: draw, unmount: () => host.replaceChildren() };
}
