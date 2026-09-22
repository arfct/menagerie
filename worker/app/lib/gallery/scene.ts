import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { buildIcon } from "./icons";
import { GALLERY_TYPES } from "./types";

// A small isometric display case: twenty toy-like objects, one per entity
// type, standing on a mirrored floor. No textures, no font files, no network
// requests — every shape is built from primitive geometry in icons.ts.

const COLUMNS = 5;
const SPACING = 1.7;
const BG = 0xeceee4;
const ISO_DIR = new THREE.Vector3(1, 1, 1).normalize();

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

/** Dims an icon group toward translucent grey and drops its shadow, marking it "not yet". */
function dim(icon: THREE.Group) {
  icon.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = false;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      m.transparent = true;
      m.opacity = 0.4;
      const hsl = { h: 0, s: 0, l: 0 };
      m.color.getHSL(hsl);
      m.color.setHSL(hsl.h, hsl.s * 0.25, Math.min(0.72, hsl.l + 0.12));
      if (m.emissiveIntensity) m.emissiveIntensity *= 0.35;
    }
  });
}

export function createGallery(container: HTMLDivElement, onFrame: (labels: LabelPlacement[]) => void): GalleryHandle {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);

  const rows = Math.ceil(GALLERY_TYPES.length / COLUMNS);
  const gridWidth = (COLUMNS - 1) * SPACING;
  const gridDepth = (rows - 1) * SPACING;

  let aspect = container.clientWidth / Math.max(1, container.clientHeight);
  // Frustum size is derived from the actual built scene below (see
  // fitFrustum), not guessed up front: isometric foreshortening makes a
  // grid's on-screen footprint depend on both its width and depth, not a
  // simple max() of the two.
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  camera.position.copy(ISO_DIR.clone().multiplyScalar(14));
  camera.up.set(0, 1, 0);
  camera.lookAt(0, 0.3, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const hemi = new THREE.HemisphereLight(0xffffff, 0xd7cdb2, 1.1);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(6, 10, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  const shadowSpan = Math.max(gridWidth, gridDepth) * 0.75 + 2;
  Object.assign(key.shadow.camera, { left: -shadowSpan, right: shadowSpan, top: shadowSpan, bottom: -shadowSpan, near: 1, far: 30 });
  key.shadow.bias = -0.0015;
  key.shadow.radius = 3;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xbcd4ff, 0.35);
  fill.position.set(-6, 4, -5);
  scene.add(fill);

  const floorSize = Math.max(gridWidth, gridDepth) + 6;
  const reflector = new Reflector(new THREE.PlaneGeometry(floorSize, floorSize), {
    textureWidth: window.innerWidth * Math.min(2, window.devicePixelRatio || 1),
    textureHeight: window.innerHeight * Math.min(2, window.devicePixelRatio || 1),
    color: 0x9a9788,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = 0;
  scene.add(reflector);
  const floorReceiver = new THREE.Mesh(
    new THREE.PlaneGeometry(floorSize, floorSize),
    new THREE.ShadowMaterial({ opacity: 0.22 }),
  );
  floorReceiver.rotation.x = -Math.PI / 2;
  floorReceiver.position.y = 0.002;
  floorReceiver.receiveShadow = true;
  scene.add(floorReceiver);

  const rig = new THREE.Group();
  scene.add(rig);

  const labelAnchors: { key: string; label: string; supported: boolean; anchor: THREE.Vector3 }[] = [];
  GALLERY_TYPES.forEach((t, i) => {
    const col = i % COLUMNS;
    const row = Math.floor(i / COLUMNS);
    const icon = buildIcon(t.key, t.color);
    icon.position.set((col - (COLUMNS - 1) / 2) * SPACING, 0, (row - (rows - 1) / 2) * SPACING);
    if (!t.supported) dim(icon);
    rig.add(icon);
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

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.25, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.5;
  controls.minPolarAngle = Math.PI * 0.18;
  controls.maxPolarAngle = Math.PI * 0.42;
  controls.enablePan = false;
  controls.minZoom = 0.55;
  controls.maxZoom = 2.2;
  controls.update();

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
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  const projected = new THREE.Vector3();
  let raf = 0;
  const clock = new THREE.Clock();
  function tick() {
    raf = requestAnimationFrame(tick);
    controls.update();
    renderer.render(scene, camera);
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
    void clock.getDelta();
  }
  tick();

  function dispose() {
    cancelAnimationFrame(raf);
    ro.disconnect();
    controls.dispose();
    reflector.geometry.dispose();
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
