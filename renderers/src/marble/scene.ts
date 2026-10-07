import * as THREE from "three";
import { marbleParams, type MarbleParams, type MarbleSpec } from "./params";

// Draws marbles with one shader on a plain sphere. Each fragment refracts
// the view ray into the glass and marches through it: an opaque core takes
// the swirl on its skin, clear glass carries ribbons, vanes, and threads
// as a density field, and the glass absorbs a little of its tint along the
// way. What comes out the back samples the same studio as the reflection,
// so a clear marble shows the room bent upside down, the way glass does.

const VERT = /* glsl */ `
varying vec3 vPos;
void main() {
  vPos = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
precision highp float;
uniform vec3 uCam;
uniform mat3 uToWorld;
uniform vec3 uLight;
uniform vec3 uBase, uC1, uC2, uTint, uEnvTop, uEnvLow, uAxis;
uniform float uCore, uShell, uTwist, uWarp, uBands, uW1, uW2, uHasC2, uNoise;
uniform float uVanes, uVaneR, uVaneW, uLattice, uSteps;
varying vec3 vPos;

vec3 fx, fy;

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }

vec3 local(vec3 q) { return vec3(dot(q, fx), dot(q, fy), dot(q, uAxis)); }

// A soft band on a repeating coordinate.
float band(float u, float c, float w, float f) { float d = abs(fract(u - c + 0.5) - 0.5); return 1.0 - smoothstep(w * 0.5 - f, w * 0.5 + f, d); }

// The swirl: bands that wind from one cut line to the other, wandering with noise and streaked along their length.
vec4 swirl(vec3 q) {
  float th = atan(q.y, q.x) / 6.2831853;
  float w = fbm(q * 1.8 + uNoise) - 0.5;
  float u = (th + uTwist * q.z * 0.5 + uWarp * w) * uBands;
  float st = fbm(vec3(u * 7.0, q.z * 3.0, uNoise));
  float m1 = band(u, 0.0, uW1, 0.01 + 0.07 * st * st);
  float m2 = uHasC2 * band(u, 0.5 + 0.2 * w, uW2, 0.01 + 0.05 * st);
  vec3 c = mix(uBase, uC2, m2);
  c = mix(c, uC1 * (0.8 + 0.4 * st), m1);
  return vec4(c, max(m1, m2));
}

// The same bands floating in clear glass: only their own colors, since the
// base there is the glass itself, and its tint would whiten their edges.
vec4 ribbons(vec3 q) {
  float th = atan(q.y, q.x) / 6.2831853;
  float w = fbm(q * 1.8 + uNoise) - 0.5;
  float u = (th + uTwist * q.z * 0.5 + uWarp * w) * uBands;
  float st = fbm(vec3(u * 7.0, q.z * 3.0, uNoise));
  float m1 = band(u, 0.0, uW1, 0.01 + 0.07 * st * st);
  float m2 = uHasC2 * band(u, 0.5 + 0.2 * w, uW2, 0.01 + 0.05 * st);
  vec3 c = m1 >= m2 ? uC1 * (0.8 + 0.4 * st) : uC2;
  return vec4(c, max(m1, m2));
}

float vanePhase(vec3 q) { return uNoise + uTwist * 3.14159 * q.z + uWarp * (fbm(q * 2.0 + uNoise) - 0.5) * 6.28; }

// Vanes as sheets with crisp edges: cat's eye petals, or the flat twisted
// ribbon of a handmade core. Each step checks every vane's plane (which
// turns with the twist) for a change of sign in the point's distance from
// it; a crossing is found exactly with a few halvings, and it counts if it
// lands on the vane's half of the plane and inside its lens, which is widest
// at the equator and pointed at the cut lines. A sheet seen edge on is a
// longer path through colored glass, so it reads denser.
float planeDist(vec3 q, float off) { float ph = vanePhase(q) + off; return dot(q.xy, vec2(-sin(ph), cos(ph))); }

void crossVanes(vec3 o, vec3 d, float t0, float t1, inout float prev[4], inout vec3 acc, inout vec3 T) {
  vec3 q1 = o + d * t1;
  for (int j = 0; j < 4; j++) {
    if (float(j) >= uVanes) break;
    float off = float(j) * 6.2831853 / uVanes;
    float g = planeDist(q1, off);
    if (t0 >= 0.0 && sign(g) != sign(prev[j])) {
      float lo = t0, hi = t1, glo = prev[j];
      for (int k = 0; k < 6; k++) {
        float mid = 0.5 * (lo + hi);
        float gm = planeDist(o + d * mid, off);
        if (sign(gm) == sign(glo)) { lo = mid; glo = gm; } else hi = mid;
      }
      vec3 qc = o + d * (0.5 * (lo + hi));
      float ph = vanePhase(qc) + off;
      float along = dot(qc.xy, vec2(cos(ph), sin(ph)));
      float extent = uVaneR * max(0.0, 1.0 - qc.z * qc.z);
      if (along > 0.0 && along < extent) {
        float dn = abs(dot(d, vec3(-sin(ph), cos(ph), 0.0)));
        float m = 1.0 - smoothstep(0.75, 1.0, along / extent);
        float al = 1.0 - exp(-uVaneW * 32.0 * m / max(dn, 0.2));
        acc += T * al * (mod(float(j), 2.0) < 0.5 ? uC1 : uC2) * (0.85 + 0.2 * dn);
        T *= 1.0 - al;
      }
    }
    prev[j] = g;
  }
}

// A cage of white threads around a handmade core: a pattern on a sphere of
// radius 0.64, thinner than a march step, so the march finds where it
// crosses that sphere and paints the threads there.
const float CAGE = 0.64;
float threads(vec3 q) {
  float th = atan(q.y, q.x) / 6.2831853;
  return band((th - uTwist * 0.6 * q.z) * uLattice, 0.0, 0.14, 0.03);
}

// The studio: a pale sky over the floor, a darker horizon, a softbox up and to the left, a rim light behind.
vec3 env(vec3 d) {
  vec3 c = mix(uEnvLow, uEnvTop, smoothstep(-0.15, 0.5, d.y));
  c *= 1.0 - 0.4 * exp(-pow(d.y * 7.0, 2.0));
  vec3 L = normalize(vec3(-0.55, 0.75, 0.45));
  vec3 Lx = normalize(cross(L, vec3(0, 1, 0)));
  vec3 Ly = cross(Lx, L);
  vec2 b = vec2(dot(d, Lx), dot(d, Ly)) / max(dot(d, L), 1e-3);
  float box = (1.0 - smoothstep(0.16, 0.24, abs(b.x))) * (1.0 - smoothstep(0.22, 0.3, abs(b.y))) * step(0.0, dot(d, L));
  c += vec3(5.0) * box;
  c += vec3(1.4) * smoothstep(0.93, 0.97, dot(d, normalize(vec3(0.8, 0.3, -0.5))));
  return c;
}

void main() {
  vec3 up = abs(uAxis.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0);
  fx = normalize(cross(up, uAxis));
  fy = cross(uAxis, fx);

  vec3 p = normalize(vPos);
  vec3 rd = normalize(vPos - uCam);
  float cosi = clamp(dot(-rd, p), 0.0, 1.0);
  float F = 0.04 + 0.96 * pow(1.0 - cosi, 5.0);
  vec3 refl = env(uToWorld * reflect(rd, p));
  vec3 rt = refract(rd, p, 1.0 / 1.5);
  float tExit = -2.0 * dot(p, rt);

  // More steps for a marble shown large; interleaved gradient noise staggers
  // where each pixel's steps fall, which reads as fine film grain, not sand.
  const int N = 128;
  float dt = tExit / uSteps;
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 acc = vec3(0.0);
  vec3 T = vec3(1.0);
  vec3 absorb = (1.0 - uTint) * 1.4;
  bool core = false;
  float prevR = 1.0;
  float prevG[4];
  for (int j = 0; j < 4; j++) prevG[j] = 0.0;
  vec3 lo = local(p);
  vec3 ld = local(rt);
  for (int i = 0; i < N; i++) {
    if (float(i) >= uSteps) break;
    vec3 q = p + rt * (float(i) + jitter) * dt;
    float R = length(q);
    vec3 lq = local(q);
    if (R < uCore) {
      vec4 s = swirl(lq / R);
      acc += T * s.rgb * (0.62 + 0.48 * max(dot(q / R, uLight), 0.0));
      T = vec3(0.0);
      core = true;
      break;
    }
    vec4 s = vec4(0.0);
    if (uShell > 0.0 && R > 0.7) { s = ribbons(lq / R); s.a *= uShell * smoothstep(0.7, 0.8, R); }
    if (uVanes > 0.0) crossVanes(lo, ld, i > 0 ? (float(i) - 1.0 + jitter) * dt : -1.0, (float(i) + jitter) * dt, prevG, acc, T);
    if (uLattice > 0.0 && i > 0 && (prevR - CAGE) * (R - CAGE) < 0.0) {
      float f = (prevR - CAGE) / (prevR - R);
      vec3 qc = p + rt * (float(i) - 1.0 + jitter + f) * dt;
      float facing = abs(dot(rt, normalize(qc)));
      float al = 1.0 - exp(-1.6 * threads(local(qc)) / max(facing, 0.2));
      acc += T * al * vec3(0.95, 0.93, 0.88) * (0.85 + 0.25 * dot(normalize(qc), uLight));
      T *= 1.0 - al;
    }
    prevR = R;
    float a = 1.0 - exp(-s.a * 40.0 * dt);
    acc += T * a * s.rgb * (0.78 + 0.32 * dot(q / max(R, 1e-3), uLight));
    T *= (1.0 - a) * exp(-absorb * dt);
  }
  if (!core) {
    vec3 pe = p + rt * tExit;
    vec3 ne = -normalize(pe);
    vec3 ro = refract(rt, ne, 1.5);
    if (dot(ro, ro) < 0.01) ro = reflect(rt, ne);
    acc += T * env(uToWorld * ro);
  }
  gl_FragColor = vec4(mix(acc, refl, F), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// The shadow under each marble, multiplied into the floor, and the light a clear marble focuses inside it.
const DECAL_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SHADOW_FRAG = /* glsl */ `
varying vec2 vUv;
uniform vec2 uOff;
void main() {
  vec2 p = vUv * 4.0 - 2.0;
  float fall = smoothstep(1.15, 0.15, length((p - uOff * 0.55) * vec2(1.0, 1.15)));
  float contact = smoothstep(0.55, 0.0, length(p));
  float d = clamp(fall * 0.32 + contact * 0.35, 0.0, 0.7);
  gl_FragColor = vec4(vec3(1.0 - d), 1.0);
}`;
// On a transparent canvas there is no floor to multiply into, so the shadow is black with its own alpha.
const SHADOW_ALPHA_FRAG = SHADOW_FRAG.replace("gl_FragColor = vec4(vec3(1.0 - d), 1.0);", "gl_FragColor = vec4(0.0, 0.0, 0.0, d);");
const CAUSTIC_FRAG = /* glsl */ `
varying vec2 vUv;
uniform vec2 uOff;
uniform vec3 uColor;
uniform float uAmount;
void main() {
  vec2 p = vUv * 4.0 - 2.0;
  float k = smoothstep(0.42, 0.0, length((p - uOff * 0.62) * vec2(1.0, 1.25)));
  gl_FragColor = vec4(uColor * k * k * uAmount, 1.0);
}`;

const LIGHT = new THREE.Vector3(-0.55, 0.75, 0.45).normalize();
// Where the shadow falls on the floor, one radius below the center, in the decal's own coordinates.
const SHADOW_OFF = new THREE.Vector2(-LIGHT.x / LIGHT.y, LIGHT.z / LIGHT.y);

function color(rgb: [number, number, number]) {
  return new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
}

function uniformsFor(p: MarbleParams, floor: THREE.Color) {
  const clear = p.baseKind === "clear";
  return {
    uCam: { value: new THREE.Vector3() },
    uToWorld: { value: new THREE.Matrix3() },
    uLight: { value: LIGHT.clone() },
    uBase: { value: color(p.base) },
    uC1: { value: color(p.c1) },
    uC2: { value: color(p.c2) },
    uTint: { value: color(p.tint) },
    uEnvTop: { value: new THREE.Color(1.15, 1.15, 1.12) },
    uEnvLow: { value: floor.clone().multiplyScalar(0.85) },
    uAxis: { value: new THREE.Vector3(...p.axis).normalize() },
    uCore: { value: p.style === "swirl" && !clear ? 0.965 : 0 },
    uShell: { value: p.style === "swirl" ? (clear ? 1 : 0) : p.style === "ribbon" ? 0.5 : 0 },
    uTwist: { value: p.twist },
    uWarp: { value: p.warp },
    uBands: { value: p.bands },
    uW1: { value: p.w1 },
    uW2: { value: p.w2 },
    uHasC2: { value: p.swirls === 2 ? 1 : 0 },
    uNoise: { value: p.noise },
    uVanes: { value: p.vanes },
    uVaneR: { value: p.vaneRadius },
    uVaneW: { value: p.vaneWidth },
    uLattice: { value: p.lattice },
    uSteps: { value: 56 },
  };
}

export interface MarbleViewOptions {
  /** Marbles per row; defaults to a near-square grid. */
  columns?: number;
  /** Center to center, in marble radii. */
  spacing?: number;
  /** The floor the marbles reflect, and the background unless `transparent`, as a hex number. */
  floor?: number;
  /** A clear background, with the shadow drawn in black and alpha. */
  transparent?: boolean;
  /** How much of the frame the tray may fill, from 0 to 1. */
  margin?: number;
  /** Draws one frame and stops: no animation and no pointer handling. */
  still?: boolean;
  /** Lets a pointer drag turn the marbles. */
  drag?: boolean;
  onSelect?: (index: number) => void;
}

const LIGHT_INV = new THREE.Matrix4();

/** A marble as a mesh whose shader learns the camera, the light, and its own turn just before each draw. */
function marbleMesh(spec: MarbleSpec, floor: THREE.Color, sphere: THREE.SphereGeometry) {
  const params = marbleParams(spec);
  const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: uniformsFor(params, floor) });
  const mesh = new THREE.Mesh(sphere, material);
  const inv = new THREE.Matrix4();
  const rot = new THREE.Matrix4();
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    const u = material.uniforms;
    inv.copy(mesh.matrixWorld).invert();
    u.uCam!.value.copy(camera.position).applyMatrix4(inv);
    rot.extractRotation(mesh.matrixWorld);
    u.uToWorld!.value.setFromMatrix4(rot);
    u.uLight!.value.copy(LIGHT).applyMatrix4(LIGHT_INV.copy(rot).transpose());
  };
  return { mesh, material, params };
}

export function mountMarbles(container: HTMLElement, specs: MarbleSpec[], opts: MarbleViewOptions = {}) {
  const floor = new THREE.Color(opts.floor ?? 0xeceee4);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: Boolean(opts.transparent), premultipliedAlpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  if (opts.transparent) renderer.setClearColor(0x000000, 0);
  renderer.domElement.style.display = "block";
  renderer.domElement.style.touchAction = opts.drag ? "none" : "auto";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  if (!opts.transparent) scene.background = floor;
  const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 200);

  const cols = opts.columns ?? Math.ceil(Math.sqrt(specs.length));
  const rows = Math.ceil(specs.length / cols);
  const gap = opts.spacing ?? 2.7;
  const sphere = new THREE.SphereGeometry(1, 96, 64);
  const plane = new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2);
  const shadowMat = opts.transparent
    ? new THREE.ShaderMaterial({ vertexShader: DECAL_VERT, fragmentShader: SHADOW_ALPHA_FRAG, uniforms: { uOff: { value: SHADOW_OFF } }, transparent: true, depthWrite: false, toneMapped: false })
    : new THREE.ShaderMaterial({ vertexShader: DECAL_VERT, fragmentShader: SHADOW_FRAG, uniforms: { uOff: { value: SHADOW_OFF } }, blending: THREE.MultiplyBlending, premultipliedAlpha: true, transparent: true, depthWrite: false, toneMapped: false });
  const disposables: { dispose(): void }[] = [sphere, plane, shadowMat];

  const marbles = specs.map((spec, i) => {
    const { mesh, material, params } = marbleMesh(spec, floor, sphere);
    // One marble fills the view, so it gets twice the steps a tray does.
    material.uniforms.uSteps!.value = specs.length === 1 ? 112 : 56;
    disposables.push(material);
    const x = (i % cols - (cols - 1) / 2) * gap;
    const z = (Math.floor(i / cols) - (rows - 1) / 2) * gap;
    mesh.position.set(x, 1, z);
    mesh.userData.index = i;
    // Each marble rests at its own angle and turns slowly about the vertical.
    mesh.rotation.set(0, (spec.seed % 360) * (Math.PI / 180), 0);
    const shadow = new THREE.Mesh(plane, shadowMat);
    shadow.position.set(x, 0.001, z);
    shadow.renderOrder = -2;
    scene.add(shadow, mesh);
    // A clear marble focuses light into its shadow; on a transparent canvas there is no floor to light.
    if (!opts.transparent) {
      const causticMat = new THREE.ShaderMaterial({
        vertexShader: DECAL_VERT,
        fragmentShader: CAUSTIC_FRAG,
        uniforms: { uOff: { value: SHADOW_OFF }, uColor: { value: color(params.c1).lerp(new THREE.Color(1, 1, 1), 0.5) }, uAmount: { value: params.baseKind === "clear" ? 0.55 : 0.08 } },
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      });
      disposables.push(causticMat);
      const caustic = new THREE.Mesh(plane, causticMat);
      caustic.position.set(x, 0.002, z);
      caustic.renderOrder = -1;
      scene.add(caustic);
    }
    return mesh;
  });

  // Fit the tray: the camera looks down at about fifty-five degrees and backs
  // off until every marble's outline sits inside the frame.
  const dir = new THREE.Vector3(0, 1.45, 1).normalize();
  const target = new THREE.Vector3(0, 0.8, 0);
  const margin = opts.margin ?? (specs.length === 1 ? 0.78 : 0.88);
  const halfX = ((cols - 1) * gap) / 2;
  const halfZ = ((rows - 1) * gap) / 2;
  // The outline of each corner marble: its center pushed one radius along the screen's axes.
  const right = new THREE.Vector3(1, 0, 0);
  const up = new THREE.Vector3().crossVectors(dir, right).negate().normalize();
  const corners = [-1, 1].flatMap((sx) => [-1, 1].flatMap((sz) => {
    const c = new THREE.Vector3(sx * halfX, 1, sz * halfZ);
    return [right, up].flatMap((a) => [c.clone().add(a), c.clone().sub(a)]);
  }));
  const ndc = new THREE.Vector3();
  const fits = (d: number) => {
    camera.position.copy(dir).multiplyScalar(d).add(target);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    return corners.every((c) => {
      ndc.copy(c).project(camera);
      return Math.abs(ndc.x) < margin && Math.abs(ndc.y) < margin;
    });
  };
  const fit = () => {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    let lo = 2;
    let hi = 400;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    fits(hi);
  };
  fit();

  const teardown: (() => void)[] = [];
  const dispose = () => {
    for (const t of teardown) t();
    for (const d of disposables) d.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };

  if (opts.still) {
    renderer.render(scene, camera);
    return { canvas: renderer.domElement, dispose };
  }

  const resize = new ResizeObserver(fit);
  resize.observe(container);
  teardown.push(() => resize.disconnect());

  // Drag turns every marble about the axis across the drag, and lets go with a little spin left over.
  const pending = new THREE.Vector2();
  const spin = new THREE.Vector2();
  let dragging = false;
  let last = { x: 0, y: 0 };
  let moved = 0;
  const el = renderer.domElement;
  const onDown = (e: PointerEvent) => {
    dragging = true;
    moved = 0;
    last = { x: e.clientX, y: e.clientY };
    if (opts.drag) el.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    moved += Math.abs(dx) + Math.abs(dy);
    last = { x: e.clientX, y: e.clientY };
    if (opts.drag) pending.add(new THREE.Vector2(dx * 0.01, dy * 0.01));
  };
  const raycaster = new THREE.Raycaster();
  const onUp = (e: PointerEvent) => {
    dragging = false;
    if (moved > 6 || !opts.onSelect) return;
    const rect = el.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), camera);
    const hit = raycaster.intersectObjects(marbles)[0];
    if (hit) opts.onSelect(hit.object.userData.index as number);
  };
  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointermove", onMove);
  el.addEventListener("pointerup", onUp);
  el.style.cursor = opts.onSelect ? "pointer" : opts.drag ? "grab" : "default";
  teardown.push(() => {
    el.removeEventListener("pointerdown", onDown);
    el.removeEventListener("pointermove", onMove);
    el.removeEventListener("pointerup", onUp);
  });

  const camRight = new THREE.Vector3();
  const qx = new THREE.Quaternion();
  const qy = new THREE.Quaternion();
  let frame = 0;
  let prev = performance.now();
  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    camRight.setFromMatrixColumn(camera.matrixWorld, 0);
    if (dragging) spin.copy(pending);
    pending.set(0, 0);
    // Idle: a slow turn about the vertical. Dragged: about the screen's axes.
    qy.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, spin.x + 0.12 * dt);
    qx.setFromAxisAngle(camRight, spin.y);
    for (const mesh of marbles) mesh.quaternion.premultiply(qy).premultiply(qx);
    if (!dragging) spin.multiplyScalar(Math.pow(0.04, dt));
    renderer.render(scene, camera);
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  teardown.push(() => cancelAnimationFrame(frame));

  return { canvas: el, dispose };
}

// Stills are drawn one at a time, each on a canvas of its own that is torn
// down after, so a grid of marbles never holds more than one WebGL context.
let queue: Promise<unknown> = Promise.resolve();

/** A marble as a square PNG on a clear background, with its shadow: the cover a saved marble carries. */
export function drawMarbleStill(spec: MarbleSpec, size = 512): Promise<Blob> {
  const job = queue.then(
    () =>
      new Promise<Blob>((resolve, reject) => {
        const box = document.createElement("div");
        Object.assign(box.style, { position: "fixed", left: "-10000px", top: "0", width: `${size}px`, height: `${size}px` });
        document.body.appendChild(box);
        const view = mountMarbles(box, [spec], { still: true, transparent: true, margin: 0.86 });
        // The canvas is sized in CSS pixels times the device ratio; the cover is `size` either way.
        const out = document.createElement("canvas");
        out.width = out.height = size;
        out.getContext("2d")!.drawImage(view.canvas, 0, 0, size, size);
        view.dispose();
        box.remove();
        out.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png");
      }),
  );
  queue = job.catch(() => undefined);
  return job;
}
