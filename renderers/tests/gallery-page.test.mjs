import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { galleryPage, galleryParams, sceneOptions } from "../scripts/gallery-page.js";

// The gallery page (src/README.md, The gallery page): what it takes from an
// app, what it hands the scene, and what it says back.

const tokens = { "--md-surface": "#121511", "--md-on-surface": "#e3e5db", "--md-primary": "#8fd2a8" };
const params = { types: { book: { title: "Books", count: 3 } }, theme: "dark", tokens, origin: { x: 0, y: 12 } };

/** A page with a stand-in for the scene, and timers and sizes that move when told. */
function page({ still = false, broken = false } = {}) {
  const at = { posted: [], scenes: [], timers: new Map(), listeners: {}, onWindow: {}, size: null };
  let id = 0;
  const root = { dataset: {}, style: { setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; } } };
  const win = {
    document: { documentElement: root },
    setTimeout: (run) => (at.timers.set(++id, run), id),
    clearTimeout: (t) => at.timers.delete(t),
    matchMedia: () => ({ matches: still }),
    addEventListener: (type, run) => { at.onWindow[type] = run; },
    ResizeObserver: class { constructor(run) { at.resized = run; } observe() {} },
  };
  at.container = { clientWidth: 400, clientHeight: 800, addEventListener: (type, run) => { at.listeners[type] = run; } };
  at.elapse = () => { const due = [...at.timers.values()]; at.timers.clear(); due.forEach((run) => run()); };
  const createGallery = (_container, onFrame, options) => {
    if (broken) throw new Error("no WebGL");
    const scene = { options, disposed: false, paused: false, frame: () => onFrame([{}]), dispose() { this.disposed = true; }, setPaused(p) { this.paused = p; } };
    at.scenes.push(scene);
    return scene;
  };
  at.page = galleryPage({ win, container: at.container, post: (m) => at.posted.push(m), createGallery });
  at.root = root;
  return at;
}

test("params keep known shapes and drop the rest", () => {
  const read = galleryParams({
    types: { book: { title: "Books", count: 3, html: "<b>" }, film: { title: "Films", count: 0 }, "../x": { title: "X", count: 1 }, wine: { title: 4, count: 1 }, app: null },
    theme: "sepia", tokens: { "--md-surface": "url(https://evil.example)", "--md-primary": "#8fd2a8", "--other": "#fff" }, origin: { x: "1", y: 1e9 }, plainShadows: "yes",
  });
  assert.deepEqual(read, { types: [["book", { title: "Books", count: 3 }]], theme: "light", tokens: { "--md-primary": "#8fd2a8" }, origin: { x: 0, y: 2000 }, plainShadows: false });
  for (const bad of [null, undefined, "x", 3, {}, { types: null }, { types: "book" }, { types: [] }]) assert.equal(galleryParams(bad), null);
});

test("the scene is set up as the website sets it", () => {
  const options = sceneOptions(galleryParams(params), 400, false, () => {});
  assert.equal(options.spacing, 1);
  assert.equal(options.background, 0x121511);
  assert.deepEqual([...options.lit], ["book"]);
  assert.deepEqual(options.labels.get("book"), { title: "Books", count: 3 });
  assert.deepEqual(options.markColors, { ink: "#e3e5db", accent: "#8fd2a8" });
  assert.equal(options.tilt, true);
  assert.equal(sceneOptions(galleryParams(params), 1024, true, () => {}).spacing, 0.75);
  assert.equal(sceneOptions(galleryParams(params), 400, true, () => {}).tilt, false);
  assert.equal(sceneOptions(galleryParams({ types: {} }), 400, false, () => {}).lit, undefined);
});

test("it says ready when asked, rendered once, and what was tapped", () => {
  const at = page();
  at.page.receive({ hello: true });
  at.page.receive(params);
  at.scenes[0].frame();
  at.scenes[0].frame();
  at.scenes[0].options.onSelect("book");
  at.scenes[0].options.onSelect(null);
  assert.deepEqual(at.posted, [{ ready: true }, { rendered: true }, { select: "book" }, { select: null }]);
  assert.equal(at.root.style["--md-surface"], "#121511");
});

test("a message that changes nothing drawn leaves the field alone; new colors draw it again", () => {
  const at = page();
  at.page.receive(params);
  at.page.receive({ ...params, origin: { x: 5, y: 5 } });
  at.page.receive("junk");
  assert.equal(at.scenes.length, 1);
  at.page.receive({ ...params, theme: "light" });
  assert.equal(at.scenes.length, 2);
  assert.equal(at.scenes[0].disposed, true);
});

test("a still field stops drawing, and a touch starts it", () => {
  const at = page();
  at.page.receive(params);
  at.scenes[0].frame();
  at.elapse();
  assert.equal(at.scenes[0].paused, true);
  at.listeners.pointerdown();
  assert.equal(at.scenes[0].paused, false);
});

test("away, nothing is drawn or started until it is back", () => {
  const at = page();
  at.page.receive(params);
  at.page.receive({ away: true });
  assert.equal(at.scenes[0].paused, true);
  at.listeners.pointermove();
  assert.equal(at.scenes[0].paused, true);
  at.page.receive({ ...params, theme: "light" });
  assert.equal(at.scenes.length, 1);
  at.page.receive({ away: false });
  assert.equal(at.scenes.length, 2);
  assert.equal(at.scenes[1].paused, false);
});

test("a new size is drawn once it holds, and no size is not drawn", () => {
  const at = page();
  at.container.clientHeight = 0;
  at.page.receive(params);
  assert.equal(at.scenes.length, 0);
  at.container.clientHeight = 800;
  at.resized();
  at.elapse();
  assert.equal(at.scenes.length, 1);
  at.resized();
  at.elapse();
  assert.equal(at.scenes.length, 1);
});

test("a lost context is drawn again, and given up on when it keeps going", () => {
  const at = page();
  at.page.receive(params);
  for (let i = 0; i < 3; i++) at.listeners.webglcontextlost();
  assert.equal(at.scenes.length, 4);
  assert.deepEqual(at.posted, []);
  at.listeners.webglcontextlost();
  assert.deepEqual(at.posted, [{ failed: true }]);
  assert(at.scenes.every((s) => s.disposed));
});

test("no WebGL, or a model that can't be had, is a failure the app hears of", () => {
  const none = page({ broken: true });
  none.page.receive(params);
  assert.deepEqual(none.posted, [{ failed: true }]);
  const at = page();
  at.page.receive(params);
  at.onWindow.unhandledrejection();
  assert.deepEqual(at.posted, [{ failed: true }]);
});

const built = new URL("../../render/public/gallery.html", import.meta.url);
test("the built page names files that exist and has no inline script or style", { skip: !existsSync(built) && "render/public is not built" }, () => {
  const html = readFileSync(built, "utf8");
  const files = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  assert(files.length > 10);
  for (const file of files) assert(existsSync(new URL(`../../render/public${file}`, import.meta.url)), file);
  assert.doesNotMatch(html, /<script(?![^>]*src=)|<style|style=/);
});
