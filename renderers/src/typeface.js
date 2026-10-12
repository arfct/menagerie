// Typeface renderer (plans/43, 5): an Artifact Typeface, a type family as
// its foundry or library shows it, kept as a link to that page. One: the
// specimen picture (the product's preview of the thing's image), the
// foundry and the library, the family's name, its class and style count,
// the description, and Open. A Google Fonts family also gets a live
// specimen set in the face itself, its stylesheet loaded from
// fonts.googleapis.com by a <link> inside the drawing (the product's CSP
// allows that host for styles and fonts.gstatic.com for the faces) and
// gone with the drawing. Preview: the picture, else "Aa" in the face (live
// for Google Fonts) with the name. Old font/* files draw with ./font.js.
import { thumbHashToDataURL } from "thumbhash";
import { el, safeHref } from "./el.js";
import { defineRenderer } from "./harness.js";

const CSS = `
.r-typeface { font-size: 15px; line-height: 1.5; color: inherit; }
.r-typeface .picture { position: relative; overflow: hidden; aspect-ratio: 1.91 / 1; max-height: 360px; border-radius: 12px; background: rgba(127,127,127,0.12) center / cover no-repeat; }
.r-typeface .picture img { display: block; width: 100%; height: 100%; object-fit: cover; }
.r-typeface .body { padding: 14px 4px 4px; display: grid; gap: 6px; }
.r-typeface.full .body { padding: 16px; max-width: 760px; }
.r-typeface .site { font-size: 13px; opacity: 0.7; }
.r-typeface h1 { font-size: 1.2em; line-height: 1.3; margin: 0; }
.r-typeface p { margin: 0; }
.r-typeface .meta { font-size: 13px; opacity: 0.7; }
.r-typeface .specimen { display: grid; gap: 8px; margin: 8px 0 4px; padding: 16px; border-radius: 12px; background: rgba(127,127,127,0.08); overflow-wrap: anywhere; }
.r-typeface .specimen .big { font-size: 48px; line-height: 1.1; }
.r-typeface .specimen .row { font-size: 24px; line-height: 1.3; letter-spacing: 0.02em; }
.r-typeface .specimen .pangram { font-size: 18px; line-height: 1.4; }
.r-typeface .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.r-typeface .actions a { font: inherit; font-size: 14px; font-weight: 600; color: inherit; text-decoration: none; border: 1px solid rgba(127,127,127,0.35); border-radius: 999px; padding: 6px 14px; }
.r-typeface .actions a:hover { background: rgba(127,127,127,0.1); }
.r-typeface.preview { height: 100%; }
.r-typeface.preview .picture { height: 100%; max-height: none; aspect-ratio: auto; border-radius: 0; }
.r-typeface.preview .face { display: grid; place-content: center; justify-items: center; gap: 6px; height: 100%; padding: 12px; box-sizing: border-box; text-align: center; background: var(--md-surface-container, #e2e4da); color: var(--md-on-surface, #23241f); }
.r-typeface.preview .aa { font-size: 64px; line-height: 1; }
.r-typeface.preview .name { font-size: 13px; font-weight: 600; font-family: system-ui, sans-serif; }
`;

const PANGRAM = "Sphinx of black quartz, judge my vow.";
const CAPS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LOWER = "abcdefghijklmnopqrstuvwxyz 0123456789";

const CLASSES = { Serif: "Serif", SansSerif: "Sans serif", Monospace: "Monospace", Display: "Display", Script: "Script" };

const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
/** A JSON-LD value as a name: a string, or the names of the things it lists. */
const namesOf = (v) => list(v).map((x) => (typeof x === "string" ? x : typeof x?.name === "string" ? x.name : null)).filter(Boolean).join(", ") || null;

/** The family a Google Fonts specimen URL names ("Instrument Sans"), or null for any other page. */
export function googleFamily(url) {
  try {
    const u = new URL(url);
    if (u.hostname !== "fonts.google.com") return null;
    const m = /^\/specimen\/([^/]+)/.exec(u.pathname);
    return m ? decodeURIComponent(m[1].replace(/\+/g, " ")).trim() || null : null;
  } catch {
    return null;
  }
}

/** The stylesheet that serves a Google Fonts family's regular face. */
export function googleCssUrl(family) {
  return `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}&display=swap`;
}

/** The record a body draws: name, url, foundry, library, class, styles, license, image, description, and the Google family when there is one; null when the body does not parse. */
export function parse(p) {
  let d;
  try {
    d = JSON.parse(p.body);
  } catch {
    return null;
  }
  if (Array.isArray(d)) d = d[0];
  if (!d || typeof d !== "object") return null;
  const url = typeof d.url === "string" ? d.url : null;
  const cls = list(d.typefaceClassification).map((c) => String(c).replace(/^.*[:/]/, ""))[0] ?? null;
  const image = list(d.image)[0];
  return {
    name: (typeof d.name === "string" && d.name) || p.title || "Typeface",
    url,
    foundry: namesOf(d.creator),
    library: namesOf(d.publisher),
    classification: cls ? (CLASSES[cls] ?? cls) : null,
    styles: Number.isInteger(d.styleCount) ? d.styleCount : null,
    image: typeof image === "string" ? image : typeof image?.url === "string" ? image.url : null,
    description: typeof d.description === "string" ? d.description : null,
    google: url ? googleFamily(url) : null,
  };
}

/** The line under the picture: who made it and who offers it, each once. */
export function siteLine(t) {
  return [t.foundry, t.library && t.library !== t.foundry ? t.library : null].filter(Boolean).join(" · ") || null;
}

/** The facts line: class and style count. */
export function metaLine(t) {
  return [t.classification, t.styles ? `${t.styles} ${t.styles === 1 ? "style" : "styles"}` : null].filter(Boolean).join(" · ") || null;
}

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/** The stylesheet for a Google family, as an element inside the drawing, and the family name to set text in. */
function liveFace(t) {
  if (!t.google) return { link: null, family: null };
  return { link: el("link", { rel: "stylesheet", href: googleCssUrl(t.google), referrerpolicy: "no-referrer" }), family: `"${t.google.replace(/["\\]/g, "")}", system-ui, sans-serif` };
}

function picture(src, hash) {
  const box = el("div.picture", el("img", { src, alt: "", loading: "lazy", referrerpolicy: "no-referrer", onerror: () => box.remove() }));
  if (hash) {
    try {
      box.style.backgroundImage = `url(${thumbHashToDataURL(Uint8Array.from(atob(hash), (c) => c.charCodeAt(0)))})`;
    } catch {
      /* a bad hash draws no placeholder */
    }
  }
  return box;
}

function drawOne(host, p) {
  const t = parse(p);
  if (!t) return host.replaceChildren(el("div.r-typeface", el("p", "This typeface could not be read.")));
  const full = p.display !== "inline";
  const src = p.preview?.url ?? t.image;
  const { link, family } = liveFace(t);
  const page = safeHref(t.url);
  const specimen = family
    ? el("div.specimen", { style: { fontFamily: family } }, [el("div.big", t.name), el("div.row", CAPS), el("div.row", LOWER), el("p.pangram", PANGRAM)])
    : null;
  host.replaceChildren(el("div.r-typeface", { class: `r-typeface one ${full ? "full" : ""}` }, [
    link,
    src ? picture(src, p.preview?.hash) : null,
    el("div.body", [
      siteLine(t) ? el("div.site", siteLine(t)) : null,
      full ? el("h1", t.name) : null,
      metaLine(t) ? el("p.meta", metaLine(t)) : null,
      specimen,
      t.description ? el("p", t.description) : null,
      page ? el("div.actions", el("a", { href: page, target: "_top", rel: "noopener noreferrer" }, `Open ${hostOf(page)}`)) : null,
    ]),
  ]));
}

function drawPreview(host, p) {
  const t = parse(p);
  if (!t) return host.replaceChildren(el("div.r-typeface.preview", el("p", "Nothing to show.")));
  const src = p.preview?.url ?? t.image;
  if (src) return host.replaceChildren(el("div.r-typeface.preview", picture(src, p.preview?.hash)));
  const { link, family } = liveFace(t);
  host.replaceChildren(el("div.r-typeface.preview", [link, el("div.face", [el("div.aa", { style: family ? { fontFamily: family } : {} }, "Aa"), el("div.name", t.name)])]));
}

export default defineRenderer({ style: ["typeface", CSS], one: drawOne, preview: drawPreview });
