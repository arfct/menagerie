// Palette renderer for text/vnd.menagerie.colors: one CSS Color 4 color
// per line, optionally followed by a tab or two spaces and a name. The
// browser parses the color, so oklch(), color(display-p3 ...), and lab()
// render where the display supports them. Preview: the swatches alone.
// Many (plans/42): the wall, every palette's swatches in one field, each a
// row at its own width. Edit: the mixer, a row of swatches with a color
// input and a value and name field each, add and remove, and Shuffle for a
// fresh palette from a seed.
import { el } from "./el.js";
import { defineRenderer } from "./harness.js";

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
.r-palette.wall { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; min-height: 100%; height: 100%; box-sizing: border-box; overflow: auto; padding: 12px; }
.r-palette.wall .row { display: grid; gap: 4px; border: 0; padding: 0; margin: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; border-radius: 8px; outline-offset: 3px; }
.r-palette.wall .row:hover .strip, .r-palette.wall .row.focused .strip { box-shadow: 0 0 0 2px var(--md-primary, #2563eb); }
.r-palette.wall .strip { display: flex; height: 56px; border-radius: 8px; overflow: hidden; transition: box-shadow 0.15s; }
.r-palette.wall .strip .swatch { width: 64px; min-height: 0; padding: 0; flex: none; }
.r-palette.wall .title { font-size: 12px; opacity: 0.75; padding: 0 2px; }
.r-palette.wall .empty { opacity: 0.7; margin: 0; }
.r-palette.edit { display: flex; flex-direction: column; gap: 12px; min-height: 0; }
.r-palette.edit .mix { display: flex; flex-wrap: wrap; gap: 8px; align-items: stretch; }
.r-palette.edit .tile { display: grid; gap: 6px; width: 132px; padding: 8px; border-radius: 10px; background: var(--md-surface-container, rgba(127,127,127,0.1)); }
.r-palette.edit .tile input[type=color] { width: 100%; height: 56px; padding: 0; border: 0; border-radius: 8px; background: none; cursor: pointer; }
.r-palette.edit .tile input[type=color]::-webkit-color-swatch-wrapper { padding: 0; }
.r-palette.edit .tile input[type=color]::-webkit-color-swatch { border: 0; border-radius: 8px; }
.r-palette.edit .tile input[type=text] { width: 100%; box-sizing: border-box; font: 12px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace; padding: 4px 6px; border: 1px solid rgba(127,127,127,0.35); border-radius: 6px; background: transparent; color: inherit; }
.r-palette.edit .tile input.name { font: 12px/1.3 system-ui, sans-serif; }
.r-palette.edit .tile .remove { justify-self: end; border: 0; background: none; color: inherit; opacity: 0.6; font: inherit; font-size: 12px; cursor: pointer; padding: 0; }
.r-palette.edit .tile .remove:hover { opacity: 1; }
.r-palette.edit .add { width: 56px; min-height: 100px; border: 1px dashed rgba(127,127,127,0.5); border-radius: 10px; background: none; color: inherit; font: inherit; font-size: 24px; cursor: pointer; }
.r-palette.edit .actions { display: flex; gap: 8px; align-items: center; }
.r-palette.edit .shuffle { display: inline-flex; align-items: center; height: 40px; padding: 0 20px; border: 0; border-radius: 9999px; background: var(--md-secondary-container, #d9e8de); color: var(--md-on-secondary-container, #0f3a27); font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
`;

/** One line of the body: a color, and a name after a tab or two spaces when there is one. */
export function parseLine(line) {
  const m = /^(\S.*?)(?:\s{2,}|\t)(.+)$/.exec(line);
  return m ? { color: m[1], name: m[2] } : { color: line, name: null };
}

/** Every color in a body, in order; comments (#! and //) and blank lines skipped. */
export function parseColors(body) {
  return (body || "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#!") && !l.startsWith("//")).map(parseLine);
}

/** The body for a list of `{ color, name }`: one per line, the name after a tab (the store's normal form); empty colors dropped. */
export function serializeColors(colors) {
  const lines = colors.filter((c) => c && typeof c.color === "string" && c.color.trim()).map((c) => (c.name && c.name.trim() ? `${c.color.trim()}\t${c.name.trim()}` : c.color.trim()));
  return lines.length ? lines.join("\n") + "\n" : "";
}

/** A name for a palette with none: its named colors, else how many there are. */
export function paletteTitle(colors) {
  const names = colors.map((c) => c.name).filter(Boolean);
  if (names.length) return names.slice(0, 3).join(", ") + (names.length > 3 ? "…" : "");
  const n = colors.length;
  const words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
  return `${words[n] ?? n} color${n === 1 ? "" : "s"}`;
}

/** Colors from a seed: a hue walk at rising lightness, the same every time for the same seed. */
export function seededPalette(seed, n = 5) {
  let s = (seed >>> 0) || 1;
  const rand = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 0x100000000; };
  const h0 = rand() * 360;
  const step = 20 + rand() * 50;
  const out = [];
  for (let i = 0; i < n; i++) {
    const h = (h0 + i * step) % 360;
    const sat = 0.45 + rand() * 0.45;
    const light = 0.3 + ((i + 0.5) / n) * 0.5 + (rand() - 0.5) * 0.1;
    out.push({ color: hslToHex(h, sat, light), name: null });
  }
  return out;
}

/** An sRGB hex from a hue in degrees and saturation and lightness as fractions. */
export function hslToHex(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return "#" + [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
}

const supported = (color) => (typeof window !== "undefined" && window.CSS?.supports ? window.CSS.supports("color", color) : true);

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

function swatchOf({ color, name }, bare) {
  const ok = supported(color);
  const hex = ok ? toHex(color) : null;
  const dark = hex && /^#[0-9a-f]{6}$/i.test(hex) ? luminance(hex) < 0.4 : false;
  return el("div.swatch", { style: ok ? { background: color } : undefined, class: `swatch ${ok ? "" : "unsupported"} ${dark ? "dark" : "light"}` }, bare ? null : [
    el("div.text", [
      name ? el("div.name", name) : null,
      el("code", color),
      hex && hex.toLowerCase() !== color.toLowerCase() ? el("code", hex) : null,
      ok ? null : el("div.warn", "Not supported by this browser"),
    ]),
    el("button.copy", { type: "button", title: "Copy", onclick: () => navigator.clipboard?.writeText(color) }, "Copy"),
  ]);
}

function draw(host, p) {
  const preview = p.mode === "preview";
  const swatches = parseColors(p.body).map((c) => swatchOf(c, preview));
  host.replaceChildren(el("div.r-palette", { class: `r-palette ${preview ? "preview" : ""}` }, swatches.length ? swatches : el("p", "No colors.")));
}

/** The wall: each palette a row of its swatches at its own width, titled, in collection order; a click opens it. */
function many(host, p, port) {
  const rows = new Map();
  const root = el("div.r-palette.wall");
  let focused = null;
  const build = (items) => {
    rows.clear();
    const list = (items ?? []).map((it) => {
      const row = el("button.row", { type: "button", "data-id": it.id, title: it.title ?? undefined, onclick: () => port.post({ select: it.id }) }, [
        el("div.strip", parseColors(it.body).map((c) => swatchOf(c, true))),
        it.title ? el("div.title", it.title) : null,
      ]);
      rows.set(it.id, row);
      return row;
    });
    root.replaceChildren(...(list.length ? list : [el("p.empty", "No palettes yet.")]));
    for (const [id, row] of rows) row.classList.toggle("focused", id === focused);
  };
  build(p.items);
  host.replaceChildren(root);
  return {
    update(next) { build(next.items); },
    focus(id) {
      focused = id;
      for (const [rid, row] of rows) row.classList.toggle("focused", rid === focused);
      if (id) rows.get(id)?.scrollIntoView?.({ block: "nearest" });
    },
  };
}

const randomSeed = () => Math.floor(Math.random() * 0x100000000);
/** A color input takes a 6-digit hex; anything the browser can parse becomes one. */
const inputHex = (color) => (supported(color) ? toHex(color) : "#888888");

/** The mixer: swatches to pick, type, name, add, and remove, and Shuffle for a fresh palette; every change posts the draft. */
function edit(host, p, port) {
  let colors = p.body ? parseColors(p.body) : [];
  if (colors.length === 0) colors = seededPalette(randomSeed());
  const mix = el("div.mix");
  const post = () => port.post({ draft: { body: serializeColors(colors), title: p.title ?? paletteTitle(colors) } });
  const tile = (c, i) => {
    const pick = el("input", { type: "color", value: inputHex(c.color), "aria-label": "Pick a color", oninput: (e) => { c.color = e.target.value; value.value = c.color; post(); } });
    const value = el("input", { type: "text", value: c.color, spellcheck: "false", "aria-label": "Color value", placeholder: "#1f5a3f", oninput: (e) => { c.color = e.target.value; if (supported(c.color)) pick.value = inputHex(c.color); post(); } });
    const name = el("input.name", { type: "text", value: c.name ?? "", "aria-label": "Name", placeholder: "Name", oninput: (e) => { c.name = e.target.value || null; post(); } });
    const remove = el("button.remove", { type: "button", title: "Remove", onclick: () => { colors.splice(i, 1); build(); post(); } }, "Remove");
    return el("div.tile", [pick, value, name, remove]);
  };
  const build = () => {
    mix.replaceChildren(
      ...colors.map(tile),
      el("button.add", { type: "button", title: "Add a color", "aria-label": "Add a color", onclick: () => { colors.push({ color: hslToHex(Math.random() * 360, 0.6, 0.5), name: null }); build(); post(); } }, "+"),
    );
  };
  const shuffle = el("button.shuffle", { type: "button", onclick: () => { colors = seededPalette(randomSeed(), Math.max(3, colors.length)); build(); post(); } }, "Shuffle");
  host.replaceChildren(el("div.r-palette.edit", [mix, el("div.actions", shuffle)]));
  build();
  post();
}

export default defineRenderer({ style: ["colors", CSS], one: draw, preview: draw, many, edit });
