import * as THREE from "three";

// Color as place (plans/46), the hue-key prototype: a model's accent takes
// the paint of its seat in the field, at render time, from the baked texture
// as it is. In the fragment shader each texel goes to OKLab; texels whose
// hue lies near the type's accent and whose chroma is above the stone
// neutrals' are the accent. The paints are Quantum's Euclid palette, and
// each takes the light the bake put on the pixel it replaces. In "object" mode the stone body
// also takes a light tint of the hue. In "solid" mode the whole object is
// the hue, as one molded plastic, like the found fragments in Tony Cragg's
// floor pieces, and hovering it crossfades to the white model with its
// accent in the seat's paint.

export type ColorMode = "type" | "accent" | "object" | "solid";
/** The field's span: red to blue ("warm"), or every paint around the wheel. */
export type Span = "wheel" | "warm";

/** OKLCH of an sRGB hex, hue in radians. */
export function oklch(hex: number): { l: number; c: number; h: number } {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const r = lin(((hex >> 16) & 255) / 255);
  const g = lin(((hex >> 8) & 255) / 255);
  const b = lin((hex & 255) / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: Math.atan2(B, A) };
}

/**
 * The paints: each chromatic family's natural step in Quantum's Euclid
 * palette (arfct/quantum, palette/euclid-palette.json, `natural`), the step
 * nearest its gamut cusp and so its most saturated color, in spectrum order.
 * Chartreuse and slate are left out: too gray to read as paint. "warm" runs
 * red to blue; "wheel" goes on through violet and pink back toward red.
 */
const PAINTS = [
  0xff3e2f, // red-600
  0xff7300, // orange-500
  0xf9c12b, // amber-300
  0xf0de74, // yellow-200
  0xccf2a9, // lime-150
  0x80ea7f, // green-250
  0x22cd91, // emerald-400
  0x00cbb7, // teal-400
  0x00dffc, // cyan-300
  0x00acee, // sky-500
  0x0053f8, // blue-750
  0x4d2af0, // indigo-800
  0x801cff, // violet-750
  0xa719ff, // purple-700
  0xea02ff, // fuchsia-600
  0xf53d9a, // pink-600
  0xff2a5b, // rose-600
];
const BLUE_PAINT = 10;

const toLinear = (hex: number) =>
  [16, 8, 0].map((shift) => {
    const v = ((hex >> shift) & 255) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];

const lab = ([r, g, b]: [number, number, number]) => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const linear = ([L, A, B]: number[]): [number, number, number] => {
  const l = (L! + 0.3963377774 * A! + 0.2158037573 * B!) ** 3;
  const m = (L! - 0.1055613458 * A! - 0.0638541728 * B!) ** 3;
  const s = (L! - 0.0894841775 * A! - 1.291485548 * B!) ** 3;
  const c = (v: number) => Math.min(1, Math.max(0, v));
  return [c(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), c(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), c(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
};

/**
 * The field's paint at a place, as linear RGB: the Euclid paints spaced
 * evenly along the field, blended in OKLab between neighbours, so a seat
 * that falls on a family gets exactly its paint. t runs 0 to 1 along the
 * field. With `periodic` (the infinite field and the spiral), t wraps, and
 * "warm" runs there and back so it never meets itself at a seam.
 */
export function fieldPaint(t: number, span: Span, periodic = false): [number, number, number] {
  const u = periodic ? ((t % 1) + 1) % 1 : Math.min(1, Math.max(0, t));
  const w = span === "warm" ? (periodic ? 1 - Math.abs(2 * u - 1) : u) : u;
  // Warm: red to blue. Wheel: every paint, wrapping back to red when periodic.
  const stops = span === "warm" ? BLUE_PAINT : periodic ? PAINTS.length : PAINTS.length - 1;
  const x = w * stops;
  const i = Math.min(Math.floor(x), stops - 1);
  const f = x - i;
  const a = lab(toLinear(PAINTS[i % PAINTS.length]!));
  const b = lab(toLinear(PAINTS[(i + 1) % PAINTS.length]!));
  const [L, A, B] = a.map((v, k) => v + (b[k]! - v) * f) as [number, number, number];
  // Muted, like used plastic left in the sun: the chroma eased back and the
  // lightness lifted a little toward white, the hue kept.
  return linear([L + (1 - L) * FADE_LIFT, A * FADE_CHROMA, B * FADE_CHROMA]);
}

// How far the paints are faded from Euclid's natural steps (plans/46).
const FADE_CHROMA = 0.8;
const FADE_LIFT = 0.04;

/** Relative luminance of an sRGB hex. */
const luminance = (hex: number) => {
  const [r, g, b] = toLinear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// The body's paint before baking: stone-100, the most-used body token (models/STYLE.md).
const BODY_Y = luminance(0xf5f5f4);

const GLSL = /* glsl */ `
uniform float uKeyHue;
uniform float uTargetHue;
uniform float uBody;
uniform float uSolid;
uniform float uReveal;
uniform vec3 uPaint;
uniform float uKeyY;
uniform float uBodyY;
uniform float uAnyHue;
vec3 toOklab(vec3 c) {
  vec3 lms = mat3(0.4122214708, 0.2119034982, 0.0883024619, 0.5363325363, 0.6806995451, 0.2817188376, 0.0514459929, 0.1073969566, 0.6299787005) * c;
  lms = sign(lms) * pow(abs(lms), vec3(1.0 / 3.0));
  return mat3(0.2104542553, 1.9779984951, 0.0259040371, 0.7936177850, -2.4285922050, 0.7827717662, -0.0040720468, 0.4505937099, -0.8086757660) * lms;
}
vec3 fromOklab(vec3 c) {
  vec3 lms = mat3(1.0, 1.0, 1.0, 0.3963377774, -0.1055613458, -0.0894841775, 0.2158037573, -0.0638541728, -1.2914855480) * c;
  lms = lms * lms * lms;
  return mat3(4.0767416621, -1.2684380046, -0.0041960863, -3.3077115913, 2.6097574011, -0.7034186147, 0.2309699292, -0.3413193965, 1.7076147010) * lms;
}
vec3 tintToPlace(vec3 rgb) {
  vec3 lab = toOklab(rgb);
  float chroma = length(lab.yz);
  float hue = atan(lab.z, lab.y);
  float d = abs(mod(hue - uKeyHue + 3.14159265, 6.28318531) - 3.14159265);
  // Near the accent's hue, and well above the stone neutrals' chroma. The
  // palette's accent is its paint dabs, in every hue, so there any color counts.
  float accent = mix(1.0 - smoothstep(0.30, 0.50, d), 1.0, uAnyHue) * smoothstep(0.03, 0.06, chroma);
  // Object mode: the rest takes a light tint of the hue. Dark parts (the
  // stone-700 to 900 anchors) stay near neutral, since the same chroma reads
  // far stronger at low lightness.
  vec2 body = vec2(cos(uTargetHue), sin(uTargetHue)) * 0.045 * smoothstep(0.45, 0.85, lab.x);
  vec3 tinted = clamp(fromOklab(vec3(lab.x, mix(lab.yz, body, (1.0 - accent) * uBody))), 0.0, 1.0);
  // Painting: the bake's light is the baked color over the paint it was
  // baked from (the accent's token, or the stone body's), and the new paint
  // takes that light, so it keeps its full saturation in light and in shade.
  float Y = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  float light = Y / mix(uBodyY, uKeyY, accent);
  // Matte: the models carry no live light, so there is no material to make
  // matte. A dusty plastic's surface scatters a little white where the
  // light is strongest instead, which softens the paint toward chalk there.
  vec3 chalk = vec3(0.07 * smoothstep(0.35, 1.0, light));
  // The accent takes the paint in every colored mode; in solid mode so does
  // everything else, and the accent sits a step deeper so the focal detail reads.
  vec3 paintedAccent = clamp(uPaint * light + chalk, 0.0, 1.0);
  vec3 painted = clamp(uPaint * light * mix(1.0, mix(1.0, 0.62, uSolid), accent) + chalk, 0.0, 1.0);
  vec3 color = mix(tinted, painted, max(accent, uSolid));
  // Hovered, the solid object crossfades to the white model with its accent
  // in the seat's paint. The palette shows its own dabs: its subject is color.
  vec3 hovered = mix(mix(rgb, paintedAccent, accent), rgb, uAnyHue);
  return mix(color, hovered, uReveal);
}
`;

/**
 * Gives every mesh of `model` its own material, recolored toward `hue`
 * (radians). The baked map and the shader program are shared; only the
 * uniforms differ, so many seats cost one program. Returns the seat's
 * reveal, 0 to 1, which crossfades to the white model with a painted accent.
 */
export function tintModel(model: THREE.Object3D, keyHex: number, paint: [number, number, number], mode: Exclude<ColorMode, "type">, reveal = { value: 0 }, anyHue = false): { value: number } {
  const keyHue = oklch(keyHex).h;
  const keyY = luminance(keyHex);
  const hue = Math.atan2(lab(paint)[2]!, lab(paint)[1]!);
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = (o.material as THREE.MeshBasicMaterial).clone();
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uKeyHue = { value: keyHue };
      shader.uniforms.uTargetHue = { value: hue };
      shader.uniforms.uBody = { value: mode === "object" ? 1 : 0 };
      shader.uniforms.uSolid = { value: mode === "solid" ? 1 : 0 };
      shader.uniforms.uReveal = reveal;
      shader.uniforms.uPaint = { value: new THREE.Vector3(...paint) };
      shader.uniforms.uKeyY = { value: keyY };
      shader.uniforms.uBodyY = { value: BODY_Y };
      shader.uniforms.uAnyHue = { value: anyHue ? 1 : 0 };
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${GLSL}`)
        .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb = tintToPlace(diffuseColor.rgb);");
    };
    m.customProgramCacheKey = () => "tint";
    o.material = m;
  });
  return reveal;
}
