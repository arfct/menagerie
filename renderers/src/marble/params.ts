// Marbles from a color and a seed. The spec a person saves is small: a
// color, a seed, and optionally a style and a second color. Everything
// else (the base glass, the second color, the twist, the band widths, the
// vane count, the axis) follows from the seed, so the same spec always
// draws the same marble. Framework-free so the render origin can share it.
//
// The three styles follow how marbles were made:
//   swirl    machine-made (Akro Agate, Vitro, Peltier, 1920s on): colored
//            glass fed into a stream of base glass, sheared off, and rolled
//            between turning rollers, which twists the colors from one cut
//            line to the other. Usually an opaque milky base.
//   catseye  machine-made (Japan and Mexico, 1950s on): three or four
//            colored vanes injected through the middle of clear glass.
//   ribbon   handmade (Germany, 1840s to 1920s): a cane of clear glass with
//            a colored ribbon core and often a cage of white threads
//            (latticinio), twisted and cut off with marble scissors.

export const MARBLE_MEDIA_TYPE = "application/vnd.menagerie.marble+json";
/** The generator's version. A record without `v` is version 1; a change to how seeds draw needs a new one. */
export const MARBLE_VERSION = 1;
export const MARBLE_STYLES = ["swirl", "catseye", "ribbon"] as const;

export type MarbleStyle = (typeof MARBLE_STYLES)[number];
export type RGB = [number, number, number];

export interface MarbleSpec {
  /** Any CSS hex color, the marble's main color. */
  color: string;
  seed: number;
  style?: MarbleStyle;
  /** One or two colors swirled in; the seed picks when unset. */
  swirls?: 1 | 2;
  /** The second color; the seed picks a partner for the main one when unset. */
  second?: string;
  v?: number;
}

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
const KEYS = new Set(["color", "seed", "style", "swirls", "second", "v"]);

function normalHex(value: unknown): string | null {
  if (typeof value !== "string" || !HEX.test(value.trim())) return null;
  let h = value.trim().replace(/^#/, "").toLowerCase();
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  return `#${h}`;
}

/**
 * Checks a parsed record and returns it in normal form (lowercase six-digit
 * colors, the version filled in), or the reason it is not a marble.
 */
export function parseMarble(value: unknown): { spec: MarbleSpec } | { error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "A marble is a JSON object." };
  const o = value as Record<string, unknown>;
  const extra = Object.keys(o).filter((k) => !KEYS.has(k));
  if (extra.length) return { error: `Unknown fields: ${extra.join(", ")}. A marble has color, seed, style, swirls, second, and v.` };
  const color = normalHex(o.color);
  if (!color) return { error: "color must be a hex color such as #2563eb." };
  if (typeof o.seed !== "number" || !Number.isInteger(o.seed) || o.seed < 0 || o.seed > 0xffffffff) return { error: "seed must be a whole number from 0 to 4294967295." };
  const spec: MarbleSpec = { color, seed: o.seed, v: MARBLE_VERSION };
  if (o.style !== undefined) {
    if (!(MARBLE_STYLES as readonly unknown[]).includes(o.style)) return { error: "style must be swirl, catseye, or ribbon." };
    spec.style = o.style as MarbleStyle;
  }
  if (o.swirls !== undefined) {
    if (o.swirls !== 1 && o.swirls !== 2) return { error: "swirls must be 1 or 2." };
    spec.swirls = o.swirls;
  }
  if (o.second !== undefined) {
    const second = normalHex(o.second);
    if (!second) return { error: "second must be a hex color." };
    spec.second = second;
  }
  if (o.v !== undefined && o.v !== MARBLE_VERSION) return { error: `v must be ${MARBLE_VERSION}.` };
  return { spec };
}

const ARTIFACT_CONTEXT = "https://types.artifact.com/context.jsonld";
/** MarbleStyle members (plans/43) to the generator's styles. */
const STYLE_MEMBERS: Record<string, MarbleStyle> = { SwirlMarble: "swirl", CatseyeMarble: "catseye", RibbonMarble: "ribbon" };
const MEMBER_OF: Record<MarbleStyle, string> = { swirl: "SwirlMarble", catseye: "CatseyeMarble", ribbon: "RibbonMarble" };

const one = (v: unknown): unknown => (Array.isArray(v) ? v[0] : v);
/** A member named bare, prefixed, or by its IRI. */
const memberName = (v: unknown): string | null => (typeof v === "string" ? v.replace(/^(artifact:|https:\/\/types\.artifact\.com\/)/, "") : null);

/**
 * A marble from either record: the JSON-LD Marble (`baseColor`, `seed`,
 * `marbleStyle`, `swirlCount`, `secondColor`, `version`, `name`) or the
 * former `{color, seed, style, swirls, second, v}`. Both come back as the
 * same MarbleSpec, so a record and its conversion draw the same marble; the
 * name comes back when the record has one. A field the record leaves out
 * stays out, since the seed picks it.
 */
export function readMarble(value: unknown): { spec: MarbleSpec; name: string | null } | { error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "A marble is a JSON object." };
  const o = value as Record<string, unknown>;
  const type = one(o["@type"]);
  if (type === undefined) {
    const r = parseMarble(o);
    return "spec" in r ? { spec: r.spec, name: null } : r;
  }
  if (memberName(type) !== "Marble") return { error: "@type must be Marble." };
  const old: Record<string, unknown> = { color: one(o.baseColor), seed: one(o.seed) };
  if (o.marbleStyle !== undefined) {
    const style = STYLE_MEMBERS[memberName(one(o.marbleStyle)) ?? ""];
    if (!style) return { error: "marbleStyle must be SwirlMarble, CatseyeMarble, or RibbonMarble." };
    old.style = style;
  }
  if (o.swirlCount !== undefined) old.swirls = one(o.swirlCount);
  if (o.secondColor !== undefined) old.second = one(o.secondColor);
  if (o.version !== undefined) {
    const v = Number(one(o.version));
    if (v !== MARBLE_VERSION) return { error: `version must be ${MARBLE_VERSION}.` };
  }
  const r = parseMarble(old);
  if ("error" in r) return { error: r.error.replace(/^color\b/, "baseColor").replace(/^second\b/, "secondColor").replace(/^style\b/, "marbleStyle").replace(/^swirls\b/, "swirlCount") };
  const name = one(o.name);
  return { spec: r.spec, name: typeof name === "string" && name.trim() ? name.trim() : null };
}

/** The JSON-LD Marble for a spec: only the fields the spec sets, and its name, or the one it gets when nobody names it. */
export function marbleBody(spec: MarbleSpec, name?: string | null) {
  return {
    "@context": ARTIFACT_CONTEXT,
    "@type": "Marble",
    name: name && name.trim() ? name.trim() : marbleName(spec),
    baseColor: spec.color,
    seed: spec.seed,
    ...(spec.style ? { marbleStyle: MEMBER_OF[spec.style] } : {}),
    ...(spec.swirls ? { swirlCount: spec.swirls } : {}),
    ...(spec.second ? { secondColor: spec.second } : {}),
    version: String(spec.v ?? MARBLE_VERSION),
  };
}

const STYLE_NAMES: Record<MarbleStyle, string> = { swirl: "swirl", catseye: "cat's eye", ribbon: "ribbon core" };

/** A plain name for the main color, by hue. */
export function colorName(hex: string): string {
  const [h, s, l] = toHsl(hexToRgb(hex));
  if (s < 0.15 || l > 0.94 || l < 0.08) return l > 0.8 ? "White" : l < 0.2 ? "Black" : "Gray";
  const deg = h * 360;
  if ((deg < 45 || deg >= 345) && l < 0.3) return deg < 20 || deg >= 345 ? "Oxblood" : "Brown";
  const names: [number, string][] = [[15, "Red"], [40, "Orange"], [52, "Amber"], [66, "Yellow"], [90, "Lime"], [150, "Green"], [175, "Teal"], [195, "Cyan"], [240, "Blue"], [260, "Indigo"], [290, "Violet"], [330, "Pink"], [345, "Rose"], [360, "Red"]];
  return names.find(([max]) => deg < max)![1];
}

/** The name a marble gets when nobody names it: its color and its style, such as "Blue swirl". */
export function marbleName(spec: MarbleSpec): string {
  return `${colorName(spec.color)} ${STYLE_NAMES[marbleParams(spec).style]}`;
}

export interface MarbleParams {
  style: MarbleStyle;
  baseKind: "milk" | "clear" | "tint";
  /** sRGB, 0 to 1. */
  base: RGB;
  c1: RGB;
  c2: RGB;
  swirls: 1 | 2;
  /** The glass's own faint color, for clear bases. */
  tint: RGB;
  /** Turns the bands make from one cut line to the other. */
  twist: number;
  /** How far the bands wander off a clean helix. */
  warp: number;
  /** Repeats of the band pattern around the axis. */
  bands: number;
  /** Band widths as a share of one repeat. */
  w1: number;
  w2: number;
  vanes: number;
  vaneRadius: number;
  vaneWidth: number;
  /** White threads in a cage around a handmade core. */
  lattice: number;
  /** The twist axis, as a unit vector; the cut lines sit at its ends. */
  axis: [number, number, number];
  /** A number the shader's noise starts from. */
  noise: number;
}

/** mulberry32: small, fast, and good enough for picking looks. */
export function rng(seed: number) {
  let a = seed >>> 0 || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hexToRgb(hex: string): RGB {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return [0.12, 0.35, 0.25];
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function rgbToHex([r, g, b]: RGB): string {
  return "#" + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");
}

function toHsl([r, g, b]: RGB): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function fromHsl(h: number, s: number, l: number): RGB {
  h = ((h % 1) + 1) % 1;
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const MILK: RGB = [0.95, 0.93, 0.88];
const OXBLOOD: RGB = [0.36, 0.09, 0.07];

function pick<T>(r: () => number, options: [T, number][]): T {
  const total = options.reduce((s, [, w]) => s + w, 0);
  let x = r() * total;
  for (const [v, w] of options) if ((x -= w) < 0) return v;
  return options[options.length - 1]![0];
}

/** A partner for the main color, the way marble makers paired them. */
function partner(r: () => number, c1: RGB, avoidWhite: boolean): RGB {
  const [h, s, l] = toHsl(c1);
  const kind = pick(r, [["white", avoidWhite ? 0 : 3], ["complement", 2], ["analogous", 2.5], ["deep", 1.5], ["oxblood", 1]] as [string, number][]);
  if (kind === "white") return MILK;
  if (kind === "complement") return fromHsl(h + 0.5 + (r() - 0.5) * 0.08, Math.min(1, s * 0.9 + 0.1), 0.35 + r() * 0.3);
  if (kind === "analogous") return fromHsl(h + (r() < 0.5 ? -1 : 1) * (0.07 + r() * 0.06), Math.min(1, s + 0.1), Math.max(0.2, Math.min(0.7, l + (r() - 0.5) * 0.3)));
  if (kind === "deep") return fromHsl(h, Math.min(1, s + 0.1), Math.max(0.12, l * 0.45));
  return OXBLOOD;
}

export function marbleParams(spec: MarbleSpec): MarbleParams {
  const r = rng(spec.seed);
  const c1 = hexToRgb(spec.color);
  const style = spec.style ?? pick<MarbleStyle>(r, [["swirl", 5], ["catseye", 2.5], ["ribbon", 2.5]]);
  const swirls = spec.swirls ?? (r() < 0.55 ? 2 : 1);
  // An axis anywhere on the sphere, so the cut lines face every way.
  const z = r() * 2 - 1;
  const a = r() * Math.PI * 2;
  const axis: [number, number, number] = [Math.sqrt(1 - z * z) * Math.cos(a), z, Math.sqrt(1 - z * z) * Math.sin(a)];
  // Old glass carries a faint color from its sand: clear, aqua, or amber.
  const tint = pick<RGB>(r, [[[0.97, 0.99, 0.98], 5], [[0.86, 0.96, 0.93], 2], [[0.99, 0.94, 0.84], 1]]);
  const noise = r() * 100;

  if (style === "catseye") {
    const c2 = spec.second ? hexToRgb(spec.second) : swirls === 2 ? partner(r, c1, false) : c1;
    return { style, baseKind: "clear", base: tint, c1, c2, swirls, tint, twist: 0.1 + r() * 0.35, warp: 0.04 + r() * 0.08, bands: 1, w1: 0, w2: 0, vanes: r() < 0.6 ? 4 : 3, vaneRadius: 0.5 + r() * 0.18, vaneWidth: 0.05 + r() * 0.05, lattice: 0, axis, noise };
  }

  if (style === "ribbon") {
    const c2 = spec.second ? hexToRgb(spec.second) : swirls === 2 ? partner(r, c1, true) : c1;
    return { style, baseKind: "clear", base: tint, c1, c2, swirls, tint, twist: 0.5 + r() * 0.9, warp: 0.05 + r() * 0.1, bands: 2, w1: 0.05 + r() * 0.05, w2: 0.04 + r() * 0.04, vanes: 2, vaneRadius: 0.42 + r() * 0.14, vaneWidth: 0.26 + r() * 0.16, lattice: r() < 0.65 ? 10 + Math.floor(r() * 10) : 0, axis, noise };
  }

  // Swirl: most are an opaque milky base with the colors on its skin. Some
  // run the colors through clear glass, some lay white over a pale base.
  const baseKind = pick<MarbleParams["baseKind"]>(r, [["milk", 5.5], ["clear", 2.5], ["tint", 2]]);
  const base = baseKind === "milk" ? MILK : baseKind === "clear" ? tint : mix(c1, MILK, 0.6 + r() * 0.2);
  const main = baseKind === "tint" ? mix(c1, [0, 0, 0], 0.15) : c1;
  const c2 = spec.second ? hexToRgb(spec.second) : partner(r, c1, baseKind !== "clear");
  return {
    style,
    baseKind,
    base,
    c1: main,
    c2: baseKind === "tint" && !spec.second && r() < 0.5 ? MILK : c2,
    swirls,
    tint,
    twist: 0.35 + r() * 1.25,
    warp: 0.08 + r() * 0.3,
    bands: 1 + Math.floor(r() * 3),
    w1: swirls === 1 ? 0.3 + r() * 0.25 : 0.2 + r() * 0.2,
    w2: 0.1 + r() * 0.2,
    vanes: 0,
    vaneRadius: 0,
    vaneWidth: 0,
    lattice: 0,
    axis,
    noise,
  };
}
