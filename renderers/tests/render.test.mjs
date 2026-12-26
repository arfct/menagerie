import { test } from "node:test";
import assert from "node:assert/strict";

// The frame page's script (scripts/render.js) in its three places: a frame,
// a plain tab, and an app's web view (src/README.md, In an app's web view).
// It runs as it loads, so each test gives it a window and imports it afresh.

const SURFACE = "--md-surface";
/** A renderer that keeps what it was given on the window. */
const MODULE = `data:text/javascript,export default (host, params, port) => { window.port = port; window.drawn = [params]; return { update: (p) => window.drawn.push(p) }; }`;

let loads = 0;
async function load({ parent, app, hash = "" } = {}) {
  const listeners = {};
  const styles = new Map();
  const self = [];
  const node = () => ({ dataset: {}, setAttribute() {}, appendChild() {} });
  const bodyBox = { bottom: 480.2 };
  const root = { dataset: {}, scrollHeight: 900, style: { setProperty: (k, v) => styles.set(k, v), removeProperty: (k) => styles.delete(k) } };
  const document = { documentElement: root, head: { appendChild() {} }, body: { dataset: {}, replaceChildren() {}, getBoundingClientRect: () => bodyBox }, createElement: node, createTextNode: (t) => t };
  const location = { origin: "https://render.example", hash, reloads: 0, reload() { this.reloads++; } };
  const window = { document, location, scrollY: 0, addEventListener: (type, f) => (listeners[type] = f), postMessage: (m, to) => self.push([m, to]), ...app };
  window.parent = parent ?? window;
  const observers = [];
  Object.assign(globalThis, {
    window, document, location, parent: window.parent, Node: class {},
    matchMedia: () => ({ matches: false }),
    fetch: async () => ({ json: async () => ({ renderers: { "*/*": { script: MODULE } } }) }),
    ResizeObserver: class { constructor(f) { observers.push(f); } observe() {} },
  });
  await import(`../scripts/render.js?load=${++loads}`);
  return { window, root, styles, self, bodyBox, location, resized: () => observers.forEach((f) => f()), message: (data, source) => listeners.message?.({ data, source, origin: "https://product.example" }) };
}
const settle = async (page, n = 1) => { for (let i = 0; i < 100 && (page.window.drawn?.length ?? 0) < n; i++) await new Promise((r) => setTimeout(r, 5)); await new Promise((r) => setTimeout(r, 5)); };
const note = { media_type: "text/plain", subtype: null, title: "Note", body: "hi", mode: "one", theme: "dark", display: "inline" };

test("in a frame it speaks to its parent as it always has", async () => {
  const heard = [];
  const parent = { postMessage: (m, to) => heard.push([m, to]) };
  const page = await load({ parent });
  assert.equal(page.window.menagerie, undefined);
  page.message({ hello: true }, parent);
  page.message(note, parent);
  await settle(page);
  page.resized();
  assert.deepEqual(heard, [[{ ready: true }, "*"], [{ ready: true }, "*"], [{ rendered: true, media_type: "text/plain" }, "*"], [{ resize: 900 }, "*"]]);
  assert.equal(page.window.drawn[0].origin, "https://product.example");
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.styles.size, 0);
  assert.equal("tokens" in page.window.drawn[0], false);
  page.message({ ...note, theme: "light" }, parent);
  assert.equal(page.window.drawn[1].theme, "light");
  assert.equal(page.root.dataset.theme, "dark");
});

test("in a plain tab it posts to itself and takes messages, with no way in for an app", async () => {
  const page = await load();
  assert.equal(page.window.menagerie, undefined);
  assert.deepEqual(page.self, [[{ ready: true }, "*"]]);
  page.message({ ...note, display: undefined }, page.window);
  await settle(page);
  assert.equal(page.window.drawn[0].display, "full");
  assert.deepEqual(page.self.at(-1), [{ rendered: true, media_type: "text/plain" }, "*"]);
});

const iosApp = () => { const sent = []; return { sent, app: { webkit: { messageHandlers: { menagerieRender: { postMessage: (m) => sent.push(m) } } } } }; };

test("in an app's web view it tells the app, and draws what the app hands it", async () => {
  const { sent, app } = iosApp();
  const page = await load({ app });
  assert.deepEqual(sent, [{ ready: true }]);
  assert.equal(page.window.menagerie.receive(note), undefined);
  await settle(page);
  assert.equal(page.window.drawn[0].body, "hi");
  assert.equal(page.window.drawn[0].display, "inline");
  assert.equal(page.window.drawn[0].frame, true);
  page.window.port.post({ select: "a" });
  assert.deepEqual(sent.slice(1), [{ rendered: true, media_type: "text/plain" }, { select: "a" }]);
  assert.deepEqual(page.self, []);
  page.window.menagerie.receive({ hello: true });
  assert.deepEqual(sent.at(-1), { ready: true });
});

test("an app's web view reports the drawing's own height, which can shrink below the view's", async () => {
  const { sent, app } = iosApp();
  const page = await load({ app });
  page.window.menagerie.receive(note);
  await settle(page);
  page.resized();
  page.resized();
  page.bodyBox.bottom = 120;
  page.resized();
  assert.deepEqual(sent.filter((m) => m.resize), [{ resize: 481 }, { resize: 120 }]);
});

test("in an app's web view, messages from other windows draw nothing", async () => {
  const { sent, app } = iosApp();
  const page = await load({ app });
  page.message(note, {});
  page.message(note, page.window);
  page.message({ hello: true }, page.window);
  for (const junk of [null, undefined, "x", 3, {}, { body: "no type" }, { media_type: "text/plain" }]) page.window.menagerie.receive(junk);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(page.window.drawn, undefined);
  assert.deepEqual(sent, [{ ready: true }]);
});

test("the app's colors and theme go on the root, and change in place", async () => {
  const { app } = iosApp();
  const page = await load({ app });
  page.window.menagerie.receive({ ...note, tokens: { [SURFACE]: "#121511", "--md-primary": "url(https://evil.example)" } });
  await settle(page);
  assert.deepEqual([...page.styles], [[SURFACE, "#121511"]]);
  assert.deepEqual(page.window.drawn[0].tokens, { [SURFACE]: "#121511" });
  assert.equal(page.root.dataset.theme, "dark");
  assert.equal(page.root.style.colorScheme, "dark");
  page.window.menagerie.receive({ ...note, theme: "light", tokens: { [SURFACE]: "#eceee4" } });
  assert.deepEqual([...page.styles], [[SURFACE, "#eceee4"]]);
  assert.equal(page.root.dataset.theme, "light");
  assert.equal(page.root.style.colorScheme, "light");
  page.window.menagerie.receive(note);
  assert.equal(page.styles.size, 0);
  assert.equal(page.root.style.colorScheme, "");
  assert.equal(page.window.drawn.length, 3);
  assert.equal(page.location.reloads, 0);
});

// Batch mode (src/README.md, Many previews from one page).

/** A module for the batch page: a body of `hang` never says it rendered, `png` gives its own picture, `blank` draws nothing, `broken` has a picture that fails. */
const STILL = `data:text/javascript,export default (host, params, port) => { (window.stills ??= []).push(params); if (params.body === "hang") return; if (params.body === "png") port.post({ image: new Blob(["PNG!"]) }); if (params.body === "broken") host.fail(); host.firstElementChild = { childNodes: params.body === "blank" ? [] : [1] }; port.post({ rendered: true }); return { unmount() { (window.gone ??= []).push(params.body); } }; }`;

async function batchPage() {
  const { sent, app } = iosApp();
  const page = await load({ app });
  globalThis.fetch = async () => ({ json: async () => ({ renderers: {
    "*/*": { script: STILL, modes: ["one", "preview"] },
    "text/html": { script: STILL, trust: "frame", modes: ["one", "preview"], scripts: { preview: STILL } },
    "application/json": { script: STILL },
  } }) });
  globalThis.requestAnimationFrame = (f) => setTimeout(f, 0);
  globalThis.document.createElement = () => ({ style: {}, remove() {}, querySelectorAll: () => [], addEventListener(type, f) { if (type === "error") this.fail = f; } });
  globalThis.document.documentElement.style.background = "";
  globalThis.document.body.style = {};
  const ask = (draw, body, rest = {}) => page.window.menagerie.receive({ batch: { draw, size: 170, params: { media_type: "text/plain", body, theme: "dark", ...rest } } });
  const answers = () => sent.filter((m) => m.batch).map((m) => m.batch);
  const until = async (n) => { for (let i = 0; i < 100 && answers().length < n; i++) await new Promise((r) => setTimeout(r, 5)); return answers(); };
  return { page, sent, ask, answers, until };
}

test("batch mode answers the app's hello, and a page without it would not", async () => {
  const { page, answers } = await batchPage();
  page.window.menagerie.receive({ batch: { hello: true } });
  assert.deepEqual(answers(), [{ ready: 1 }]);
});

test("one load draws many previews, each taken down before the next", async () => {
  const { page, sent, ask, until } = await batchPage();
  ask("1", "a");
  await until(1);
  ask("2", "png");
  await until(2);
  ask("3", "c", { theme: "light" });
  assert.deepEqual(await until(3), [{ drawn: "1" }, { drawn: "2", png: btoa("PNG!") }, { drawn: "3" }]);
  assert.equal(page.location.reloads, 0);
  assert.deepEqual(page.window.gone, ["a", "png"]);
  assert.deepEqual(page.window.stills.map((p) => [p.mode, p.image, p.theme]), [["preview", true, "dark"], ["preview", true, "dark"], ["preview", true, "light"]]);
  assert.equal(page.root.dataset.theme, "light");
  assert.deepEqual(sent.filter((m) => !m.batch), [{ ready: true }]);
});

test("batch mode refuses frame-trusted types, types with no preview, and asks it can't read", async () => {
  const { page, ask, until } = await batchPage();
  ask("1", "<script>1</script>", { media_type: "text/html" });
  await until(1);
  ask("2", "{}", { media_type: "application/json" });
  await until(2);
  page.window.menagerie.receive({ batch: { draw: "3", size: 1e9, params: { media_type: "text/plain", body: "x" } } });
  page.window.menagerie.receive({ batch: { draw: "4", size: 170 } });
  for (const junk of [true, 3, "x", {}, { draw: 5 }]) page.window.menagerie.receive({ batch: junk });
  assert.deepEqual(await until(4), [{ failed: "1" }, { failed: "2" }, { failed: "3" }, { failed: "4" }]);
  assert.equal(page.window.stills, undefined);
});

test("a preview that draws nothing or loses a picture fails, and one that hangs gives way to the next", async () => {
  const { ask, until, page } = await batchPage();
  ask("1", "blank");
  await until(1);
  ask("2", "broken");
  await until(2);
  ask("3", "hang");
  for (let i = 0; i < 100 && page.window.stills.length < 3; i++) await new Promise((r) => setTimeout(r, 5));
  ask("4", "fine");
  assert.deepEqual(await until(3), [{ failed: "1" }, { failed: "2" }, { drawn: "4" }]);
});
