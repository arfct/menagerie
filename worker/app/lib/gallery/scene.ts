import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { buildIcon } from "./icons";
import { GALLERY_TYPES } from "./types";

// A small isometric display case: twenty toy-like objects, one per entity
// type, standing on a floor with a soft reflection. No textures, no font
// files, no network requests — every shape is built from primitive geometry
// in icons.ts.
//
// Fading and reflecting are both done as one flat-alpha layer, not by
// making individual materials transparent. A dimmed icon has several
// overlapping opaque parts (a pot's rim over its body, a bubble over its
// tail); giving each part its own opacity makes every overlap blend again,
// so the whole object reads as one indistinct haze instead of one
// translucent shape. Instead each layer — the dimmed icons, and each
// reflection — is rendered opaque to its own offscreen target, then that
// target is composited onto the canvas once at a single flat alpha. Internal
// overlaps resolve correctly (normal opaque depth test) before the fade is
// ever applied.
//
// Reflections are a flipped, vertically squashed clone of each icon, not a
// true mirror-camera reflection. A physically exact mirror of a tall object,
// viewed from this steep a camera angle, sits almost directly under the
// object in screen space and reads as a smeared double image rather than a
// floor reflection — a real mirror would show it, but it looks wrong here.
// Squashing keeps the reflection compact and legible at a fixed angle,
// matching the reference screenshot's short, soft reflections.

const COLUMNS = 5;
const SPACING = 1.7;
const BG = 0xeceee4;
const ISO_DIR = new THREE.Vector3(1, 1, 1).normalize();

// Every icon (and its reflection clone) gets its own layer so each render
// pass can select exactly one group without mutating the objects between
// passes. 0 stays the default so nothing needs tagging just to be "normal".
const LAYER_DIMMED = 1;
const LAYER_FLOOR = 2;
const LAYER_REFLECT_SUPPORTED = 3;
const LAYER_REFLECT_DIMMED = 4;

const DIM_ALPHA = 0.45;
const REFLECTION_ALPHA_FACTOR = 0.5;
const REFLECTION_SQUASH = 0.4;

export interface LabelPlacement {
  key: string;
  label: string;
  supported: boolean;
  x: number;
  y: number;
  visible: boolean;
}

export interface GalleryHandle {
  dispose(): void;
}

/** Desaturates an icon toward grey and drops its shadow, marking it "not yet". Stays fully opaque: the fade is applied once, to the whole group, by the compositor below. */
function dim(icon: THREE.Group) {
  icon.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    obj.layers.set(LAYER_DIMMED);
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      const hsl = { h: 0, s: 0, l: 0 };
      m.color.getHSL(hsl);
      m.color.setHSL(hsl.h, hsl.s * 0.22, Math.min(0.74, hsl.l + 0.14));
      if (m.emissiveIntensity) m.emissiveIntensity *= 0.3;
    }
  });
}

/** A flipped, squashed clone of `icon` for the reflection layer: shares geometry and material with the original (dim() has already run, so a dimmed icon's reflection is dimmed too), tagged with its own layer. */
function reflect(icon: THREE.Group, layer: number): THREE.Group {
  const clone = icon.clone(true);
  clone.scale.set(1, -REFLECTION_SQUASH, 1);
  clone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    obj.receiveShadow = false;
    obj.layers.set(layer);
  });
  return clone;
}

/** One offscreen layer: render `layer` through the camera into a target, then draw that target back at a flat `alpha`. */
class CompositeLayer {
  target: THREE.WebGLRenderTarget;
  constructor(width: number, height: number, public layer: number, public alpha: number) {
    this.target = new THREE.WebGLRenderTarget(width, height, { depthBuffer: true, stencilBuffer: false });
  }
  setSize(w: number, h: number) {
    this.target.setSize(w, h);
  }
  dispose() {
    this.target.dispose();
  }
}

export function createGallery(container: HTMLDivElement, onFrame: (labels: LabelPlacement[]) => void): GalleryHandle {
  const scene = new THREE.Scene();
  const bgColor = new THREE.Color(BG);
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
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  // A light only illuminates a camera's render when the two share a layer
  // bit (WebGLRenderer gathers lights via light.layers.test(camera.layers)),
  // so every light needs every layer this scene renders through, not just
  // the default layer 0 — otherwise the single-layer offscreen passes below
  // render completely unlit.
  const hemi = new THREE.HemisphereLight(0xffffff, 0xd7cdb2, 1.1);
  hemi.layers.enableAll();
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(6, 10, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  const shadowSpan = Math.max(gridWidth, gridDepth) * 0.75 + 2;
  Object.assign(key.shadow.camera, { left: -shadowSpan, right: shadowSpan, top: shadowSpan, bottom: -shadowSpan, near: 1, far: 30 });
  key.shadow.bias = -0.0015;
  key.shadow.radius = 3;
  key.layers.enableAll();
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xbcd4ff, 0.35);
  fill.position.set(-6, 4, -5);
  fill.layers.enableAll();
  scene.add(fill);

  const floorSize = Math.max(gridWidth, gridDepth) + 6;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(floorSize, floorSize),
    new THREE.MeshStandardMaterial({ color: 0xded9cb, roughness: 0.92, metalness: 0 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.layers.set(LAYER_FLOOR);
  scene.add(floor);

  const rig = new THREE.Group();
  scene.add(rig);
  const reflections = new THREE.Group();
  scene.add(reflections);

  const labelAnchors: { key: string; label: string; supported: boolean; anchor: THREE.Vector3 }[] = [];
  GALLERY_TYPES.forEach((t, i) => {
    const col = i % COLUMNS;
    const row = Math.floor(i / COLUMNS);
    const icon = buildIcon(t.key, t.color);
    icon.position.set((col - (COLUMNS - 1) / 2) * SPACING, 0, (row - (rows - 1) / 2) * SPACING);
    if (!t.supported) dim(icon);
    rig.add(icon);
    // icon.clone() inside reflect() already carries icon's position (set
    // just above), so the clone's local origin — where the flip happens —
    // sits at this icon's own base on the floor, not at the world origin.
    reflections.add(reflect(icon, t.supported ? LAYER_REFLECT_SUPPORTED : LAYER_REFLECT_DIMMED));
    const box = new THREE.Box3().setFromObject(icon);
    labelAnchors.push({ key: t.key, label: t.label, supported: t.supported, anchor: new THREE.Vector3(icon.position.x, box.max.y + 0.16, icon.position.z) });
  });

  // Fit the orthographic frustum to the built rig: project every corner of
  // its bounding box (padded upward for floating labels) into camera space
  // and size the frustum to the resulting extent, so the grid fills the
  // view at any aspect ratio instead of floating in an oversized floor.
  let frustumHalfW = 4;
  let frustumHalfH = 3;
  {
    camera.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig);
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
  controls.update();

  // The three faded layers, all rendered through the same camera as
  // everything else: the real dimmed icons, and each group's reflection.
  // Reflections carry half the alpha of the thing they reflect.
  const w0 = container.clientWidth * pixelRatio;
  const h0 = Math.max(1, container.clientHeight * pixelRatio);
  const layerList = [
    new CompositeLayer(w0, h0, LAYER_REFLECT_SUPPORTED, REFLECTION_ALPHA_FACTOR),
    new CompositeLayer(w0, h0, LAYER_REFLECT_DIMMED, REFLECTION_ALPHA_FACTOR * DIM_ALPHA),
    new CompositeLayer(w0, h0, LAYER_DIMMED, DIM_ALPHA),
  ];
  // Draw order: both reflections first (they sit "under" the real
  // objects), then the real dimmed icons last, so they correctly cover
  // their own reflection at the point where they meet the floor.

  const quadScene = new THREE.Scene();
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quadCamera.position.z = 1;
  const quadMaterial = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), quadMaterial);
  quadScene.add(quad);

  function resize() {
    const w = container.clientWidth;
    const h = Math.max(1, container.clientHeight);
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
    for (const l of layerList) l.setSize(rw, rh);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  const projected = new THREE.Vector3();
  let raf = 0;
  function tick() {
    raf = requestAnimationFrame(tick);
    controls.update();

    // Base pass: floor + supported icons, straight to the canvas.
    // scene.background paints every pixel a render touches, including ones
    // no object in the current camera.layers mask covers — fine here, it's
    // the page's own background, but it would opaquely fill the transparent
    // offscreen targets below if left set for those passes.
    scene.background = bgColor;
    camera.layers.set(0);
    camera.layers.enable(LAYER_FLOOR);
    renderer.setRenderTarget(null);
    renderer.autoClear = true;
    renderer.render(scene, camera);

    scene.background = null;
    renderer.autoClear = false;
    for (const l of layerList) {
      camera.layers.set(l.layer);
      renderer.setRenderTarget(l.target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, true);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      quadMaterial.map = l.target.texture;
      quadMaterial.opacity = l.alpha;
      renderer.render(quadScene, quadCamera);
    }

    const w = container.clientWidth;
    const h = container.clientHeight;
    const placements: LabelPlacement[] = labelAnchors.map((a) => {
      projected.copy(a.anchor).project(camera);
      return {
        key: a.key,
        label: a.label,
        supported: a.supported,
        x: (projected.x * 0.5 + 0.5) * w,
        y: (1 - (projected.y * 0.5 + 0.5)) * h,
        visible: projected.z < 1,
      };
    });
    onFrame(placements);
  }
  tick();

  function dispose() {
    cancelAnimationFrame(raf);
    ro.disconnect();
    controls.dispose();
    for (const l of layerList) l.dispose();
    quad.geometry.dispose();
    quadMaterial.dispose();
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m.dispose();
      }
    });
    renderer.dispose();
    if (renderer.domElement.parentElement === container) container.removeChild(renderer.domElement);
  }

  return { dispose };
}
