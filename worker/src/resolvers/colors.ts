import { normalizeColorValue, paletteBody, parseColors } from "@menagerie/renderers/palette";
import { COLORS_MEDIA_TYPE, LD_JSON } from "../entities/types";
import type { Candidate, Hint, Resolver } from "./types";

// Palettes: pasted colors, one CSS Color 4 color per line with an optional
// name after two spaces or a tab (plans/04), or the common pasted forms
// (comma separated, JSON arrays, hex without #). normalizePalette reads
// them into the former list's normal form; the resolver answers with the
// JSON-LD Palette that list makes (plans/43). Identity is the hash of the
// canonical body, which the entity store computes.

const COLOR_RE = /^(#[0-9a-f]{3,8}|rgba?\(.*\)|hsla?\(.*\)|hwb\(.*\)|lab\(.*\)|lch\(.*\)|oklab\(.*\)|oklch\(.*\)|color\(.*\)|[a-z]+)$/i;

export function normalizePalette(text: string): string {
  let lines: string[];
  const trimmed = text.trim();
  if (trimmed.startsWith("[")) {
    try {
      const arr = JSON.parse(trimmed) as unknown[];
      lines = arr.map((x) => (typeof x === "string" ? x : typeof x === "object" && x ? `${(x as { value?: string; hex?: string; color?: string }).value ?? (x as { hex?: string }).hex ?? (x as { color?: string }).color ?? ""}\t${(x as { name?: string }).name ?? ""}` : ""));
    } catch {
      lines = trimmed.split(/\r?\n/);
    }
  } else if (!trimmed.includes("\n") && !/\(/.test(trimmed) && trimmed.split(/[\s,]+/).every((t) => /^#?[0-9a-f]{3,8}$/i.test(t) || /^[a-z]+$/i.test(t))) {
    // One line of hex or named colors separated by spaces or commas.
    lines = trimmed.split(/[\s,]+/);
  } else if (!trimmed.includes("\n") && trimmed.includes(",") && !/\(/.test(trimmed)) {
    lines = trimmed.split(",");
  } else {
    lines = trimmed.split(/\r?\n/);
  }
  const out: string[] = [];
  for (const raw of lines) {
    // Collapse whitespace inside color functions first so the name split sees one token.
    const line = raw.trim().replace(/\(([^)]*)\)/g, (_, inner: string) => `(${inner.trim().replace(/\s+/g, " ")})`);
    if (!line || line.startsWith("//") || line.startsWith("#!")) continue;
    const m = /^(\S.*?)(?:\s{2,}|\t)(.+)$/.exec(line);
    const color = normalizeColorValue(m ? m[1]! : line);
    const name = m ? m[2]!.trim() : null;
    if (!COLOR_RE.test(color)) continue;
    out.push(name ? `${color}\t${name}` : color);
  }
  return out.join("\n") + (out.length ? "\n" : "");
}

export const colorsResolver: Resolver = {
  key: "colors",
  accepts(type, subtype, hint) {
    const text = hint.body ?? hint.text;
    // A JSON-LD palette pasted whole is the JSON-LD resolver's.
    return (type === COLORS_MEDIA_TYPE || (type === LD_JSON && subtype === "Palette")) && Boolean(text) && !text!.trimStart().startsWith("{");
  },
  async resolve(_ctx, hint: Hint) {
    const colors = parseColors(normalizePalette(hint.body ?? hint.text ?? ""));
    if (colors.length === 0) return [];
    const body = paletteBody(colors);
    const c: Candidate = {
      media_type: LD_JSON,
      subtype: "Palette",
      title: body.name,
      confidence: 0.9,
      entity_input: { media_type: LD_JSON, subtype: "Palette", body: JSON.stringify(body), title: body.name },
    };
    return [c];
  },
};
