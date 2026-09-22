import { COLORS_MEDIA_TYPE } from "../entities/types";
import type { Candidate, Hint, Resolver } from "./types";

// Palettes: one CSS Color 4 color per line, optional name after two spaces
// or a tab (plans/04). Identity is the hash of the normalized list, which
// the entity store computes; this resolver normalizes and accepts common
// pasted forms (comma separated, JSON arrays, hex without #).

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
    let color = (m ? m[1]! : line).trim();
    const name = m ? m[2]!.trim() : null;
    if (/^[0-9a-f]{3}$|^[0-9a-f]{6}$|^[0-9a-f]{8}$/i.test(color)) color = `#${color}`;
    color = color.replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")");
    if (/^#/.test(color)) color = color.toLowerCase();
    else color = color.replace(/^[a-z]+/i, (fn) => fn.toLowerCase());
    if (!COLOR_RE.test(color)) continue;
    out.push(name ? `${color}\t${name}` : color);
  }
  return out.join("\n") + (out.length ? "\n" : "");
}

export const colorsResolver: Resolver = {
  key: "colors",
  accepts(type, _subtype, hint) {
    return type === COLORS_MEDIA_TYPE && Boolean(hint.body || hint.text);
  },
  async resolve(_ctx, hint: Hint) {
    const body = normalizePalette(hint.body ?? hint.text ?? "");
    if (!body) return [];
    const count = body.trim().split("\n").length;
    const c: Candidate = {
      media_type: COLORS_MEDIA_TYPE,
      title: `${count} colors`,
      confidence: 0.9,
      entity_input: { media_type: COLORS_MEDIA_TYPE, body, title: `${count} colors` },
    };
    return [c];
  },
};
