// Palette renderer for text/vnd.collections.colors: one CSS Color 4 color
// per line, optionally followed by a tab or two spaces and a name. The
// browser parses the color, so oklch(), color(display-p3 ...), and lab()
// render where the display supports them. Extends itty-bitty's single
// color view to a palette (plans/04).
const lines = (window.params.body || "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#!") && !l.startsWith("//"));

function parse(line) {
  const m = /^(\S.*?)(?:\s{2,}|\t)(.+)$/.exec(line);
  return m ? { color: m[1], name: m[2] } : { color: line, name: null };
}

function supported(color) {
  return typeof CSS !== "undefined" && CSS.supports ? CSS.supports("color", color) : true;
}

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

const swatches = lines.map(parse).map(({ color, name }) => {
  const ok = supported(color);
  const hex = ok ? toHex(color) : null;
  const dark = hex && /^#[0-9a-f]{6}$/i.test(hex) ? luminance(hex) < 0.4 : false;
  return el("div.swatch", { style: ok ? `background:${color}` : "", class: `swatch ${ok ? "" : "unsupported"} ${dark ? "dark" : "light"}` }, [
    el("div.swatch-text", [
      name ? el("div.swatch-name", name) : null,
      el("code.swatch-value", color),
      hex && hex.toLowerCase() !== color.toLowerCase() ? el("code.swatch-hex", hex) : null,
      ok ? null : el("div.swatch-warn", "Not supported by this browser"),
    ]),
    el("button.swatch-copy", { type: "button", title: "Copy", onclick: () => navigator.clipboard?.writeText(color) }, "Copy"),
  ]);
});

document.body.replaceChildren(
  el("main.palette", { class: `palette count-${Math.min(swatches.length, 12)}` }, swatches.length ? swatches : el("p", "No colors.")),
);
if (window.params.title) document.title = window.params.title;
