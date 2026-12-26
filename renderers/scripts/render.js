// The render page. Loaded on the render origin, inside a sandboxed iframe
// on the product page, at the top of an app's web view (host.js), or
// standing alone for an ephemeral link. It speaks
// itty-bitty's renderer contract: the renderer is a module that reads
// `window.params.body` (and media_type, subtype, title) and uses `el` to
// build DOM. Nothing here talks to the API: bytes arrive by postMessage, from
// the app, or in the fragment.
import { decodeLink, textOf } from "./link.js";
import { lookup } from "../src/registry.js";
import { el } from "../src/el.js";
import { hostOf } from "./host.js";
import { batchOf } from "./batch.js";
import { applyTokens, colorTokens } from "./tokens.js";

// The same `el` the page-trusted modules import, so a module draws the same
// DOM in either host. `el.trust` exists only here: a frame renderer that runs
// content may insert markup; a page renderer may not (the lint rule).
el.trust = (html) => {
  if (!html?.length) return undefined;
  const t = document.createElement("template");
  t.innerHTML = html;
  return Array.from(t.content.childNodes);
};
window.el = el;

let registry = null;
async function loadRegistry() {
  if (!registry) registry = await fetch("/renderers.json").then((r) => r.json());
  return registry;
}

/** The registry entry for a media type and sub-type, or the generic fallback. */
export async function rendererFor(mediaType, subtype) {
  return lookup(await loadRegistry(), mediaType, subtype);
}

function loadStyle(href) {
  return new Promise((resolve) => document.head.appendChild(el("link", { rel: "stylesheet", href, onload: resolve, onerror: resolve })));
}
function loadScript(src) {
  return new Promise((resolve, reject) => document.head.appendChild(el("script", { src, onload: resolve, onerror: () => reject(new Error("script failed: " + src)) })));
}
// A module-shaped renderer (plans/13) mounts into the body and gets later
// params through its handle. A legacy itty-bitty script has no default
// export: it either drew itself as it loaded (reading window.params), or it
// defines a global render() that its own page would have called after the
// message (recipe.html upstream), so the frame calls it. Either way a
// second render reloads the frame.
let handle = null;
let rendered = false;
const host = hostOf(window);
const port = { post: host.post };
// A frame's height is the document's, never less than the frame's own. An
// app sizes its web view by it, so there it is the drawing's, which can also
// come down: another thing, a wider screen.
let told = null;
function tellHeight() {
  if (!host.app) return port.post({ resize: Math.ceil(document.documentElement.scrollHeight) });
  const height = Math.ceil(document.body.getBoundingClientRect().bottom + window.scrollY);
  if (height !== told) port.post({ resize: (told = height) });
}
let watching = false;
function watchHeight() {
  if (watching || typeof ResizeObserver === "undefined") return;
  watching = true;
  new ResizeObserver(tellHeight).observe(document.body);
}

/** The params a renderer reads, with the host's colors set on the root. */
function dress(params) {
  // Embedded in the product, the page says `display`; standing alone (an
  // ephemeral link, the frame opened as a page), the drawing is the page.
  const full = { ...params, base: location.origin, frame: true, display: params.display ?? (window === window.parent ? "full" : "inline"), theme: params.theme === "dark" || params.theme === "light" ? params.theme : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light" };
  if ("tokens" in params) full.tokens = colorTokens(params.tokens);
  if (host.app || full.tokens) applyTokens(document.documentElement, full.tokens, full.theme);
  return full;
}

export async function render(params) {
  const full = dress(params);
  if (handle) {
    // An app's page is the whole view, so a new theme reaches the root too.
    if (host.app) themeRoot(params.theme);
    return handle.update(full);
  }
  if (rendered) location.reload();
  rendered = true;
  const entry = await rendererFor(params.media_type, params.subtype);
  if (!entry) return showError("No renderer for " + params.media_type);
  const scriptUrl = new URL(entry.script, location.origin).href;
  document.head.appendChild(el("base", { href: scriptUrl, target: "_top" }));
  window.script = scriptUrl;
  window.params = { ...full, script: scriptUrl, origin: params.origin ?? null };
  if (params.title) document.title = params.title;
  document.body.dataset.mediaType = params.media_type;
  themeRoot(params.theme);
  if (entry.style) await loadStyle(new URL(entry.style, location.origin).href);
  try {
    if (entry.source) {
      // A classic script: its top-level functions are globals only when it
      // loads by script tag, not by import(). It drew itself as it loaded,
      // or defines render() for its page to call after the message.
      await loadScript(scriptUrl);
      if (typeof window.render === "function") window.render();
    } else {
      const mod = await import(scriptUrl);
      if (typeof mod.default === "function") handle = mod.default(document.body, window.params, port);
    }
  } catch (e) {
    console.error(e);
    showError("Renderer failed to load: " + scriptUrl);
  }
  watchHeight();
  port.post({ rendered: true, media_type: params.media_type });
}

// The product resolves light or dark and passes it; a renderer honors it
// through [data-theme] on the root (plans/09, Color). Absent, the frame
// follows the device.
function themeRoot(theme) {
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}

function showError(message) {
  document.body.replaceChildren(el("p.render-error", message));
}

const drawable = (d) => Boolean(d) && typeof d === "object" && ("body" in d || "items" in d) && Boolean(d.media_type);

if (host.app) {
  // An app calls this itself, by evaluating script in the page's own frame,
  // as it does for the share sheet (plans/16). Window messages go unheard: a
  // site drawn here runs in a frame below, and could only be posting its own.
  const batch = batchOf({
    post: host.post,
    find: rendererFor,
    dress(params) {
      themeRoot(params.theme);
      // What a drawing leaves bare is left clear, for the app's own tile behind it.
      for (const node of [document.documentElement, document.body]) node.style.background = "transparent";
      return dress(params);
    },
  });
  window.menagerie = {
    receive(d) {
      if (d?.batch) batch.receive(d.batch);
      else if (d?.hello) port.post({ ready: true });
      else if (drawable(d)) render({ ...d, origin: null });
    },
  };
} else {
  // Product page: bytes arrive by message. Only the embedding page may send
  // them; the frame checks nothing else because it holds no credentials.
  window.addEventListener("message", (e) => {
    const d = e.data;
    if (d?.hello && e.source === parent) return port.post({ ready: true });
    if (drawable(d)) render({ ...d, origin: e.origin });
  });
}

// Ephemeral link: the fragment holds everything.
async function fromFragment() {
  if (location.hash.length < 2) return;
  try {
    const link = await decodeLink(location.hash);
    await render({ body: textOf(link.bytes), media_type: link.mediaType, subtype: link.subtype, title: link.title, ephemeral: true });
  } catch (e) {
    showError("This link could not be opened: " + (e?.message ?? e));
  }
}
fromFragment();
window.addEventListener("hashchange", () => location.reload());
port.post({ ready: true });
