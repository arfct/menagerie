// Keyboard layouts (plans/42): application/vnd.menagerie.keyboard+json, the
// product's wrapper for a keyboard-layout-editor (KLE) array, which has no
// media type of its own. The body is `{ "name": "...", "layout": [rows] }`
// or the bare KLE array. The parser reads x, y, w, h and string legends
// (the rest of KLE's properties are ignored) into keys in key units; the
// drawing places them absolutely in a box at the layout's ratio, so the
// same drawing fits the item view or a grid tile.
import { el } from "./el.js";
import { defineRenderer } from "./harness.js";

export const KEYBOARD_MEDIA_TYPE = "application/vnd.menagerie.keyboard+json";

const CSS = `
.r-keyboard { padding: 16px; font: 13px/1.3 system-ui, sans-serif; color: inherit; }
.r-keyboard .board { position: relative; container-type: inline-size; width: 100%; }
.r-keyboard .key { position: absolute; box-sizing: border-box; padding: 3%; }
.r-keyboard .cap { display: flex; flex-direction: column; justify-content: space-between; height: 100%; box-sizing: border-box; padding: 6% 8%; border-radius: 8%/12%; background: var(--md-surface-container-lowest, #fff); border: 1px solid var(--md-outline-variant, #c6c8bc); box-shadow: 0 2px 0 var(--md-outline-variant, #c6c8bc); overflow: hidden; }
.r-keyboard .cap.one { justify-content: center; align-items: center; }
.r-keyboard .cap span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: var(--legend); line-height: 1.1; }
.r-keyboard .cap span.low { opacity: 0.7; }
.r-keyboard .name { margin: 0 0 10px; font-weight: 600; }
.r-keyboard .count { margin: 10px 0 0; font-size: 12px; color: var(--md-on-surface-variant, #565a4f); }
.r-keyboard.preview { height: 100%; box-sizing: border-box; display: grid; place-content: center; padding: 10px; background: var(--md-surface-container, #e6e8df); }
.r-keyboard.preview .key { padding: 1.5%; }
.r-keyboard.preview .cap { border-radius: 10%/14%; box-shadow: none; }
`;

/** The layout as keys in key units: `{ x, y, w, h, legends: string[] }`, with the layout's name and bounds; or null when the body is not a layout. */
export function parseKeyboard(body) {
  let data;
  try {
    data = typeof body === "string" ? JSON.parse(body) : body;
  } catch {
    return null;
  }
  const name = Array.isArray(data) ? null : typeof data?.name === "string" ? data.name : null;
  const rows = Array.isArray(data) ? data : Array.isArray(data?.layout) ? data.layout : null;
  if (!rows) return null;
  const keys = [];
  let y = 0;
  for (const row of rows) {
    if (!Array.isArray(row)) continue; // KLE's metadata object, or anything else, is skipped.
    let x = 0;
    let w = 1;
    let h = 1;
    for (const item of row) {
      if (item && typeof item === "object") {
        if (typeof item.x === "number") x += item.x;
        if (typeof item.y === "number") y += item.y;
        if (typeof item.w === "number" && item.w > 0) w = item.w;
        if (typeof item.h === "number" && item.h > 0) h = item.h;
        continue;
      }
      if (typeof item !== "string") continue;
      keys.push({ x, y, w, h, legends: item.split("\n").map((s) => s.trim()).filter(Boolean) });
      x += w;
      w = 1;
      h = 1;
    }
    y += 1;
  }
  const width = keys.reduce((m, k) => Math.max(m, k.x + k.w), 0);
  const height = keys.reduce((m, k) => Math.max(m, k.y + k.h), 0);
  return { name, keys, width, height };
}

function board(layout, preview) {
  const { keys, width, height } = layout;
  const pct = (n, of) => `${(n / of) * 100}%`;
  const node = el("div.board", { style: { aspectRatio: `${width} / ${height}` } }, keys.map((k) => {
    const [top, low] = k.legends;
    const one = k.legends.length <= 1;
    return el("div.key", { style: { left: pct(k.x, width), top: pct(k.y, height), width: pct(k.w, width), height: pct(k.h, height) } }, el("div.cap", { class: `cap ${one ? "one" : ""}` }, preview ? null : [top ? el("span", top) : null, one ? null : el("span.low", low ?? "")]));
  }));
  node.style.setProperty("--legend", `calc(100cqw / ${width} / ${preview ? 3.2 : 4})`);
  return node;
}

function draw(host, p) {
  const preview = p.mode === "preview";
  const layout = parseKeyboard(p.body);
  if (!layout || layout.keys.length === 0) return void host.replaceChildren(el("div.r-keyboard", { class: `r-keyboard ${preview ? "preview" : ""}` }, el("p", "No keys in this layout.")));
  host.replaceChildren(el("div.r-keyboard", { class: `r-keyboard ${preview ? "preview" : ""}` }, [
    !preview && layout.name && p.display !== "inline" ? el("p.name", layout.name) : null,
    board(layout, preview),
    preview ? null : el("p.count", `${layout.keys.length} keys · ${layout.width} × ${layout.height} u`),
  ]));
}

export default defineRenderer({ style: ["keyboard", CSS], one: draw, preview: draw });
