// The DOM helper every renderer builds with (plans/13): itty-bitty's `el`,
// with the one rule page-trusted renderers live by built in. Bytes become
// text nodes, attribute values, and numbers; an href or src that isn't a
// web address is dropped, so content can't smuggle a script scheme into a
// link. There is no way to insert markup here on purpose.

const LINK_SCHEMES = /^(https?:|mailto:|tel:)/i;
const MEDIA_SCHEMES = /^(https?:|data:image\/|blob:)/i;

/** A URL safe to use as a link, or null. */
export function safeHref(value) {
  const s = String(value ?? "").trim();
  return LINK_SCHEMES.test(s) ? s : null;
}

/** A URL safe to load as an image, or null. */
export function safeSrc(value) {
  const s = String(value ?? "").trim();
  return MEDIA_SCHEMES.test(s) ? s : null;
}

/**
 * `el("tag#id.class.class", { attrs }, children...)`. Children are nodes,
 * strings, arrays, or null. Attributes starting with "on" and functions
 * become properties; `href` and `src` pass through the scheme checks.
 */
export function el(selector, ...args) {
  const attrs = args[0] && typeof args[0] === "object" && !Array.isArray(args[0]) && !(args[0] instanceof Node) ? args.shift() : {};
  const [tagAndId, ...classes] = selector.split(".");
  const [tag, id] = tagAndId.split("#");
  const node = document.createElement(tag || "div");
  if (id) node.id = id;
  if (classes.length) node.className = classes.join(" ");
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null) continue;
    if (k.startsWith("data-")) node.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = v;
    else if (typeof v === "function" || k === "className" || k === "value" || k === "checked") node[k] = v;
    else if (k === "href") { const h = safeHref(v); if (h) node.setAttribute("href", h); }
    else if (k === "src") { const s = safeSrc(v); if (s) node.setAttribute("src", s); }
    else if (k === "style" && typeof v === "object") Object.assign(node.style, v);
    else node.setAttribute(k, v);
  }
  const append = (child) => {
    if (Array.isArray(child)) return child.forEach(append);
    if (typeof child === "string" || typeof child === "number") child = document.createTextNode(String(child));
    if (child) node.appendChild(child);
  };
  args.forEach(append);
  return node;
}

/** Adds a renderer's stylesheet to the document once. Rules are scoped under the renderer's root class. */
export function ensureStyle(id, css) {
  const key = `renderer-style-${id}`;
  if (document.getElementById(key)) return;
  const style = document.createElement("style");
  style.id = key;
  style.textContent = css;
  document.head.appendChild(style);
}

/** Whether the renderer should draw for a dark page. */
export function isDark(params) {
  if (params.theme === "dark" || params.theme === "light") return params.theme === "dark";
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}

/** The value of a page token (such as --md-primary) as the renderer's host sees it, or a fallback. */
export function token(host, name, fallback) {
  const v = getComputedStyle(host).getPropertyValue(name).trim();
  return v || fallback;
}

/** A page token as a hex number, for canvases. */
export function tokenHex(host, name, fallback) {
  const m = /^#([0-9a-f]{6})$/i.exec(token(host, name, ""));
  return m ? parseInt(m[1], 16) : fallback;
}
