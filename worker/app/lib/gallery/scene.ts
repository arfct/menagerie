import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { HorizontalBlurShader } from "three/addons/shaders/HorizontalBlurShader.js";
import { VerticalBlurShader } from "three/addons/shaders/VerticalBlurShader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GALLERY_TYPES } from "./types";

// A small isometric display case: twenty miniatures, one per entity type,
// standing on a floor with a soft reflection. The models come from
// models/<key>.glb (see models/STYLE.md), each with its lighting baked in
// by Cycles: soft sun shadows, ambient occlusion, and bounce light. They
// render unlit, so the scene has no lights and no shadow maps. Baked matte
// lighting doesn't depend on the view, so it holds as the camera orbits.
// Each file also carries a <key>-shadow plane, a transparent black mask
// baked from the same sun, drawn over the floor.
//
// Every icon renders at full color for now — no dimming by type support.
// That distinction is shelved, not deleted: GALLERY_TYPES.supported is
// still there in types.ts, plans/04-entity-types.md still orders the
// twenty, and re-enabling it later is a small diff against this file's
// git history rather than a redesign.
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
const BG = 0xeceee4;
const ISO_DIR = new THREE.Vector3(1, 1, 1).normalize();

// The floor and the reflection clones each get their own layer so a render
// pass can select exactly one group without mutating objects between
// passes. Real icons stay on the default layer (0) — nothing needs
// tagging just to be "normal", and it's what the depth-seed pass below
// selects.
const LAYER_FLOOR = 1;
const LAYER_REFLECTION = 2;

const REFLECTION_ALPHA = 0.25;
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
}

const MODEL_URLS = import.meta.glob<string>("./models/*.glb", { query: "?url", import: "default", eager: true });

/** Loads a type's model: the baked miniature, unlit, and its floor-shadow plane. */
async function loadModel(loader: GLTFLoader, key: string, anisotropy: number) {
  const url = MODEL_URLS[`./models/${key}.glb`];
  if (!url) throw new Error(`No model for ${key}`);
  const gltf = await loader.loadAsync(url);
  const model = new THREE.Group();
  model.name = key;
  let shadow: THREE.Mesh | null = null;
  const meshes: THREE.Mesh[] = [];
  gltf.scene.traverse((o) => {
    if (o instanceof THREE.Mesh) meshes.push(o);
  });
  for (const mesh of meshes) {
    const baked = mesh.material as THREE.MeshStandardMaterial;
    if (baked.map) baked.map.anisotropy = anisotropy;
    // gltfpack moves node names onto dequantizing parents; material names stay put.
    if (baked.name.includes("-shadow")) {
      // The mask is black with the shadow in its alpha, so drawing it
      // transparent over any floor multiplies that floor by the baked
      // light the object blocked.
      mesh.material = new THREE.MeshBasicMaterial({ map: baked.map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
      mesh.layers.set(LAYER_FLOOR);
      shadow = mesh;
    } else {
      // Double-sided for the same reason as before: the reflection clone's
      // negative scale inverts winding.
      mesh.material = new THREE.MeshBasicMaterial({ map: baked.map, side: THREE.DoubleSide });
    }
    baked.dispose();
  }
  if (!shadow) throw new Error(`No shadow in ${key}.glb`);
  // The files are meshopt-compressed and quantized, so meshes sit under
  // nodes whose transforms dequantize them. Keep that hierarchy: the model
  // keeps its whole scene, and the shadow leaves it with attach(), which
  // preserves its world transform.
  gltf.scene.updateMatrixWorld(true);
  new THREE.Group().attach(shadow);
  model.add(gltf.scene);
  return { model, shadow };
}

/** A flipped, full-height clone of `icon` for the reflection layer, anchored at the icon's own base. */
function reflect(icon: THREE.Group): THREE.Group {
  const clone = icon.clone(true);
  clone.scale.set(1, -1, 1);
  clone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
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
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const floorSize = Math.max(gridWidth, gridDepth) + 6;
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(floorSize, floorSize),
    // The same color the models' floor baked to, so objects and their
    // shadows sit on it without a seam.
    new THREE.MeshBasicMaterial({ color: BG }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.layers.set(LAYER_FLOOR);
  scene.add(floor);

  const rig = new THREE.Group();
  scene.add(rig);
  const reflections = new THREE.Group();
  scene.add(reflections);
  const shadows = new THREE.Group();
  scene.add(shadows);

  const labelAnchors: { key: string; label: string; anchor: THREE.Vector3 }[] = [];

  // The frustum is fitted to the built rig once the models load (see fit()).
  let frustumHalfW = 4;
  let frustumHalfH = 3;

  // Fit the orthographic frustum to the built rig: project every corner of
  // its bounding box (padded upward for floating labels) into camera space
  // and size the frustum to the resulting extent, so the grid fills the
  // view at any aspect ratio instead of floating in an oversized floor.
  function fit() {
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

  let disposed = false;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  Promise.all(GALLERY_TYPES.map((t) => loadModel(loader, t.key, anisotropy))).then((loaded) => {
    if (disposed) {
      for (const { model, shadow } of loaded) for (const o of [model, shadow]) o.traverse(disposeMesh);
      return;
    }
    loaded.forEach(({ model, shadow }, i) => {
      const t = GALLERY_TYPES[i]!;
      const col = i % COLUMNS;
      const row = Math.floor(i / COLUMNS);
      model.position.set((col - (COLUMNS - 1) / 2) * SPACING, 0, (row - (rows - 1) / 2) * SPACING);
      rig.add(model);
      shadow.position.x += model.position.x;
      shadow.position.z += model.position.z;
      shadows.add(shadow);
      // model.clone() inside reflect() carries its position, so the
      // clone's local origin, where the flip happens, sits at this
      // model's own base on the floor, not at the world origin.
      reflections.add(reflect(model));
      const box = new THREE.Box3().setFromObject(model);
      labelAnchors.push({ key: t.key, label: t.label, anchor: new THREE.Vector3(model.position.x, box.max.y + 0.16, model.position.z) });
    });
    fit();
    resize();
  });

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
    const hit = raycaster.intersectObjects(rig.children, true)[0];
    if (!hit) return null;
    let o: THREE.Object3D | null = hit.object;
    while (o && o.parent !== rig) o = o.parent;
    return o ? o.name : null;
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
  renderer.domElement.addEventListener("pointermove", onPointerMove);
  renderer.domElement.addEventListener("pointerleave", onPointerLeave);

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
    reflectionTarget.setSize(rw, rh);
    const bw = Math.max(1, rw * blurScale);
    const bh = Math.max(1, rh * blurScale);
    blurTargetA.setSize(bw, bh);
    blurTargetB.setSize(bw, bh);
    hBlurMaterial.uniforms.h.value = BLUR_TEXELS / bw;
    vBlurMaterial.uniforms.v.value = BLUR_TEXELS / bh;
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  const projected = new THREE.Vector3();
  let raf = 0;
  function tick() {
    raf = requestAnimationFrame(tick);
    controls.update();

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
    const placements: LabelPlacement[] = labelAnchors.map((a) => {
      projected.copy(a.anchor).project(camera);
      return {
        key: a.key,
        label: a.label,
        x: (projected.x * 0.5 + 0.5) * w,
        y: (1 - (projected.y * 0.5 + 0.5)) * h,
        visible: projected.z < 1,
        hovered: a.key === hoveredKey,
      };
    });
    onFrame(placements);
  }
  tick();

  function dispose() {
    disposed = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    renderer.domElement.removeEventListener("pointermove", onPointerMove);
    renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
    controls.dispose();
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

  return { dispose };
}
