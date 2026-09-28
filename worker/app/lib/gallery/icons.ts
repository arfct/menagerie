import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { IconKind } from "./types";

// One small, recognizable object per entity type, built from primitive
// geometry only: no external models, textures, or fonts, so the scene has
// zero network requests and renders the instant WebGL is ready. Every
// builder returns a THREE.Group centered on X/Z with its base at y=0.

function mesh(geometry: THREE.BufferGeometry, color: number, opts: { rough?: number; metal?: number; transparent?: boolean; opacity?: number } = {}): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.rough ?? 0.4,
    metalness: opts.metal ?? 0.05,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    // The reflection layer reuses these materials on a negative-scaled
    // (flipped) clone of each icon; a negative scale inverts triangle
    // winding, so single-sided culling would hide the wrong faces there.
    // Double-siding costs nothing at this scene's polycount.
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function group(...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  for (const c of children) g.add(c);
  return g;
}

const light = (hex: number, amount: number) => {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color(0xffffff), amount);
  return c.getHex();
};
const dark = (hex: number, amount: number) => {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color(0x000000), amount);
  return c.getHex();
};

/** A pin: a sphere head over a cone that tapers to the ground. */
function place(color: number): THREE.Group {
  const cone = mesh(new THREE.ConeGeometry(0.24, 0.5, 24), color);
  cone.position.y = 0.25;
  const head = mesh(new THREE.SphereGeometry(0.26, 24, 16), color);
  head.position.y = 0.62;
  const dot = mesh(new THREE.SphereGeometry(0.1, 16, 12), light(color, 0.7), { metal: 0 });
  dot.position.y = 0.62;
  return group(cone, head, dot);
}

/** A clapperboard: a base box and a hinged, tilted top box with two stripes. */
function film(): THREE.Group {
  const base = mesh(new RoundedBoxGeometry(0.9, 0.5, 0.12, 2, 0.03), 0x22242c);
  base.position.y = 0.25;

  // The clapper: a light panel with dark stripes standing proud of its own
  // front face. The previous version put the stripes at the same depth and
  // position as the panel itself — two large, nearly coincident opaque
  // volumes, which is exactly what z-fights. Here the stripes are thin,
  // offset outward along the panel's own local Z by more than half of
  // each one's combined thickness plus a clear gap, and are children of
  // the panel's group so a single rotation carries both without the
  // stripes ever re-entering the panel's own volume.
  const panelDepth = 0.1;
  const panel = mesh(new RoundedBoxGeometry(0.9, 0.16, panelDepth, 2, 0.02), 0xf4f4f0);
  const stripeDepth = 0.03;
  const stripeCount = 4;
  const stripeWidth = 0.9 / (stripeCount * 2 - 1);
  const stripeFrontZ = panelDepth / 2 + stripeDepth / 2 + 0.008;
  const stripeGeo = new THREE.BoxGeometry(stripeWidth, 0.15, stripeDepth);
  const clapper = new THREE.Group();
  clapper.add(panel);
  for (let i = 0; i < stripeCount; i++) {
    const s = mesh(stripeGeo, 0x1c1c22);
    s.position.set(-0.9 / 2 + stripeWidth * (1 + 2 * i), 0, stripeFrontZ);
    clapper.add(s);
  }
  clapper.position.set(0, 0.52, 0.03);
  clapper.rotation.z = 0.26;

  return group(base, clapper);
}

/** A vinyl record: a wide black disc with a colored label and a spindle hole. */
function music(color: number): THREE.Group {
  const disc = mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.04, 40), 0x161616, { rough: 0.25 });
  disc.position.y = 0.02;
  const label = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 32), color);
  label.position.y = 0.03;
  const hole = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.07, 16), 0x0a0a0a, { rough: 0.6 });
  hole.position.y = 0.03;
  return group(disc, label, hole);
}

/** A stack of four paint-dab spheres over a thin round palette board. */
function palette(): THREE.Group {
  const board = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 32), 0xf3ede0, { rough: 0.7 });
  board.position.y = 0.025;
  const dabs = [0xe45c4c, 0x3f7fd1, 0x4c9a56, 0xf2b807].map((c, i) => {
    const s = mesh(new THREE.SphereGeometry(0.14, 20, 16), c, { rough: 0.3 });
    const a = (i / 4) * Math.PI * 2;
    s.position.set(Math.cos(a) * 0.2, 0.17, Math.sin(a) * 0.2);
    return s;
  });
  return group(board, ...dabs);
}

/** A cooking pot: a wide cylinder body, a rim, and two loop handles. */
function recipe(color: number): THREE.Group {
  const body = mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.34, 28), color);
  body.position.y = 0.17;
  const rim = mesh(new THREE.TorusGeometry(0.36, 0.03, 10, 28), dark(color, 0.2));
  rim.position.y = 0.34;
  rim.rotation.x = Math.PI / 2;
  const handleGeo = new THREE.TorusGeometry(0.09, 0.025, 8, 16, Math.PI);
  const h1 = mesh(handleGeo, dark(color, 0.2));
  h1.position.set(0.42, 0.24, 0);
  h1.rotation.z = -Math.PI / 2;
  const h2 = mesh(handleGeo, dark(color, 0.2));
  h2.position.set(-0.42, 0.24, 0);
  h2.rotation.z = Math.PI / 2;
  return group(body, rim, h1, h2);
}

/** A closed book: a cover box over a slightly narrower page block. */
function book(color: number): THREE.Group {
  const cover = mesh(new RoundedBoxGeometry(0.62, 0.09, 0.46, 2, 0.015), color);
  cover.position.y = 0.045;
  const pages = mesh(new THREE.BoxGeometry(0.56, 0.09, 0.4), 0xf6f2e8, { rough: 0.9 });
  pages.position.y = 0.135;
  const spine = mesh(new THREE.BoxGeometry(0.62, 0.2, 0.06), dark(color, 0.25));
  spine.position.set(0, 0.1, -0.2);
  return group(cover, pages, spine);
}

/** A winding path: a tube along a wavy curve with a marker at each end. */
function trail(color: number): THREE.Group {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.42, 0.02, 0.28),
    new THREE.Vector3(-0.12, 0.02, -0.18),
    new THREE.Vector3(0.14, 0.02, 0.2),
    new THREE.Vector3(0.42, 0.02, -0.24),
  ]);
  const tube = mesh(new THREE.TubeGeometry(curve, 40, 0.045, 8, false), color);
  const startPt = curve.getPoint(0);
  const endPt = curve.getPoint(1);
  const start = mesh(new THREE.SphereGeometry(0.08, 16, 12), light(color, 0.4));
  start.position.set(startPt.x, 0.08, startPt.z);
  const end = mesh(new THREE.ConeGeometry(0.09, 0.2, 16), dark(color, 0.2));
  end.position.set(endPt.x, 0.12, endPt.z);
  return group(tube, start, end);
}

/** A chat bubble: a rounded box with a small triangular tail. */
function prompt(color: number): THREE.Group {
  const bubble = mesh(new RoundedBoxGeometry(0.66, 0.44, 0.2, 3, 0.09), color);
  bubble.position.y = 0.32;
  const tailShape = new THREE.Shape();
  tailShape.moveTo(-0.06, 0);
  tailShape.lineTo(0.08, 0);
  tailShape.lineTo(-0.02, -0.14);
  tailShape.closePath();
  const tail = mesh(new THREE.ExtrudeGeometry(tailShape, { depth: 0.2, bevelEnabled: false }), color);
  tail.position.set(-0.16, 0.1, -0.1);
  const dotGeo = new THREE.SphereGeometry(0.035, 10, 8);
  const dots = [-0.14, 0, 0.14].map((x) => {
    const d = mesh(dotGeo, light(color, 0.75), { metal: 0 });
    d.position.set(x, 0.32, 0.11);
    return d;
  });
  return group(bubble, tail, ...dots);
}

/** A wrapped gift box: a cube with a ribbon cross and a bow. */
function product(color: number): THREE.Group {
  const box = mesh(new RoundedBoxGeometry(0.56, 0.42, 0.56, 2, 0.02), color);
  box.position.y = 0.21;
  const ribbonColor = light(color, 0.75);
  const rA = mesh(new THREE.BoxGeometry(0.1, 0.44, 0.58), ribbonColor, { metal: 0 });
  rA.position.y = 0.21;
  const rB = mesh(new THREE.BoxGeometry(0.58, 0.44, 0.1), ribbonColor, { metal: 0 });
  rB.position.y = 0.21;
  const bowGeo = new THREE.TorusGeometry(0.08, 0.028, 8, 16);
  const bowL = mesh(bowGeo, ribbonColor, { metal: 0 });
  bowL.position.set(-0.07, 0.46, 0);
  bowL.rotation.y = Math.PI / 5;
  const bowR = mesh(bowGeo, ribbonColor, { metal: 0 });
  bowR.position.set(0.07, 0.46, 0);
  bowR.rotation.y = -Math.PI / 5;
  return group(box, rA, rB, bowL, bowR);
}

/** An app icon: a rounded square tile with a smaller inset badge. */
function app(color: number): THREE.Group {
  const tile = mesh(new RoundedBoxGeometry(0.6, 0.6, 0.08, 3, 0.14), color);
  tile.rotation.x = -Math.PI / 2;
  tile.position.y = 0.04;
  const badge = mesh(new RoundedBoxGeometry(0.26, 0.26, 0.1, 3, 0.06), light(color, 0.6), { metal: 0 });
  badge.position.set(0.1, 0.1, -0.08);
  badge.rotation.x = -Math.PI / 2;
  return group(tile, badge);
}

/** A wine glass: a lathed bowl and base over a thin stem. */
function wine(color: number): THREE.Group {
  const profile = [
    new THREE.Vector2(0, 0), new THREE.Vector2(0.16, 0), new THREE.Vector2(0.18, 0.015),
    new THREE.Vector2(0.05, 0.02), new THREE.Vector2(0.02, 0.32), new THREE.Vector2(0.02, 0.34),
    new THREE.Vector2(0.05, 0.36), new THREE.Vector2(0.22, 0.46), new THREE.Vector2(0.24, 0.56),
    new THREE.Vector2(0.2, 0.66), new THREE.Vector2(0.1, 0.7), new THREE.Vector2(0, 0.7),
  ];
  const glass = mesh(new THREE.LatheGeometry(profile, 28), 0xf3f6f4, { rough: 0.1, metal: 0, transparent: true, opacity: 0.55 });
  const wineTop = 0.6;
  const fill = mesh(new THREE.CylinderGeometry(0.19, 0.14, wineTop - 0.46, 24, 1, false), color, { rough: 0.15, metal: 0 });
  fill.position.y = 0.46 + (wineTop - 0.46) / 2;
  return group(glass, fill);
}

/** A bookmark ribbon: an extruded rectangle with a V notch at the bottom. */
function bookmark(color: number): THREE.Group {
  const shape = new THREE.Shape();
  shape.moveTo(-0.16, 0.6);
  shape.lineTo(0.16, 0.6);
  shape.lineTo(0.16, 0.06);
  shape.lineTo(0, 0.18);
  shape.lineTo(-0.16, 0.06);
  shape.closePath();
  const ribbon = mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 }), color);
  ribbon.rotation.x = -Math.PI / 10;
  ribbon.position.set(0, 0, -0.03);
  return group(ribbon);
}

/** A browser window: a rounded panel, a darker title bar, and three tab dots. */
function site(color: number): THREE.Group {
  const panel = mesh(new RoundedBoxGeometry(0.8, 0.56, 0.05, 2, 0.03), 0xf6f6f2, { rough: 0.6, metal: 0 });
  panel.position.y = 0.28;
  const bar = mesh(new THREE.BoxGeometry(0.8, 0.12, 0.052), color);
  bar.position.y = 0.5;
  const dotGeo = new THREE.SphereGeometry(0.025, 10, 8);
  const dots = [-0.32, -0.25, -0.18].map((x, i) => {
    const d = mesh(dotGeo, [0xe45c4c, 0xf2b807, 0x4c9a56][i]!, { metal: 0 });
    d.position.set(x, 0.5, 0.03);
    return d;
  });
  return group(panel, bar, ...dots);
}

/** A terminal window: a dark screen with a glowing prompt line. */
function terminal(): THREE.Group {
  const frame = mesh(new RoundedBoxGeometry(0.78, 0.54, 0.06, 2, 0.03), 0x1c1f26);
  frame.position.y = 0.27;
  const screen = mesh(new THREE.BoxGeometry(0.68, 0.42, 0.02), 0x0c0e12, { rough: 0.6, metal: 0 });
  screen.position.set(0, 0.27, 0.03);
  const cursorMat = new THREE.MeshStandardMaterial({ color: 0x39d353, emissive: 0x39d353, emissiveIntensity: 0.6, roughness: 0.4 });
  const chevron = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 3), cursorMat);
  chevron.rotation.z = -Math.PI / 2;
  chevron.position.set(-0.2, 0.2, 0.045);
  const line = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.01), cursorMat);
  line.position.set(-0.06, 0.2, 0.045);
  return group(frame, screen, chevron, line);
}

/** A person figure: a head over a simple capsule torso. */
function contact(color: number): THREE.Group {
  const torso = mesh(new THREE.CapsuleGeometry(0.2, 0.24, 6, 16), color);
  torso.position.y = 0.32;
  const head = mesh(new THREE.SphereGeometry(0.16, 20, 16), light(color, 0.35), { rough: 0.5, metal: 0 });
  head.position.y = 0.66;
  return group(torso, head);
}

/** A monogram: an extruded "A" glyph over a small base plate. */
function font(color: number): THREE.Group {
  const glyph = new THREE.Shape();
  // Outer silhouette of a simple sans "A", then a triangular counter as a hole.
  glyph.moveTo(-0.22, 0);
  glyph.lineTo(-0.08, 0.6);
  glyph.lineTo(0.08, 0.6);
  glyph.lineTo(0.22, 0);
  glyph.lineTo(0.1, 0);
  glyph.lineTo(0.05, 0.16);
  glyph.lineTo(-0.05, 0.16);
  glyph.lineTo(-0.1, 0);
  glyph.closePath();
  const hole = new THREE.Path();
  hole.moveTo(0, 0.24);
  hole.lineTo(0.035, 0.36);
  hole.lineTo(-0.035, 0.36);
  hole.closePath();
  glyph.holes.push(hole);
  const letter = mesh(new THREE.ExtrudeGeometry(glyph, { depth: 0.14, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 }), color);
  letter.rotation.x = -Math.PI / 2;
  letter.position.set(0, 0.14, 0.28);
  const plate = mesh(new RoundedBoxGeometry(0.62, 0.62, 0.06, 2, 0.04), light(color, 0.85), { rough: 0.7, metal: 0 });
  plate.rotation.x = -Math.PI / 2;
  plate.position.y = 0.03;
  return group(plate, letter);
}

/** A keyboard: a slim base plate with a grid of small raised keycaps. */
function keyboard(color: number): THREE.Group {
  const base = mesh(new RoundedBoxGeometry(0.84, 0.5, 0.07, 2, 0.03), dark(color, 0.35));
  base.position.y = 0.035;
  const keyGeo = new RoundedBoxGeometry(0.11, 0.11, 0.06, 1, 0.02);
  const keys = new THREE.Group();
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 6; col++) {
      const accent = row === 2 && (col === 0 || col === 5);
      const k = mesh(keyGeo, accent ? dark(color, 0.15) : color, { rough: 0.5 });
      k.position.set(-0.325 + col * 0.13, 0.1, -0.14 + row * 0.14);
      keys.add(k);
    }
  }
  return group(base, keys);
}

/** A funnel: an open cone body over a narrow spout. */
function gmail(color: number): THREE.Group {
  const body = mesh(new THREE.ConeGeometry(0.34, 0.4, 28, 1, true), color, { rough: 0.35 });
  (body.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  body.position.y = 0.4;
  const rim = mesh(new THREE.TorusGeometry(0.34, 0.025, 10, 28), dark(color, 0.15));
  rim.position.y = 0.6;
  rim.rotation.x = Math.PI / 2;
  const spout = mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.24, 16), dark(color, 0.15));
  spout.position.y = 0.12;
  return group(body, rim, spout);
}

/** A dumbbell: a thin bar between two stacked weight plates. */
function workout(color: number): THREE.Group {
  const bar = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 16), 0x8a8f98, { rough: 0.3, metal: 0.6 });
  bar.rotation.z = Math.PI / 2;
  bar.position.y = 0.16;
  const plateGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.09, 24);
  const sides = [-0.26, -0.17, 0.17, 0.26];
  const plates = sides.map((x) => {
    const p = mesh(plateGeo, color, { rough: 0.4 });
    p.rotation.z = Math.PI / 2;
    p.position.set(x, 0.16, 0);
    return p;
  });
  return group(bar, ...plates);
}

/** A magnifying glass: a torus ring on an angled handle. */
function search(color: number): THREE.Group {
  const ring = mesh(new THREE.TorusGeometry(0.22, 0.045, 14, 32), color, { rough: 0.25, metal: 0.15 });
  ring.rotation.x = Math.PI / 2;
  ring.position.set(-0.06, 0.5, 0.06);
  ring.rotation.z = 0.5;
  const glassLens = mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.02, 28), 0xdff3ff, { rough: 0.05, metal: 0, transparent: true, opacity: 0.5 });
  glassLens.rotation.x = Math.PI / 2;
  glassLens.position.copy(ring.position);
  const handle = mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.42, 16), dark(color, 0.3), { rough: 0.4 });
  handle.position.set(0.16, 0.16, -0.16);
  handle.rotation.set(0, 0, -0.9);
  handle.rotation.x = 0.55;
  return group(ring, glassLens, handle);
}

const BUILDERS: Record<IconKind, (color: number) => THREE.Group> = {
  place, palette: () => palette(), recipe, book, trail, prompt, product, app, wine, bookmark,
  terminal: () => terminal(), contact, font, keyboard, gmail, workout, search,
  film: () => film(), music, site,
};

export function buildIcon(kind: IconKind, color: number): THREE.Group {
  const g = BUILDERS[kind](color);
  g.name = kind;
  return g;
}
