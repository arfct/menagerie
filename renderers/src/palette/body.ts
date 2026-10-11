// A palette's two bodies (plans/43): the JSON-LD Palette the product writes,
// `{"@type": "Palette", "name", "colors": [{"@type": "Color", "colorValue",
// "name"}]}`, and the former text/vnd.menagerie.colors list, one CSS Color 4
// color per line with a name after a tab or two spaces. Both read into one
// list of `{ color, name }`, in order. Framework-free, so the Worker converts
// a former body with the same reading the renderer draws with.

export const ARTIFACT_CONTEXT = "https://types.artifact.com/context.jsonld";

export interface PaletteColor {
  color: string;
  name: string | null;
}

export interface Palette {
  name: string | null;
  colors: PaletteColor[];
}

/** One line of the text body: a color, and a name after a tab or two spaces when there is one. */
export function parseLine(line: string): PaletteColor {
  const m = /^(\S.*?)(?:\s{2,}|\t)(.+)$/.exec(line);
  return m ? { color: m[1]!, name: m[2]! } : { color: line, name: null };
}

/** Every color in a text body, in order; comments (#! and //) and blank lines skipped. */
export function parseColors(body: string | null | undefined): PaletteColor[] {
  return (body || "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#!") && !l.startsWith("//")).map(parseLine);
}

/** The text body for a list of `{ color, name }`: one per line, the name after a tab; empty colors dropped. */
export function serializeColors(colors: PaletteColor[]): string {
  const lines = colors.filter((c) => c && typeof c.color === "string" && c.color.trim()).map((c) => (c.name && c.name.trim() ? `${c.color.trim()}\t${c.name.trim()}` : c.color.trim()));
  return lines.length ? lines.join("\n") + "\n" : "";
}

/**
 * One color value in the store's normal form: spaces inside a function
 * collapsed, a bare hex given its #, hex digits and function names
 * lowercased. The value stays the CSS Color 4 string it was; nothing is
 * converted to another color space.
 */
export function normalizeColorValue(value: string): string {
  let color = value.trim().replace(/\(([^)]*)\)/g, (_, inner: string) => `(${inner.trim().replace(/\s+/g, " ")})`);
  if (/^[0-9a-f]{3}$|^[0-9a-f]{6}$|^[0-9a-f]{8}$/i.test(color)) color = `#${color}`;
  color = color.replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")");
  return /^#/.test(color) ? color.toLowerCase() : color.replace(/^[a-z]+/i, (fn) => fn.toLowerCase());
}

/** A name for a palette with none: its named colors, else how many there are. */
export function paletteTitle(colors: PaletteColor[]): string {
  const names = colors.map((c) => c.name).filter(Boolean);
  if (names.length) return names.slice(0, 3).join(", ") + (names.length > 3 ? "…" : "");
  const n = colors.length;
  const words = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
  return `${words[n] ?? n} color${n === 1 ? "" : "s"}`;
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : Array.isArray(v) ? text(v[0]) : null);

/** A palette from either body: JSON-LD when it parses as an object, else the text list. */
export function parsePalette(body: string | null | undefined): Palette {
  const s = (body || "").trim();
  if (s.startsWith("{")) {
    try {
      return paletteOf(JSON.parse(s));
    } catch {
      return { name: null, colors: [] };
    }
  }
  return { name: null, colors: parseColors(s) };
}

/** A parsed JSON-LD Palette as `{ name, colors }`; a color may be a Color node or a bare value. */
export function paletteOf(value: unknown): Palette {
  const o = (value && typeof value === "object" && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
  const list = Array.isArray(o.colors) ? o.colors : o.colors && typeof o.colors === "object" && Array.isArray((o.colors as { "@list"?: unknown })["@list"]) ? (o.colors as { "@list": unknown[] })["@list"] : [];
  const colors = list
    .map((c): PaletteColor | null => {
      if (typeof c === "string") return c.trim() ? { color: c.trim(), name: null } : null;
      const node = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
      const color = text(node.colorValue);
      return color ? { color, name: text(node.name) } : null;
    })
    .filter((c): c is PaletteColor => c !== null);
  return { name: text(o.name), colors };
}

/**
 * The JSON-LD body for a palette: its colors in order, each a Color with its
 * value as given and its name when it has one, and the palette's name, or one
 * made from its colors when it has none, so the same colors name the same way.
 */
export function paletteBody(colors: PaletteColor[], name?: string | null) {
  const kept = colors.filter((c) => c && typeof c.color === "string" && c.color.trim()).map((c) => ({ color: c.color.trim(), name: c.name && c.name.trim() ? c.name.trim() : null }));
  return {
    "@context": ARTIFACT_CONTEXT,
    "@type": "Palette",
    name: name && name.trim() ? name.trim() : paletteTitle(kept),
    colors: kept.map((c) => ({ "@type": "Color", colorValue: c.color, ...(c.name ? { name: c.name } : {}) })),
  };
}
