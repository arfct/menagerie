import * as THREE from "three";

// Color as place (plans/46), the hue-key prototype: a model's accent takes
// the hue of its seat in the field, at render time, from the baked texture
// as it is. In the fragment shader each texel goes to OKLab; texels whose
// hue lies near the type's accent and whose chroma is above the stone
// neutrals' are the accent, and turn to the seat's hue. Lightness, which
// holds the baked light and shade, stays. In "object" mode the stone body
// also takes a light tint of the hue. In "solid" mode the whole object is
// the hue, as one molded plastic, like the found fragments in Tony Cragg's
// floor pieces, and hovering it reveals the white model underneath.

export type ColorMode = "type" | "accent" | "object" | "solid";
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

// The spectrum's ends, from Tailwind's red-500 and blue-600.
const RED = oklch(0xef4444).h;
const BLUE = oklch(0x2563eb).h;

/**
 * The field's hue at a place, t from 0 to 1 along the field. "wheel" turns
 * once around the hue circle from red; "warm" runs red to blue, as the
 * reference photograph does. With `periodic`, t wraps (the infinite field),
 * so "warm" runs there and back and never meets itself at a seam.
 */
export function fieldHue(t: number, span: Span, periodic = false): number {
  // A field with ends (the grid) clamps; one that wraps turns.
  const u = periodic ? ((t % 1) + 1) % 1 : Math.min(1, Math.max(0, t));
  // With ends, the wheel stops short of red again, so the two ends differ.
  if (span === "wheel") return RED + u * Math.PI * 2 * (periodic ? 1 : 0.88);
  const w = periodic ? 1 - Math.abs(2 * u - 1) : u;
  // Red to blue the way a spectrum runs, through orange, yellow, green, and cyan.
  const span_ = ((BLUE - RED + Math.PI * 4) % (Math.PI * 2));
  return RED + w * span_;
}

const GLSL = /* glsl */ `
uniform float uKeyHue;
uniform float uTargetHue;
uniform float uBody;
uniform float uSolid;
uniform float uReveal;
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
  // Near the accent's hue, and well above the stone neutrals' chroma.
  float accent = (1.0 - smoothstep(0.30, 0.50, d)) * smoothstep(0.03, 0.06, chroma);
  float turn = uTargetHue - uKeyHue;
  vec2 turned = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * lab.yz;
  vec2 ab = mix(lab.yz, turned, accent);
  // Object mode: the rest takes a light tint of the hue. Dark parts (the
  // stone-700 to 900 anchors) stay near neutral, since the same chroma reads
  // far stronger at low lightness.
  vec2 body = vec2(cos(uTargetHue), sin(uTargetHue)) * 0.045 * smoothstep(0.45, 0.85, lab.x);
  ab = mix(ab, body, (1.0 - accent) * uBody);
  vec3 tinted = vec3(lab.x, ab);
  // Solid mode: every part is the hue, a mid-tone plastic. Lightness scales
  // down from the baked value, so the bake's light and shade still model
  // the form; the accent sits a step deeper, so the focal detail still reads.
  float solidL = lab.x * mix(0.8, 0.7, accent);
  vec3 solid = vec3(solidL, vec2(cos(uTargetHue), sin(uTargetHue)) * mix(0.11, 0.15, accent) * smoothstep(0.1, 0.5, solidL));
  tinted = mix(tinted, solid, uSolid);
  // Hovered, the white model shows through.
  return mix(clamp(fromOklab(tinted), 0.0, 1.0), rgb, uReveal);
}
`;

/**
 * Gives every mesh of `model` its own material, recolored toward `hue`
 * (radians). The baked map and the shader program are shared; only the
 * uniforms differ, so many seats cost one program. Returns the seat's
 * reveal, 0 to 1, which shows the white model through the color.
 */
export function tintModel(model: THREE.Object3D, keyHex: number, hue: number, mode: Exclude<ColorMode, "type">, reveal = { value: 0 }): { value: number } {
  const keyHue = oklch(keyHex).h;
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = (o.material as THREE.MeshBasicMaterial).clone();
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uKeyHue = { value: keyHue };
      shader.uniforms.uTargetHue = { value: hue };
      shader.uniforms.uBody = { value: mode === "object" ? 1 : 0 };
      shader.uniforms.uSolid = { value: mode === "solid" ? 1 : 0 };
      shader.uniforms.uReveal = reveal;
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${GLSL}`)
        .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb = tintToPlace(diffuseColor.rgb);");
    };
    m.customProgramCacheKey = () => "tint";
    o.material = m;
  });
  return reveal;
}
