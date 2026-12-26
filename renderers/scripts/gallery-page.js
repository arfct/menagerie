// The gallery page (src/README.md, The gallery page): the website's field of
// types with nothing around it, for an app that draws the rest itself. This
// is what the page does with the app's messages; gallery.js joins it to the
// scene.
import { applyTokens, colorTokens } from "./tokens.js";

/** How long the field is drawn after the last touch or change. Every motion in it has settled by then, and a still field costs no power. */
const SETTLE = 4000;
/** How long a new size has to hold before the field is laid out for it. */
const RESIZE = 200;
/** Lost WebGL contexts in one page's life before it gives up. */
const LOSSES = 3;

const COORDINATE = (v) => (Number.isFinite(v) ? Math.max(-2000, Math.min(2000, v)) : 0);

/** What an app may hand the page, checked; null when it isn't a field to draw. */
export function galleryParams(d) {
  if (!d || typeof d !== "object" || !d.types || typeof d.types !== "object" || Array.isArray(d.types)) return null;
  const types = Object.entries(d.types).filter(([key, t]) => /^[a-z]{1,40}$/.test(key) && typeof t?.title === "string" && t.title && Number.isSafeInteger(t.count) && t.count > 0);
  return {
    types: types.sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, t]) => [key, { title: t.title.slice(0, 60), count: t.count }]),
    theme: d.theme === "dark" ? "dark" : "light",
    tokens: colorTokens(d.tokens),
    origin: { x: COORDINATE(d.origin?.x), y: COORDINATE(d.origin?.y) },
    plainShadows: d.plainShadows === true,
  };
}

/** The scene's options: the website's own (worker/app/components/Gallery.tsx), packed as it packs them at this width. */
export function sceneOptions({ types, tokens, origin, plainShadows }, width, still, onSelect) {
  const surface = /^#[0-9a-f]{6}$/i.test(tokens["--md-surface"] ?? "") ? parseInt(tokens["--md-surface"].slice(1), 16) : undefined;
  return {
    layout: "infinite",
    spacing: width >= 640 ? 0.75 : 1,
    // With nothing saved yet every type is lit, as on the website.
    lit: types.length ? new Set(types.map(([key]) => key)) : undefined,
    labels: new Map(types),
    background: surface,
    markColors: tokens["--md-on-surface"] && tokens["--md-primary"] ? { ink: tokens["--md-on-surface"], accent: tokens["--md-primary"] } : undefined,
    originOffset: origin,
    tilt: !still,
    plainShadows,
    color: "accent",
    span: "wheel",
    axes: "two",
    onSelect,
  };
}

/**
 * Runs the page: `receive` takes the app's messages, `post` says what
 * happened. `createGallery` is the scene's.
 */
export function galleryPage({ win, container, post, createGallery }) {
  const root = win.document.documentElement;
  let params = null;
  let gallery = null;
  /** What the field on screen was drawn from: a message that changes none of it leaves the field where the person dragged it. */
  let drawn = null;
  let away = false;
  let losses = 0;
  let settle = 0;
  let resize = 0;

  function drop() {
    win.clearTimeout(settle);
    gallery?.dispose();
    gallery = null;
    drawn = null;
  }
  function fail() {
    drop();
    params = null;
    post({ failed: true });
  }
  /** Draws until things have settled again. */
  function wake() {
    win.clearTimeout(settle);
    if (away || !gallery) return;
    gallery.setPaused(false);
    settle = win.setTimeout(() => gallery?.setPaused(true), SETTLE);
  }
  function draw() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    // A view with no size yet is drawn by the resize that gives it one.
    if (!params || away || !w || !h) return;
    const { origin: _origin, ...look } = params;
    const next = JSON.stringify([look, w, h]);
    if (next === drawn) return;
    drop();
    applyTokens(root, params.tokens, params.theme);
    let up = false;
    const onFrame = (placements) => {
      if (up || !placements.length) return;
      up = true;
      post({ rendered: true });
      wake();
    };
    const still = win.matchMedia("(prefers-reduced-motion: reduce)").matches;
    try {
      gallery = createGallery(container, onFrame, sceneOptions(params, w, still, (key) => post({ select: key })));
    } catch {
      return fail();
    }
    drawn = next;
  }

  for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "wheel"]) container.addEventListener(type, wake, { capture: true, passive: true });
  // The context goes when the system needs its memory, most often while the app is away.
  container.addEventListener("webglcontextlost", () => {
    drop();
    if (++losses > LOSSES) return fail();
    draw();
  }, true);
  // A model that can't be had leaves a promise nobody else is waiting for.
  win.addEventListener("unhandledrejection", () => { if (gallery) fail(); });
  new win.ResizeObserver(() => {
    win.clearTimeout(resize);
    resize = win.setTimeout(draw, RESIZE);
  }).observe(container);

  return {
    receive(d) {
      if (d?.hello) return post({ ready: true });
      if (typeof d?.away === "boolean") {
        away = d.away;
        if (away) {
          win.clearTimeout(settle);
          gallery?.setPaused(true);
        } else {
          draw();
          wake();
        }
        return;
      }
      const next = galleryParams(d);
      if (!next) return;
      params = next;
      draw();
    },
  };
}
