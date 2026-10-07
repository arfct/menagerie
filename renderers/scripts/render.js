// The render page. Loaded on the render origin, inside a sandboxed iframe
// on the product page or standing alone for an ephemeral link. It speaks
// itty-bitty's renderer contract: the renderer is a module that reads
// `window.params.body` (and media_type, subtype, title) and uses `el` to
// build DOM. Nothing here talks to the API: bytes arrive by postMessage or
// in the fragment.
import { decodeLink, textOf } from "./link.js";
import { lookup } from "../src/registry.js";
import { el } from "../src/el.js";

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
const port = { post: (message) => parent.postMessage(message, "*") };
let watching = false;
function watchHeight() {
  if (watching || typeof ResizeObserver === "undefined") return;
  watching = true;
  new ResizeObserver(() => port.post({ resize: Math.ceil(document.documentElement.scrollHeight) })).observe(document.body);
}

export async function render(params) {
  // Embedded in the product, the page says `display`; standing alone (an
  // ephemeral link, the frame opened as a page), the drawing is the page.
  const full = { ...params, base: location.origin, frame: true, display: params.display ?? (window === window.parent ? "full" : "inline"), theme: params.theme === "dark" || params.theme === "light" ? params.theme : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light" };
  if (handle) return handle.update(full);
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
  // The product resolves light or dark and passes it; a renderer honors it
  // through [data-theme] on the root (plans/09, Color). Absent, the frame
  // follows the device.
  if (params.theme === "light" || params.theme === "dark") document.documentElement.dataset.theme = params.theme;
  else delete document.documentElement.dataset.theme;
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
  parent.postMessage({ rendered: true, media_type: params.media_type }, "*");
}

function showError(message) {
  document.body.replaceChildren(el("p.render-error", message));
}

// Product page: bytes arrive by message. Only the embedding page may send
// them; the frame checks nothing else because it holds no credentials.
window.addEventListener("message", (e) => {
  const d = e.data;
  if (d?.hello && e.source === parent) return parent.postMessage({ ready: true }, "*");
  if (!d || typeof d !== "object" || !("body" in d || "items" in d) || !d.media_type) return;
  render({ ...d, origin: e.origin });
});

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
parent.postMessage({ ready: true }, "*");
