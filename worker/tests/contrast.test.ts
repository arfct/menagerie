import { describe, expect, it } from "vitest";
import css from "../app/app.css?raw";

// Plan 09, Accessibility: text contrast 4.5:1 and component contrast 3:1 in
// both palettes, checked by a test over the token file. The palettes are the
// --md-* roles in app/app.css: light under :root, dark under
// :root[data-theme="dark"], and the same dark again for a reader whose system
// is dark (prefers-color-scheme), which must not drift from the attribute's.

type Palette = Record<string, string>;

/** The `--name: #hex` declarations in the first block opened by `selector`. */
function block(selector: string): Palette {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no block for ${selector}`);
  let depth = 0;
  let end = start;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) {
      end = i;
      break;
    }
  }
  const out: Palette = {};
  for (const m of css.slice(start, end).matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})\s*;/gi)) out[m[1]!] = m[2]!.toLowerCase();
  return out;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const SURFACES = ["md-surface", "md-surface-dim", "md-surface-bright", "md-surface-container-lowest", "md-surface-container-low", "md-surface-container", "md-surface-container-high", "md-surface-container-highest", "menu-surface", "dialog-surface"];

/** Text over the background it is drawn on: 4.5:1. */
const TEXT: [string, string][] = [
  ...["primary", "secondary", "tertiary", "error"].flatMap((role): [string, string][] => [
    [`md-on-${role}`, `md-${role}`],
    [`md-on-${role}-container`, `md-${role}-container`],
  ]),
  ...SURFACES.flatMap((s): [string, string][] => [
    ["md-on-surface", s],
    ["md-on-surface-variant", s],
  ]),
  ["md-inverse-on-surface", "md-inverse-surface"],
  ["md-inverse-primary", "md-inverse-surface"],
  // Links and the selected state are drawn in primary on the page.
  ["md-primary", "md-surface"],
  ["md-primary", "md-surface-container-lowest"],
];

/** Components (borders of fields, focus rings, icons) against the page: 3:1. Outline-variant is a divider, not a boundary, and is not held to it. */
const COMPONENT: [string, string][] = [
  ["md-outline", "md-surface"],
  ["md-outline", "md-surface-container-lowest"],
  ["md-primary", "md-surface-container-highest"],
  ["md-error", "md-surface"],
];

const PALETTES: [string, Palette][] = [
  ["light", block(":root")],
  ["dark", { ...block(":root[data-theme=\"dark\"]"), ...block("@media (prefers-color-scheme: dark) {\n  :root:not([data-theme=\"light\"])") }],
];

describe("the token file's contrast (plans/09)", () => {
  it("defines every role it checks, in both palettes", () => {
    for (const [name, p] of PALETTES) {
      const used = new Set([...TEXT, ...COMPONENT].flat());
      const missing = [...used].filter((k) => !p[k]);
      expect(missing, `${name} palette`).toEqual([]);
    }
  });

  it("keeps the system's dark palette the same as the chosen dark palette", () => {
    const chosen = block(":root[data-theme=\"dark\"]");
    const system = block("@media (prefers-color-scheme: dark) {\n  :root:not([data-theme=\"light\"])");
    const drift = Object.keys(chosen).filter((k) => system[k] !== chosen[k]);
    expect(drift).toEqual([]);
  });

  for (const [name, p] of PALETTES) {
    it(`gives text 4.5:1 in the ${name} palette`, () => {
      const short = TEXT.filter(([fg, bg]) => p[fg] && p[bg] && contrast(p[fg]!, p[bg]!) < 4.5).map(([fg, bg]) => `${fg} on ${bg}: ${contrast(p[fg]!, p[bg]!).toFixed(2)}`);
      expect(short).toEqual([]);
    });

    it(`gives components 3:1 in the ${name} palette`, () => {
      const short = COMPONENT.filter(([fg, bg]) => p[fg] && p[bg] && contrast(p[fg]!, p[bg]!) < 3).map(([fg, bg]) => `${fg} on ${bg}: ${contrast(p[fg]!, p[bg]!).toFixed(2)}`);
      expect(short).toEqual([]);
    });
  }

  it("measures as WCAG does", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });
});
