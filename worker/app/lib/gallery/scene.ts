import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { HorizontalBlurShader } from "three/addons/shaders/HorizontalBlurShader.js";
import { VerticalBlurShader } from "three/addons/shaders/VerticalBlurShader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { LOGO_M, LOGO_STOP, LOGO_VIEWBOX } from "../logo";
import { fieldPaint, oklch, tintModel, type ColorMode, type Span } from "./tint";
import { MODEL_URLS } from "./model-urls";
import { GALLERY_TYPES } from "./types";

// A small isometric display case: a miniature per entity type,
// standing on a floor with a soft reflection. The models come from
// models/<key>.glb (see models/STYLE.md), each with its lighting baked in
// by Cycles: soft sun shadows, ambient occlusion, and bounce light. They
// render unlit, so baked matte lighting holds as the camera orbits, and
// they never receive shadows. Their floor shadows are cast live, as hard
// shadows from a directional light aimed along the bake's sun: a light at
// infinite distance, so a model that lifts on hover keeps its shading and
// its shadow slides away across the floor without changing shape.
//
// On the signed-in Gallery (plans/11) the types a person saves render at
// full color and the rest are dimmed: faded toward the floor, with no
// shadow and no reflection. Without a `lit` set, every icon is full color,
// as on the signed-out homepage.
//
// Reflections are a true, full-height flipped clone of each icon, not
// squashed. Left alone, an unsquashed reflection at this steep, fixed
// camera angle would overlap the real object it reflects and look like a
// double exposure — so the reflection's offscreen render target is seeded
// with the real icons' own depth before the reflection is drawn into it,
// and ordinary GPU depth testing hides whatever part of the reflection a
// real object would actually be standing in front of. The result is
// composited onto the canvas at REFLECTION_ALPHA. A two-pass separable blur
// (three.js's own Horizontal/VerticalBlurShader) can soften it first; it is
// off (BLUR_TEXELS = 0) now that the baked models carry their own soft
// shadows, and a faint, sharp mirror reads as a polished floor.

const COLUMNS = 5;
const SPACING = 1.7;
const BG = 0xeceee4; // the light surface token, --md-surface
const ISO_DIR = new THREE.Vector3(1, 1, 1).normalize();

// The floor and the reflection clones each get their own layer so a render
// pass can select exactly one group without mutating objects between
// passes. Real icons stay on the default layer (0) — nothing needs
// tagging just to be "normal", and it's what the depth-seed pass below
// selects.
const LAYER_FLOOR = 1;
// Toward the bake's sun (SUN in models/build.py, converted to three's Y-up axes).
const SUN_DIR = new THREE.Vector3(-6, 7, 3).normalize();
const SHADOW_COLOR = 0x44403c; // stone-700
const SHADOW_OPACITY = 0.3;
const LIFT = 0.16; // how far a hovered model rises
const LIFT_RATE = 14; // per second, for the exponential ease toward the target height
const LAYER_REFLECTION = 2;

// Phyllotaxis (Vogel's model): the nth seed sits at angle n × the golden
// angle and radius c·√n. The first PHYLLO_SKIP seeds are left out so the
// middle stays open for the mark.
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const PHYLLO_C = 1.12;
const PHYLLO_SKIP = 4;
// Each type appears this many times, so the spiral's pattern shows.
const PHYLLO_REPEAT = 5;
const MARK_WIDTH = 3.2;

// Infinite field: a hex lattice on the floor, laid out along U (across the
// screen) and V (down it), wrapping both ways so it never runs out. Each
// seat sits exactly on the lattice with a fixed random turn, and the types
// are shuffled across seats, so it reads as grown rather than ruled.
const ROW_U = new THREE.Vector3(1, 0, -1).normalize();
const ROW_V = new THREE.Vector3(1, 0, 1).normalize();
// The lattice is hexagonal as seen, not on the floor: the isometric view
// shortens V to V_ON_SCREEN of its length, so rows sit that much farther
// apart on the floor for each seat's six neighbors to look equidistant.
const HEX_U = 2.15;
const HEX_YAW = 0.45;
// How many seats fit across the view by default: about one per 200 pixels.
const HEX_SEAT_PX = 200;
// The intro (startIntro): seconds of wait per seat of distance from the view's center, the longest wait, and each object's grow.
const INTRO_SEAT_PX = 200;
const INTRO_STEP = 0.07;
const INTRO_MAX_DELAY = 0.6;
const INTRO_DURATION = 0.5;
// The mark's width on the floor when it takes the field's origin seat.
const HEX_MARK_WIDTH = 2.2;
// While the field moves, the camera leans the way it's dragged, by up to
// TILT_MAX radians in proportion to speed, then eases back to the true
// isometric angle: the projection is the same at rest, and the lean shows
// the miniatures are solid.
const TILT_MAX = 0.16;
const TILT_PER_SPEED = 0.006; // radians per world unit per second
const TILT_RATE = 7; // per second, toward the target lean
const TILT_RECOVER_RATE = 3.5; // per second, easing back to level: half the rate, so twice the time
const TILT_PITCH = 0.25; // the vertical lean, as a share of the horizontal
// How far one unit along V moves on screen, from the isometric angle.
const V_ON_SCREEN = Math.sqrt(1 - 2 / 3);
const HEX_V = (HEX_U * (Math.sqrt(3) / 2)) / V_ON_SCREEN;

const REFLECTION_ALPHA = 0.1;
const BLUR_TEXELS = 0; // spread of the 9-tap kernel, in blur-target texels; 0 composites the sharp reflection

export interface LabelPlacement {
  key: string;
  label: string;
  x: number;
  y: number;
  visible: boolean;
  hovered: boolean;
}

export interface GalleryHandle {
  dispose(): void;
  /** Stops drawing and leaves the last frame up, or draws again. A resize still draws once. */
  setPaused(paused: boolean): void;
}

export interface GalleryOptions {
  /** Keys of the types to show at full color; the rest are dimmed. Omit for all. */
  lit?: ReadonlySet<string>;
  /**
   * How the types are placed. "grid" is the five-wide case; "phyllotaxis"
   * sets them on a golden-angle spiral with its middle left open for the
   * mark; "infinite" repeats every type in screen-aligned rows that scroll
   * without end (wheel or drag).
   */
  layout?: "grid" | "phyllotaxis" | "infinite";
  /** Infinite field: how many seats fit across the view. Defaults to one per HEX_SEAT_PX × spacing pixels, at least three. */
  across?: number;
  /**
   * Infinite field: seat spacing as a share of the default. Below 1 packs the
   * seats closer while each object keeps its size on screen, because the
   * pixels per seat shrink by the same share.
   */
  spacing?: number;
  /** Infinite field: where the origin seat (and the mark) sits, in pixels from the view's center. */
  originOffset?: { x: number; y: number };
  /** Infinite field: whether the camera leans into a drag. On unless false. */
  tilt?: boolean;
  /** Draws shadows without the GPU's depth comparison. The iOS Simulator has none, and shades the whole floor. */
  plainShadows?: boolean;
  /** The mark's ink and accent colors. Default to the light theme's. */
  markColors?: { ink: string; accent: string };
  /** The floor and background color, to sit on the page's own surface. Defaults to the light surface. */
  background?: number;
  /** Called with a type's key when it is clicked or tapped (not dragged), or null for the floor. */
  onSelect?: (key: string | null) => void;
  /** A label set in type beside each object of these types, in the scene: the type's name and a count. */
  labels?: ReadonlyMap<string, { title: string; count: number }>;
  /**
   * What an object's color means (plans/46). "type", the default, keeps each
   * type's accent; "accent" turns the accent to its seat's hue in the field;
   * "object" also tints the body. Dimmed types keep their dimming.
   */
  color?: ColorMode;
  /** The field's hues for "accent" and "object": a full wheel, or red to blue. */
  span?: Span;
  /** Grid and spiral: types in rank order, or sorted by their accent's hue, so the layout itself is a spectrum. */
  order?: "rank" | "hue";
  /**
   * Grid: repeat the types outward to the view's edges in the same pattern,
   * so a color field reads across the whole floor (plans/46). The view stays
   * framed on the grid itself.
   */
  fill?: boolean;
  /**
   * How the field's hue varies: "one", a single gradient, far to near; or
   * "two", across both axes of the floor, by direction from its center (the
   * mark, in the infinite field), a color wheel laid on the floor.
   */
  axes?: "one" | "two";
}

// How far a dimmed type fades toward the floor color, in the encoded output.
const DIM_FADE = 0.74;

/**
 * Fades a dimmed type toward the floor: each fragment is mixed with the
 * floor color after encoding, so the model stays solid (no see-through
 * insides, as opacity would give) and casts no shadow.
 */
function dim(model: THREE.Group, floorColor: number) {
  // The floor in encoded sRGB, the space gl_FragColor is in at this point.
  const channel = (shift: number) => (((floorColor >> shift) & 255) / 255).toFixed(4);
  const rgb = `vec3(${channel(16)}, ${channel(8)}, ${channel(0)})`;
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshBasicMaterial;
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <dithering_fragment>", `gl_FragColor.rgb = mix(gl_FragColor.rgb, ${rgb}, ${DIM_FADE});\n#include <dithering_fragment>`);
    };
    m.customProgramCacheKey = () => "dimmed";
    m.needsUpdate = true;
    o.castShadow = false;
  });
}

/** Loads a type's model: the baked miniature, unlit, casting but never receiving shadows. */
async function loadModel(loader: GLTFLoader, key: string, anisotropy: number) {
  const url = MODEL_URLS[key];
  if (!url) throw new Error(`No model for ${key}`);
  const gltf = await loader.loadAsync(url);
  const model = new THREE.Group();
  model.name = key;
  gltf.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const baked = o.material as THREE.MeshStandardMaterial;
    if (baked.map) baked.map.anisotropy = anisotropy;
    // Double-sided for the same reason as before: the reflection clone's
    // negative scale inverts winding.
    o.material = new THREE.MeshBasicMaterial({ map: baked.map, side: THREE.DoubleSide });
    o.castShadow = true;
    baked.dispose();
  });
  // The files are meshopt-compressed and quantized, so meshes sit under
  // nodes whose transforms dequantize them; keep that hierarchy whole.
  model.add(gltf.scene);
  return model;
}

/** A flipped, full-height clone of `icon` for the reflection layer, anchored at the icon's own base. */
function reflect(icon: THREE.Group): THREE.Group {
  const clone = icon.clone(true);
  clone.scale.set(1, -1, 1);
  clone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    obj.layers.set(LAYER_REFLECTION);
  });
  return clone;
}

function disposeMesh(obj: THREE.Object3D) {
  if (!(obj instanceof THREE.Mesh)) return;
  obj.geometry.dispose();
  const mats: THREE.Material[] = Array.isArray(obj.material) ? obj.material : [obj.material];
  for (const m of mats) {
    (m as THREE.MeshBasicMaterial).map?.dispose();
    m.dispose();
  }
}

/** A full-screen NDC quad plus the orthographic camera to draw it with — the unit every offscreen-to-canvas step in this scene composites through. */
function makeFullscreenQuad(material: THREE.Material) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  camera.position.z = 1;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  scene.add(quad);
  return { scene, camera, quad };
}

/**
 * The mark standing on the floor, turned to face the isometric camera so it
 * reads flat while the miniatures around it read in depth. It sits on the
 * floor layer, so the reflection pass leaves it out.
 */
function floorMark(map: THREE.Texture, width: number): THREE.Group {
  const height = width / 2;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  plane.layers.set(LAYER_FLOOR);
  // The texture's baseline sits about two thirds of the way down. The plane
  // leans back to face the camera, so lift it enough that the letters'
  // feet clear the floor instead of being hidden under it.
  plane.position.y = height * 0.24;
  const mark = new THREE.Group();
  mark.add(plane);
  mark.lookAt(ISO_DIR);
  return mark;
}

/** A small seeded random source (mulberry32), so the field looks the same on every visit. */
/**
 * Deals types to seats so that no seat has a copy of its own type within
 * `radius` seats (plans/46). Seats are dealt in the order given, each taking
 * the least-used type that none of its near seats already holds, ties broken
 * at random, so every type stays about equally common. A preset seat keeps
 * its type. Should every type be taken nearby, a seat takes the one with the
 * fewest copies near; with seventeen types and a radius of 2, that doesn't
 * arise (copies three apart need only seven types on hex rows, nine on a
 * square grid).
 */
function dealTypes(order: number[], seats: number, types: number, distance: (a: number, b: number) => number, radius: number, random: () => number, preset: ReadonlyMap<number, number> = new Map()): number[] {
  const dealt: (number | undefined)[] = new Array(seats);
  const used = new Array<number>(types).fill(0);
  for (const [seat, type] of preset) {
    dealt[seat] = type;
    used[type]!++;
  }
  for (const seat of order) {
    if (dealt[seat] !== undefined) continue;
    const near = new Array<number>(types).fill(0);
    for (let other = 0; other < seats; other++) {
      const t = dealt[other];
      if (t !== undefined && other !== seat && distance(seat, other) <= radius) near[t]!++;
    }
    let best = 0;
    let bestKey = Infinity;
    for (let t = 0; t < types; t++) {
      const key = near[t]! * 1e6 + used[t]! * 1e3 + random();
      if (key < bestKey) {
        bestKey = key;
        best = t;
      }
    }
    dealt[seat] = best;
    used[best]!++;
  }
  return dealt as number[];
}

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The mark, the logo's upright "m.", as a texture to lie on the floor. */
async function markTexture(ink: string, accent: string): Promise<THREE.CanvasTexture> {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  // About as wide as the italic "m." it replaced (370 px), centred, the baseline at 340.
  const scale = 370 / LOGO_VIEWBOX.width;
  ctx.translate((canvas.width - LOGO_VIEWBOX.width * scale) / 2, 340 - 38.88 * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = ink;
  ctx.fill(new Path2D(LOGO_M));
  ctx.fillStyle = accent;
  ctx.fill(new Path2D(LOGO_STOP));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/**
 * A type's label as a texture: its name small, spaced, and uppercase in the
 * accent, the count below in the name's italic, both left-aligned, the way
 * the page sets a type label over a count. Lives in the scene so it scrolls,
 * lifts, and fades with the object it belongs to.
 */
async function labelTexture(title: string, count: number, ink: string, accent: string): Promise<THREE.CanvasTexture> {
  const small = '600 52px "Instrument Sans", system-ui, sans-serif';
  const big = 'italic 400 170px "Libre Baskerville", Baskerville, Georgia, serif';
  try {
    await Promise.all([document.fonts.load(small), document.fonts.load(big)]);
  } catch {
    // The fallbacks are close enough.
  }
  const canvas = document.createElement("canvas");
  canvas.width = LABEL_W;
  canvas.height = LABEL_H;
  const ctx = canvas.getContext("2d")!;
  ctx.textBaseline = "alphabetic";
  ctx.font = small;
  ctx.fillStyle = accent;
  if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "5px";
  ctx.fillText(title.toUpperCase(), 16, 76);
  if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0px";
  ctx.font = big;
  ctx.fillStyle = ink;
  ctx.fillText(String(count), 12, 248);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
const LABEL_W = 768;
const LABEL_H = 288;

export function createGallery(container: HTMLDivElement, onFrame: (labels: LabelPlacement[]) => void, options: GalleryOptions = {}): GalleryHandle {
  const layout = options.layout ?? "grid";
  const spacing = options.spacing ?? 1;
  const hexU = HEX_U * spacing;
  const hexV = HEX_V * spacing;
  const across = options.across ?? Math.max(3, Math.round(container.clientWidth / (HEX_SEAT_PX * spacing)));
  const markInk = options.markColors?.ink ?? "#23241f";
  const markAccent = options.markColors?.accent ?? "#1f5a3f";
  const scene = new THREE.Scene();
  const floorColor = options.background ?? BG;
  const bgColor = new THREE.Color(floorColor);
  scene.background = bgColor;

  const rows = Math.ceil(GALLERY_TYPES.length / COLUMNS);
  const gridWidth = (COLUMNS - 1) * SPACING;
  const gridDepth = (rows - 1) * SPACING;

  let aspect = container.clientWidth / Math.max(1, container.clientHeight);
  // Frustum size is derived from the actual built scene below (see the fit
  // block after the icons are placed), not guessed up front: isometric
  // foreshortening makes a grid's on-screen footprint depend on both its
  // width and depth, not a simple max() of the two.
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  camera.position.copy(ISO_DIR.clone().multiplyScalar(14));
  camera.up.set(0, 1, 0);
  camera.lookAt(0, 0.3, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  const pixelRatio = Math.min(2, window.devicePixelRatio || 1);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Hard-edged, and only re-rendered while something moves (see tick()):
  // the light and the resting models are static, and orbiting the camera
  // doesn't change a shadow map.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = options.plainShadows ? THREE.BasicShadowMap : THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  container.appendChild(renderer.domElement);

  // Large enough for every layout; the infinite rows scroll across it.
  const floorSize = layout === "grid" ? Math.max(gridWidth, gridDepth) + 6 : 400;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(floorSize, floorSize),
    // The same color the models' floor baked to, so objects and their
    // shadows sit on it without a seam.
    new THREE.MeshBasicMaterial({ color: floorColor }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.layers.set(LAYER_FLOOR);
  scene.add(floor);
  // Shadows only: transparent except where the sun is blocked.
  const shadowFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(floorSize, floorSize),
    new THREE.ShadowMaterial({ color: SHADOW_COLOR, opacity: SHADOW_OPACITY, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
  );
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.receiveShadow = true;
  shadowFloor.layers.set(LAYER_FLOOR);
  scene.add(shadowFloor);

  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.castShadow = true;
  const shadowMapSize = Math.min(4096, renderer.capabilities.maxTextureSize);
  sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);
  // Render the (empty) map once now, so the floor never samples a shadow
  // texture that hasn't been allocated yet.
  renderer.shadowMap.needsUpdate = true;

  const rig = new THREE.Group();
  scene.add(rig);
  const reflections = new THREE.Group();
  scene.add(reflections);

  // One per placed model: its reflection, its current lift, and the space
  // it occupies at rest and lifted (reachOf), which keeps it hovered while
  // it rises out from under the pointer. In the infinite layout each type appears many times, so an entry is an
  // instance: `key` is unique (the type's key, then #n), `type` is the type.
  // `local` is the model's box with its base at the origin, so the anchor and
  // reach follow the model wherever it moves. `slot` places an infinite row
  // instance before scrolling.
  type Entry = { key: string; type: string; label: string; model: THREE.Group; reflection: THREE.Group; lift: number; local: THREE.Box3; slot?: { u: number; v: number }; extra?: boolean; reveal?: { value: number }; delay?: number };
  // The grid's own extent, before any fill around it, which the view frames.
  let coreBox: THREE.Box3 | null = null;
  // Scroll offsets along U and V, the targets they ease toward, and the
  // field's period in each direction.
  const entries: Entry[] = [];
  // One texture per labelled type, shared by every seat that repeats it.
  const labelTextures = new Map<string, Promise<THREE.CanvasTexture>>();
  const labelTextureFor = (key: string, spec: { title: string; count: number }) => {
    if (!labelTextures.has(key)) labelTextures.set(key, labelTexture(spec.title, spec.count, markInk, markAccent));
    return labelTextures.get(key)!;
  };
  const scroll = { u: 0, v: 0 };
  // The infinite field's origin seat, which the mark takes, and the mark.
  let originSeat: Entry | null = null;
  let fieldMark: THREE.Group | null = null;
  const wrap = (x: number, p: number) => ((((x + p / 2) % p) + p) % p) - p / 2;
  /**
   * Places every seat at its slot less the scroll, wrapped into the field's
   * period. The mark sits at the unwrapped origin, so it appears once; the
   * origin seat's model hides only while the seat is at that same spot, and
   * stands in for it everywhere the field repeats.
   */
  function positionField() {
    for (const e of entries) {
      if (!e.slot) continue;
      const u = wrap(e.slot.u - scroll.u, period.u);
      const v = wrap(e.slot.v - scroll.v, period.v);
      const p = ROW_U.clone().multiplyScalar(u).addScaledVector(ROW_V, v);
      e.model.position.x = p.x;
      e.model.position.z = p.z;
      e.reflection.position.x = p.x;
      e.reflection.position.z = p.z;
      if (e === originSeat) {
        const atOrigin = Math.abs(u + scroll.u) < 1e-6 && Math.abs(v + scroll.v) < 1e-6;
        e.model.visible = !atOrigin || !fieldMark;
        e.reflection.visible = e.model.visible;
      }
    }
    if (fieldMark) {
      const p = ROW_U.clone().multiplyScalar(-scroll.u).addScaledVector(ROW_V, -scroll.v);
      fieldMark.position.set(p.x, 0, p.z);
    }
  }
  const tilt = { yaw: 0, pitch: 0 };
  const cameraTarget = new THREE.Vector3(0, 0.3, 0);
  const cameraRest = camera.position.clone().sub(cameraTarget);
  const yawQ = new THREE.Quaternion();
  const pitchQ = new THREE.Quaternion();
  const scrollTarget = { u: 0, v: 0 };
  const period = { u: 0, v: 0 };
  // Infinite field: how far along U and V one view reaches, so the color field (plans/46) spans a view.
  let viewV = 0;
  let viewU = 0;
  const reachOf = (e: Entry) => {
    const box = e.local.clone().translate(new THREE.Vector3(e.model.position.x, 0, e.model.position.z));
    box.max.y += LIFT;
    return box;
  };

  // The frustum is fitted to the built rig once the models load (see fit()).
  let frustumHalfW = 4;
  let frustumHalfH = 3;

  // Fit the orthographic frustum to the built rig: project every corner of
  // its bounding box (padded upward for floating labels) into camera space
  // and size the frustum to the resulting extent, so the grid fills the
  // view at any aspect ratio instead of floating in an oversized floor.
  function fit() {
    if (layout === "infinite") {
      // Width governs: `across` seats fill the view.
      frustumHalfW = (across * hexU) / 2;
      frustumHalfH = 0;
      return;
    }
    camera.updateMatrixWorld(true);
    const box = coreBox?.clone() ?? new THREE.Box3().setFromObject(rig);
    box.max.y += 0.7;
    const pad = 1.1;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const corner = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
      corner.applyMatrix4(camera.matrixWorldInverse);
      minX = Math.min(minX, corner.x);
      maxX = Math.max(maxX, corner.x);
      minY = Math.min(minY, corner.y);
      maxY = Math.max(maxY, corner.y);
    }
    frustumHalfW = ((maxX - minX) / 2) * pad;
    frustumHalfH = ((maxY - minY) / 2) * pad;
  }

  // Aim the sun at the grid's center and fit its shadow camera around every
  // model, lifted or not, in the light's own view space.
  function fitSun() {
    const box = new THREE.Box3().setFromObject(rig);
    box.max.y += LIFT;
    const center = box.getCenter(new THREE.Vector3()).setY(0);
    sun.target.position.copy(center);
    sun.position.copy(center).addScaledVector(SUN_DIR, 20);
    sun.updateMatrixWorld(true);
    sun.target.updateMatrixWorld(true);
    const view = new THREE.Matrix4().lookAt(sun.position, center, new THREE.Vector3(0, 1, 0)).setPosition(sun.position).invert();
    const lo = new THREE.Vector3(Infinity, Infinity, Infinity);
    const hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
    const corner = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(view);
      lo.min(corner);
      hi.max(corner);
    }
    Object.assign(sun.shadow.camera, { left: lo.x - 0.2, right: hi.x + 0.2, bottom: lo.y - 0.2, top: hi.y + 0.2, near: -hi.z - 1, far: -lo.z + 1 });
    sun.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
  }

  let disposed = false;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  Promise.all(GALLERY_TYPES.map((t) => loadModel(loader, t.key, anisotropy))).then((models) => {
    if (disposed) {
      for (const m of models) m.traverse(disposeMesh);
      return;
    }
    // The types in the order the grid and spiral lay them out (plans/46):
    // by rank, or by their accent's hue, starting from red.
    const sequence = GALLERY_TYPES.map((_, i) => i);
    if (options.order === "hue") {
      const red = oklch(0xef4444).h;
      const turn = (i: number) => (((oklch(GALLERY_TYPES[i]!.color).h - red) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      sequence.sort((a, b) => turn(a) - turn(b));
    }
    const place = (t: (typeof GALLERY_TYPES)[number], model: THREE.Group, key: string, x: number, z: number, slot?: Entry["slot"]) => {
      model.name = key;
      model.position.set(x, 0, z);
      rig.add(model);
      // model.clone() inside reflect() carries its position, so the
      // clone's local origin, where the flip happens, sits at this
      // model's own base on the floor, not at the world origin.
      const reflection = reflect(model);
      reflections.add(reflection);
      if (options.lit && !options.lit.has(t.key)) {
        dim(model, floorColor);
        reflection.visible = false;
      }
      const local = new THREE.Box3().setFromObject(model).translate(new THREE.Vector3(-x, 0, -z));
      entries.push({ key, type: t.key, label: t.label, model, reflection, lift: 0, local, slot });
    };
    // The labels, a plaque per seat leaning back to face the camera like the
    // mark, its left edge at the object's middle and its foot just above its
    // top. Each is a child of its model, so it scrolls and lifts with it, and
    // is added only after every seat is placed: the repeated seats clone the
    // first model of their type, and a plaque added earlier would be cloned
    // and reflected along with it.
    const addLabels = () => {
      for (const e of entries) {
        const spec = options.labels?.get(e.type);
        if (!spec) continue;
        const width = hexU * 0.95;
        const height = (width * LABEL_H) / LABEL_W;
        const plaque = new THREE.Group();
        plaque.position.set(0, e.local.max.y + 0.05, 0);
        e.model.updateWorldMatrix(true, false);
        plaque.lookAt(ISO_DIR);
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0 }));
        plane.position.set(width / 2 - 0.08, height / 2, 0);
        plaque.add(plane);
        e.model.add(plaque);
        labelTextureFor(e.type, spec).then((map) => {
          if (disposed) return;
          const m = plane.material as THREE.MeshBasicMaterial;
          m.map = map;
          m.opacity = 1;
          m.needsUpdate = true;
        });
      }
    };
    /**
     * Color as place (plans/46): each seat's accent, or its whole object,
     * takes the field's hue where it stands. The hue is the seat's, fixed as
     * the field moves: along the rows of the infinite field (wrapping, so
     * there is no seam), around the spiral, or far to near across the grid,
     * which is up to down on screen.
     */
    const colorByPlace = () => {
      const mode = options.color ?? "type";
      if (mode === "type") return;
      const span = options.span ?? "warm";
      const depth = (e: Entry) => e.model.position.x + e.model.position.z;
      // The grid's own seats set the field's ends; a fill beyond them holds the end hues.
      const core = entries.filter((e) => !e.extra);
      const near = Math.max(...core.map(depth));
      const far = Math.min(...core.map(depth));
      for (const e of entries) {
        if (options.lit && !options.lit.has(e.type)) continue;
        const { x, z } = e.model.position;
        // The infinite field repeats its hues a whole number of times per
        // period, so one view spans the field (red to blue, or one wheel)
        // and the wrap never shows a seam.
        const cycles = Math.max(1, Math.round(period.v / (viewV * (span === "warm" ? 2 : 1) || period.v)));
        const t =
          // Phased so the origin row sits mid-field: red at the view's top, blue at its foot.
          layout === "infinite" && e.slot ? (cycles * e.slot.v) / period.v + (span === "warm" ? 0.25 : 0)
          : layout === "phyllotaxis" ? (Math.atan2(z, x) + Math.PI) / (Math.PI * 2)
          : (depth(e) - far) / Math.max(1e-6, near - far);
        // Two axes: the hue turns with the direction from the floor's center,
        // measured on screen and clockwise from straight up, so red sits
        // above the center and the wheel runs through right, foot, and left.
        const across = (x - z) / Math.SQRT2;
        const down = ((x + z) / Math.SQRT2) * V_ON_SCREEN;
        // In the infinite field a direction from the center would break at the
        // wrap, so two gradients cross there instead, down the rows and across
        // them, each a whole number of times per period: the field is diamonds
        // of color, and the wrap never shows a seam.
        const tri = (s: number) => 1 - Math.abs(2 * (((s % 1) + 1) % 1) - 1);
        const crossing = () => {
          const cyclesU = Math.max(1, Math.round(period.u / (viewU || period.u)));
          const cyclesV = Math.max(1, Math.round(period.v / (viewV || period.v)));
          const mean = 0.5 * (tri((cyclesV * e.slot!.v) / period.v + 0.25) + tri((cyclesU * e.slot!.u) / period.u + 0.25));
          // A mean of two gradients crowds toward the middle of the span;
          // stretched, the ends (red and blue) get regions of their own.
          return Math.min(1, Math.max(0, (mean - 0.5) * 1.8 + 0.5));
        };
        const paint =
          options.axes !== "two" ? fieldPaint(t, span, layout !== "grid")
          : layout === "infinite" && e.slot ? fieldPaint(crossing(), span, false)
          : fieldPaint((Math.atan2(across, -down) / (Math.PI * 2) + 1) % 1, span, true);
        // The palette's accent is its dabs, in every hue (anyHue), so their light
        // is read against a mid gray rather than one dab's color.
        const anyHue = e.type === "palette";
        const key = anyHue ? 0xa0a0a0 : GALLERY_TYPES.find((g) => g.key === e.type)!.color;
        // The model and its reflection share one reveal, so both crossfade together on hover in solid mode.
        e.reveal = tintModel(e.model, key, paint, mode, undefined, anyHue);
        tintModel(e.reflection, key, paint, mode, e.reveal, anyHue);
      }
    };
    if (layout === "infinite") {
      // Enough seats to cover the view with room to wrap: an even number of
      // rows, so the hex offset of odd rows survives the wrap.
      const tall = Math.max(0.5, container.clientHeight / Math.max(1, container.clientWidth));
      const cols = across + 4;
      const visibleRows = (across * hexU * tall) / V_ON_SCREEN / hexV;
      viewV = visibleRows * hexV;
      viewU = across * hexU;
      const rowCount = Math.ceil((visibleRows + 4) / 2) * 2;
      period.u = cols * hexU;
      period.v = rowCount * hexV;
      const random = seeded(7);
      // Every type about equally often, and no type within two seats of a
      // copy of itself, counted across the wrap too, so it holds as the field
      // scrolls. Odd rows sit half a seat right ("odd-r" hex offsets).
      const hexDistance = (a: number, b: number) => {
        const r1 = Math.floor(a / cols);
        const c1 = a % cols;
        let best = Infinity;
        for (const dr of [-rowCount, 0, rowCount]) {
          for (const dc of [-cols, 0, cols]) {
            const r2 = Math.floor(b / cols) + dr;
            const c2 = (b % cols) + dc;
            const q1 = c1 - (r1 - (r1 & 1)) / 2;
            const q2 = c2 - (r2 - (r2 & 1)) / 2;
            const dq = q2 - q1;
            const dz = r2 - r1;
            best = Math.min(best, (Math.abs(dq) + Math.abs(dq + dz) + Math.abs(dz)) / 2);
          }
        }
        return best;
      };
      const seatCount = cols * rowCount;
      const order = dealTypes(Array.from({ length: seatCount }, (_, k) => k), seatCount, GALLERY_TYPES.length, hexDistance, 2, random);
      // Shift the lattice so the middle seat sits exactly at the origin; the
      // mark takes that seat.
      const r0 = rowCount / 2;
      const c0 = Math.floor(cols / 2);
      const u0 = (c0 + (r0 % 2 ? 0.5 : 0)) * hexU - period.u / 2;
      const v0 = r0 * hexV - period.v / 2;
      const used = new Set<number>();
      for (let r = 0; r < rowCount; r++) {
        for (let c = 0; c < cols; c++) {
          const k = r * cols + c;
          const i = order[k]!;
          const model = used.has(i) ? models[i]!.clone(true) : models[i]!;
          used.add(i);
          const u = (c + (r % 2 ? 0.5 : 0)) * hexU - period.u / 2 - u0;
          const v = r * hexV - period.v / 2 - v0;
          model.rotation.y = (random() - 0.5) * 2 * HEX_YAW;
          const p = ROW_U.clone().multiplyScalar(u).addScaledVector(ROW_V, v);
          place(GALLERY_TYPES[i]!, model, `${GALLERY_TYPES[i]!.key}#${k}`, p.x, p.z, { u, v });
          if (r === r0 && c === c0) originSeat = entries[entries.length - 1]!;
        }
      }
      markTexture(markInk, markAccent).then((map) => {
        if (disposed) return map.dispose();
        fieldMark = floorMark(map, HEX_MARK_WIDTH * Math.max(0.8, spacing));
        scene.add(fieldMark);
        positionField();
      });
      positionField();
    } else if (layout === "phyllotaxis") {
      // Seeds cycle through the types in rank order, PHYLLO_REPEAT times over.
      for (let k = 0; k < GALLERY_TYPES.length * PHYLLO_REPEAT; k++) {
        const i = sequence[k % GALLERY_TYPES.length]!;
        const n = PHYLLO_SKIP + k;
        const a = n * GOLDEN_ANGLE;
        const r = PHYLLO_C * Math.sqrt(n);
        const model = k < GALLERY_TYPES.length ? models[i]! : models[i]!.clone(true);
        place(GALLERY_TYPES[i]!, model, `${GALLERY_TYPES[i]!.key}#${k}`, r * Math.cos(a), r * Math.sin(a));
      }
      // The mark lies on the floor in the open middle, turned to read across the screen.
      markTexture(markInk, markAccent).then((map) => {
        if (disposed) return map.dispose();
        scene.add(floorMark(map, MARK_WIDTH));
      });
    } else {
      const seat = (col: number, row: number) => [(col - (COLUMNS - 1) / 2) * SPACING, (row - (rows - 1) / 2) * SPACING] as const;
      sequence.forEach((i, n) => place(GALLERY_TYPES[i]!, models[i]!, GALLERY_TYPES[i]!.key, ...seat(n % COLUMNS, Math.floor(n / COLUMNS))));
      if (options.fill) {
        coreBox = new THREE.Box3().setFromObject(rig);
        // Rings of repeats around the grid, enough to reach past a wide
        // view's edges at the grid's own framing. The grid keeps its order;
        // the rings are dealt so no type sits within two seats of a copy of
        // itself, across or diagonally, nearest rings first.
        const ring = 4;
        const n0 = GALLERY_TYPES.length;
        const width = COLUMNS + 2 * ring;
        const cells: { col: number; row: number }[] = [];
        for (let row = -ring; row < rows + ring; row++) for (let col = -ring; col < COLUMNS + ring; col++) cells.push({ col, row });
        const index = (col: number, row: number) => (row + ring) * width + (col + ring);
        const preset = new Map(sequence.map((i, n) => [index(n % COLUMNS, Math.floor(n / COLUMNS)), i] as const));
        const chebyshev = (a: number, b: number) => Math.max(Math.abs(cells[a]!.col - cells[b]!.col), Math.abs(cells[a]!.row - cells[b]!.row));
        const middle = { col: (COLUMNS - 1) / 2, row: (rows - 1) / 2 };
        const outward = cells.map((_, k) => k).sort((a, b) => Math.hypot(cells[a]!.col - middle.col, cells[a]!.row - middle.row) - Math.hypot(cells[b]!.col - middle.col, cells[b]!.row - middle.row));
        const dealt = dealTypes(outward, cells.length, n0, chebyshev, 2, seeded(11), preset);
        let k = 0;
        cells.forEach(({ col, row }, c) => {
          if (preset.has(c)) return;
          const i = dealt[c]!;
          place(GALLERY_TYPES[i]!, models[i]!.clone(true), `${GALLERY_TYPES[i]!.key}#fill${k++}`, ...seat(col, row));
          entries[entries.length - 1]!.extra = true;
        });
      }
    }
    colorByPlace();
    addLabels();
    fit();
    fitSun();
    resize();
    // Start with the origin where the page wants it, then place the field.
    if (layout === "infinite" && options.originOffset) {
      scroll.u = scrollTarget.u = -options.originOffset.x * perPixelU();
      scroll.v = scrollTarget.v = -options.originOffset.y * perPixelV();
      positionField();
      renderer.shadowMap.needsUpdate = true;
    }
    startIntro();
  });

  /**
   * The objects grow up out of the floor from the middle outwards, as a
   * collection's grid comes in (lib/reveal.ts): each waits in proportion to
   * its distance on screen from the mark (the infinite field's origin, which
   * the page places clear of its text) or else the view's center, the
   * nearest at once. Reduced motion shows them as they are.
   */
  let introStart: number | null = null;
  function startIntro() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || entries.length === 0) return;
    camera.updateMatrixWorld();
    const w = container.clientWidth;
    const h = container.clientHeight;
    const at = new THREE.Vector3();
    const onScreen = (x: number, z: number) => {
      at.set(x, 0, z).project(camera);
      return { x: at.x * 0.5 * w, y: at.y * 0.5 * h };
    };
    const middle = layout === "infinite" && originSeat ? onScreen(originSeat.model.position.x, originSeat.model.position.z) : { x: 0, y: 0 };
    const distances = entries.map((e) => {
      const p = onScreen(e.model.position.x, e.model.position.z);
      return Math.hypot(p.x - middle.x, p.y - middle.y) / INTRO_SEAT_PX;
    });
    const nearest = Math.min(...distances);
    entries.forEach((e, i) => {
      e.delay = Math.min(INTRO_MAX_DELAY, (distances[i]! - nearest) * INTRO_STEP);
      growTo(e, 0);
    });
    introStart = performance.now() / 1000;
  }
  function growTo(e: Entry, s: number) {
    // Never zero: a zero scale makes a matrix that can't be inverted.
    const k = Math.max(s, 1e-4);
    e.model.scale.setScalar(k);
    e.reflection.scale.set(k, -k, k);
  }
  /** Advances the intro; false once every object is at full size. */
  function growIntro(): boolean {
    if (introStart === null) return false;
    const t = performance.now() / 1000 - introStart;
    let running = false;
    for (const e of entries) {
      const p = Math.min(1, Math.max(0, (t - (e.delay ?? 0)) / INTRO_DURATION));
      if (p < 1) running = true;
      // Ease out with a slight overshoot, so each object settles into place.
      const q = p - 1;
      growTo(e, 1 + 2.2 * q * q * q + 1.2 * q * q);
    }
    if (!running) introStart = null;
    return true;
  }

  // Interaction stays available, but nothing moves on its own: the camera
  // only changes if someone drags it.
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.25, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.autoRotate = false;
  controls.minPolarAngle = Math.PI * 0.18;
  controls.maxPolarAngle = Math.PI * 0.42;
  controls.enablePan = false;
  controls.minZoom = 0.55;
  controls.maxZoom = 2.2;
  controls.enabled = layout !== "infinite";
  controls.update();

  // Hover: raycast the real icons (not their reflections) against the
  // pointer, and walk up from whatever was hit to the icon Group directly
  // under `rig` — loadModel() names that group after the type's own key,
  // so no separate lookup table is needed.
  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2(-2, -2);
  let hoveredKey: string | null = null;
  function iconKeyAt(pointerX: number, pointerY: number): string | null {
    pointerNDC.set(pointerX, pointerY);
    raycaster.setFromCamera(pointerNDC, camera);
    for (const hit of raycaster.intersectObjects(rig.children, true)) {
      let o: THREE.Object3D | null = hit.object;
      while (o && o.parent !== rig) o = o.parent;
      if (o?.visible) return o.name;
    }
    // A lifted model stays hovered while the pointer is over the space it
    // rose from or into, so it doesn't drop the moment it clears the pointer.
    const held = entries.find((e) => e.key === hoveredKey);
    return held && raycaster.ray.intersectsBox(reachOf(held)) ? held.key : null;
  }
  function onPointerMove(e: PointerEvent) {
    const rect = renderer.domElement.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    hoveredKey = iconKeyAt(x, y);
    renderer.domElement.style.cursor = hoveredKey ? "pointer" : "";
  }
  function onPointerLeave() {
    hoveredKey = null;
    renderer.domElement.style.cursor = "";
  }
  // A click is a press and release that barely moved; a drag orbits instead.
  let downAt: { x: number; y: number } | null = null;
  function onPointerDown(e: PointerEvent) {
    downAt = { x: e.clientX, y: e.clientY };
  }
  function onPointerUp(e: PointerEvent) {
    if (!downAt || !options.onSelect) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
    downAt = null;
    if (moved > 6) return;
    onPointerMove(e);
    options.onSelect(entries.find((x) => x.key === hoveredKey)?.type ?? null);
  }
  renderer.domElement.addEventListener("pointermove", onPointerMove);
  renderer.domElement.addEventListener("pointerleave", onPointerLeave);
  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("pointerup", onPointerUp);

  // The infinite field scrolls instead of orbiting: the wheel (or a
  // trackpad's two axes) and a drag move across U and down V, in world units.
  const perPixelU = () => (camera.right - camera.left) / camera.zoom / Math.max(1, container.clientWidth);
  const perPixelV = () => (camera.top - camera.bottom) / camera.zoom / Math.max(1, container.clientHeight) / V_ON_SCREEN;
  let dragFrom: { x: number; y: number } | null = null;
  // Pinch to zoom: a trackpad pinch (a wheel with ctrlKey, or Safari's
  // gesture events) or two fingers. It zooms in from the resting view, not
  // out: the field holds only the seats one view needs, with room to wrap.
  // The point under the pinch stays put, as the scroll moves to hold it.
  let zoomTarget = 1;
  const ZOOM_MAX = 2.5;
  const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(1, z));
  function zoomAt(next: number, clientX: number, clientY: number) {
    const z0 = zoomTarget;
    const z1 = clampZoom(next);
    if (z1 === z0) return;
    const rect = renderer.domElement.getBoundingClientRect();
    const px = clientX - (rect.left + rect.width / 2);
    const py = clientY - (rect.top + rect.height / 2);
    const spanU = (camera.right - camera.left) / Math.max(1, container.clientWidth);
    const spanV = (camera.top - camera.bottom) / Math.max(1, container.clientHeight) / V_ON_SCREEN;
    scrollTarget.u += px * spanU * (1 / z0 - 1 / z1);
    scrollTarget.v += py * spanV * (1 / z0 - 1 / z1);
    zoomTarget = z1;
  }
  let gestureBase: number | null = null;
  function onGestureStart(e: Event) {
    e.preventDefault();
    gestureBase = zoomTarget;
  }
  function onGestureChange(e: Event) {
    e.preventDefault();
    const g = e as Event & { scale: number; clientX: number; clientY: number };
    if (gestureBase !== null) zoomAt(gestureBase * g.scale, g.clientX, g.clientY);
  }
  function onGestureEnd(e: Event) {
    e.preventDefault();
    gestureBase = null;
  }
  // Two fingers: the distance between them, against where it started.
  const touches = new Map<number, { x: number; y: number }>();
  let pinch: { dist: number; zoom: number } | null = null;
  const touchSpread = () => {
    const [a, b] = [...touches.values()];
    return { dist: Math.hypot(a!.x - b!.x, a!.y - b!.y), x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 };
  };
  function onWheel(e: WheelEvent) {
    e.preventDefault();
    if (e.ctrlKey) {
      if (gestureBase === null) zoomAt(zoomTarget * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
      return;
    }
    const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
    const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
    scrollTarget.u += dx * perPixelU();
    scrollTarget.v += dy * perPixelV();
  }
  function onDragStart(e: PointerEvent) {
    renderer.domElement.setPointerCapture(e.pointerId);
    if (e.pointerType === "touch") touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) {
      // A second finger turns the drag into a pinch.
      pinch = { dist: Math.max(1, touchSpread().dist), zoom: zoomTarget };
      dragFrom = null;
      return;
    }
    if (!pinch) dragFrom = { x: e.clientX, y: e.clientY };
  }
  function onDragMove(e: PointerEvent) {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && touches.size === 2) {
      const { dist, x, y } = touchSpread();
      zoomAt(pinch.zoom * (dist / pinch.dist), x, y);
      return;
    }
    if (!dragFrom) return;
    scrollTarget.u -= (e.clientX - dragFrom.x) * perPixelU();
    scrollTarget.v -= (e.clientY - dragFrom.y) * perPixelV();
    dragFrom = { x: e.clientX, y: e.clientY };
  }
  function onDragEnd(e: PointerEvent) {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    dragFrom = null;
  }
  if (layout === "infinite") {
    renderer.domElement.addEventListener("wheel", onWheel, { passive: false });
    renderer.domElement.addEventListener("pointerdown", onDragStart);
    renderer.domElement.addEventListener("pointermove", onDragMove);
    renderer.domElement.addEventListener("pointerup", onDragEnd);
    renderer.domElement.addEventListener("pointercancel", onDragEnd);
    renderer.domElement.addEventListener("gesturestart", onGestureStart);
    renderer.domElement.addEventListener("gesturechange", onGestureChange);
    renderer.domElement.addEventListener("gestureend", onGestureEnd);
    renderer.domElement.style.touchAction = "none";
  }

  // Reflection pipeline: one full-resolution target the reflection clones
  // render into (depth-seeded first, see tick() below), and two smaller
  // targets that ping-pong a two-pass separable blur before the result is
  // composited onto the canvas.
  const w0 = container.clientWidth * pixelRatio;
  const h0 = Math.max(1, container.clientHeight * pixelRatio);
  const reflectionTarget = new THREE.WebGLRenderTarget(w0, h0, { depthBuffer: true, stencilBuffer: false });
  const blurScale = 0.5;
  const blurTargetA = new THREE.WebGLRenderTarget(Math.max(1, w0 * blurScale), Math.max(1, h0 * blurScale), { depthBuffer: false });
  const blurTargetB = new THREE.WebGLRenderTarget(Math.max(1, w0 * blurScale), Math.max(1, h0 * blurScale), { depthBuffer: false });

  const hBlurMaterial = new THREE.ShaderMaterial({ ...HorizontalBlurShader, depthTest: false, depthWrite: false });
  const vBlurMaterial = new THREE.ShaderMaterial({ ...VerticalBlurShader, depthTest: false, depthWrite: false });
  const hBlurQuad = makeFullscreenQuad(hBlurMaterial);
  const vBlurQuad = makeFullscreenQuad(vBlurMaterial);

  const compositeMaterial = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, opacity: REFLECTION_ALPHA });
  const compositeQuad = makeFullscreenQuad(compositeMaterial);

  let drawn = { w: -1, h: -1 };
  function resize() {
    const w = container.clientWidth;
    const h = Math.max(1, container.clientHeight);
    if (w === drawn.w && h === drawn.h) return;
    drawn = { w, h };
    aspect = w / h;
    // "Contain" fit: whichever dimension is the binding constraint at this
    // aspect ratio sets the frustum size, so the whole rig always fits.
    const size = Math.max(frustumHalfH, frustumHalfW / aspect);
    camera.left = -size * aspect;
    camera.right = size * aspect;
    camera.top = size;
    camera.bottom = -size;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    const rw = w * pixelRatio;
    const rh = h * pixelRatio;
    reflectionTarget.setSize(rw, rh);
    const bw = Math.max(1, rw * blurScale);
    const bh = Math.max(1, rh * blurScale);
    blurTargetA.setSize(bw, bh);
    blurTargetB.setSize(bw, bh);
    hBlurMaterial.uniforms.h.value = BLUR_TEXELS / bw;
    vBlurMaterial.uniforms.v.value = BLUR_TEXELS / bh;
    // setSize clears the canvas, and a ResizeObserver runs after this frame's
    // draw but before its paint: draw again now, or the page paints a blank
    // canvas for every step of a window resize.
    if (running) frame();
  }
  let running = false;
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  const projected = new THREE.Vector3();
  const timer = new THREE.Timer();
  let raf = 0;
  function tick() {
    raf = requestAnimationFrame(tick);
    frame();
  }
  function frame() {
    controls.update();

    // Ease each model toward its target height; its reflection mirrors it
    // below the floor. The shadow map re-renders only on frames where
    // something moved.
    timer.update();
    const dt = Math.min(timer.getDelta(), 0.1);
    const ease = 1 - Math.exp(-dt * LIFT_RATE);

    // Infinite field: ease toward the scroll target, and wrap each seat back
    // into the field's period along U and V so it never runs out.
    let speedU = 0;
    let speedV = 0;
    if (layout === "infinite" && period.u > 0 && (Math.abs(scrollTarget.u - scroll.u) > 1e-4 || Math.abs(scrollTarget.v - scroll.v) > 1e-4)) {
      const k = 1 - Math.exp(-dt * 12);
      const du = (scrollTarget.u - scroll.u) * k;
      const dv = (scrollTarget.v - scroll.v) * k;
      scroll.u += du;
      scroll.v += dv;
      if (dt > 0) {
        speedU = du / dt;
        speedV = dv / dt;
      }
      positionField();
      renderer.shadowMap.needsUpdate = true;
    }
    // Ease the zoom toward its target, at the scroll's rate, so a pinch's anchor holds.
    if (layout === "infinite" && Math.abs(zoomTarget - camera.zoom) > 1e-4) {
      camera.zoom += (zoomTarget - camera.zoom) * (1 - Math.exp(-dt * 12));
      camera.updateProjectionMatrix();
    }

    // Lean the camera toward the drag: dragging right moves the content right
    // (scroll along U falls), so the camera swings right around the vertical;
    // dragging down tips it lower. Both ease back to zero as the field settles.
    if (layout === "infinite" && options.tilt !== false) {
      const clamp = (x: number) => Math.max(-TILT_MAX, Math.min(TILT_MAX, x));
      const toward = 1 - Math.exp(-dt * TILT_RATE);
      const back = 1 - Math.exp(-dt * TILT_RECOVER_RATE);
      const yawTarget = clamp(-speedU * TILT_PER_SPEED);
      const pitchTarget = clamp(-speedV * TILT_PER_SPEED) * TILT_PITCH;
      // Leaning into motion is quick; settling back is slower, so the field comes to rest gently.
      tilt.yaw += (yawTarget - tilt.yaw) * (Math.abs(yawTarget) < Math.abs(tilt.yaw) ? back : toward);
      tilt.pitch += (pitchTarget - tilt.pitch) * (Math.abs(pitchTarget) < Math.abs(tilt.pitch) ? back : toward);
      if (Math.abs(tilt.yaw) < 1e-5 && Math.abs(tilt.pitch) < 1e-5) tilt.yaw = tilt.pitch = 0;
      yawQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), tilt.yaw);
      pitchQ.setFromAxisAngle(ROW_U, tilt.pitch);
      camera.position.copy(cameraRest).applyQuaternion(pitchQ).applyQuaternion(yawQ).add(cameraTarget);
      camera.lookAt(cameraTarget);
    }

    if (growIntro()) renderer.shadowMap.needsUpdate = true;
    for (const e of entries) {
      const target = e.key === hoveredKey ? LIFT : 0;
      if (e.lift === target) continue;
      e.lift = Math.abs(target - e.lift) < 1e-4 ? target : e.lift + (target - e.lift) * ease;
      e.model.position.y = e.lift;
      e.reflection.position.y = -e.lift;
      // Solid color (plans/46): the lift crossfades to the white model with its accent painted.
      if (e.reveal && options.color === "solid") e.reveal.value = e.lift / LIFT;
      renderer.shadowMap.needsUpdate = true;
    }

    // Base pass: floor + every icon, straight to the canvas, full color.
    scene.background = bgColor;
    camera.layers.set(0);
    camera.layers.enable(LAYER_FLOOR);
    renderer.setRenderTarget(null);
    renderer.autoClear = true;
    renderer.render(scene, camera);
    scene.background = null;

    // Reflection: seed the target's depth with the real icons alone (not
    // the floor — the floor sits between the camera and everything below
    // it, so including it here would depth-test away every reflection),
    // then clear only color and draw the flipped clones with ordinary
    // depth testing against that seed. Wherever a real icon is in front of
    // its own reflection, the reflection fragment now fails the depth test
    // and is never written — the composite step below sees transparent
    // there and leaves the real icon untouched.
    renderer.autoClear = false;
    renderer.setRenderTarget(reflectionTarget);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, true);
    camera.layers.set(0);
    renderer.render(scene, camera);
    renderer.clear(true, false, false);
    camera.layers.set(LAYER_REFLECTION);
    renderer.render(scene, camera);

    // Blur: two passes, ping-ponged through the smaller targets. At zero
    // spread, skip them and composite the full-resolution target instead,
    // since the half-size blur targets would soften it on their own.
    if (BLUR_TEXELS > 0) {
      renderer.setRenderTarget(blurTargetA);
      renderer.clear(true, false, false);
      hBlurMaterial.uniforms.tDiffuse.value = reflectionTarget.texture;
      renderer.render(hBlurQuad.scene, hBlurQuad.camera);
      renderer.setRenderTarget(blurTargetB);
      renderer.clear(true, false, false);
      vBlurMaterial.uniforms.tDiffuse.value = blurTargetA.texture;
      renderer.render(vBlurQuad.scene, vBlurQuad.camera);
    }

    renderer.setRenderTarget(null);
    compositeMaterial.map = BLUR_TEXELS > 0 ? blurTargetB.texture : reflectionTarget.texture;
    renderer.render(compositeQuad.scene, compositeQuad.camera);

    const w = container.clientWidth;
    const h = container.clientHeight;
    const placements: LabelPlacement[] = entries.map((a) => {
      projected.set(a.model.position.x, a.local.max.y + 0.16 + a.lift, a.model.position.z).project(camera);
      return {
        key: a.key,
        label: a.label,
        x: (projected.x * 0.5 + 0.5) * w,
        y: (1 - (projected.y * 0.5 + 0.5)) * h,
        visible: projected.z < 1 && a.model.visible,
        hovered: a.key === hoveredKey,
      };
    });
    onFrame(placements);
  }
  running = true;
  tick();

  let paused = false;
  function setPaused(next: boolean) {
    if (disposed || next === paused) return;
    paused = next;
    cancelAnimationFrame(raf);
    if (!paused) tick();
  }

  function dispose() {
    disposed = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    renderer.domElement.removeEventListener("pointermove", onPointerMove);
    renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
    renderer.domElement.removeEventListener("pointerdown", onPointerDown);
    renderer.domElement.removeEventListener("pointerup", onPointerUp);
    renderer.domElement.removeEventListener("wheel", onWheel);
    renderer.domElement.removeEventListener("gesturestart", onGestureStart);
    renderer.domElement.removeEventListener("gesturechange", onGestureChange);
    renderer.domElement.removeEventListener("gestureend", onGestureEnd);
    renderer.domElement.removeEventListener("pointerdown", onDragStart);
    renderer.domElement.removeEventListener("pointermove", onDragMove);
    renderer.domElement.removeEventListener("pointerup", onDragEnd);
    renderer.domElement.removeEventListener("pointercancel", onDragEnd);
    controls.dispose();
    sun.dispose();
    reflectionTarget.dispose();
    blurTargetA.dispose();
    blurTargetB.dispose();
    for (const q of [hBlurQuad, vBlurQuad, compositeQuad]) {
      q.quad.geometry.dispose();
      (q.quad.material as THREE.Material).dispose();
    }
    scene.traverse(disposeMesh);
    renderer.dispose();
    if (renderer.domElement.parentElement === container) container.removeChild(renderer.domElement);
  }

  return { dispose, setPaused };
}
