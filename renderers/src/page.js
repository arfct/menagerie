// A web page as a thing (plans/42): a JSON-LD WebPage with the page's own
// title, description, picture, site, icon, author, and date, or the older
// text/uri-list body, a bare URL per line. Drawn as a rich link: the
// picture across the top, the site line, the title, the description, and
// Open. Where the product says the page allows it (params.page.embeddable),
// "Show the page" puts the live page in a sandboxed frame; never on load,
// never in a preview. Preview: the picture, or the icon on the site's tint
// with the title.
import { thumbHashToAverageRGBA, thumbHashToDataURL } from "thumbhash";
import { sizedImage } from "../../spec/catalog/index.js";
import { el, safeHref, safeSrc } from "./el.js";
import { defineRenderer } from "./harness.js";

const CSS = `
.r-page { font-size: 15px; line-height: 1.5; color: inherit; }
.r-page .picture, .r-page .noimage { position: relative; overflow: hidden; background: rgba(127,127,127,0.12); }
.r-page .picture::before { content: ""; position: absolute; inset: 0; background: var(--placeholder, none) center / cover var(--placeholder-color, transparent); opacity: 0.5; }
.r-page .picture img { position: relative; display: block; width: 100%; height: 100%; object-fit: cover; transition: opacity 0.8s cubic-bezier(0.4, 0, 0.2, 1); }
.r-page .picture img.is-loading { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .r-page .picture img { transition: none; } }
.r-page.one .picture { aspect-ratio: 1.91 / 1; max-height: 360px; border-radius: 12px; }
.r-page.one .picture img { height: auto; aspect-ratio: 1.91 / 1; }
.r-page .body { padding: 14px 4px 4px; display: grid; gap: 6px; }
.r-page.full .body { padding: 16px; max-width: 720px; }
.r-page .site { display: flex; align-items: center; gap: 8px; font-size: 13px; opacity: 0.7; min-width: 0; }
.r-page .site img { width: 16px; height: 16px; border-radius: 3px; flex: none; }
.r-page .site .domain { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.r-page .site .dot { opacity: 0.6; }
.r-page h1 { font-size: 1.2em; line-height: 1.3; margin: 0; }
.r-page p { margin: 0; }
.r-page .meta { font-size: 13px; opacity: 0.7; }
.r-page .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.r-page .actions a, .r-page .actions button { font: inherit; font-size: 14px; font-weight: 600; color: inherit; text-decoration: none; border: 1px solid rgba(127,127,127,0.35); border-radius: 999px; padding: 6px 14px; background: transparent; cursor: pointer; }
.r-page .actions a:hover, .r-page .actions button:hover { background: rgba(127,127,127,0.1); }
.r-page .frame { margin-top: 12px; border: 1px solid rgba(127,127,127,0.25); border-radius: 12px; overflow: hidden; background: #fff; }
.r-page .frame iframe { display: block; width: 100%; height: min(70vh, 900px); border: 0; }
.r-page.preview { height: 100%; }
.r-page.preview .picture { height: 100%; }
.r-page.preview .noimage { display: grid; place-content: center; justify-items: center; gap: 10px; height: 100%; padding: 12px; box-sizing: border-box; text-align: center; font-size: 13px; font-weight: 600; }
.r-page.preview .noimage img { width: 40px; height: 40px; border-radius: 8px; }
.r-page.preview .noimage .title { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.r-page .list { display: grid; gap: 6px; padding: 12px; }
`;

const CARD_WIDTH = 640;

/** The page record from either body: a JSON-LD WebPage, or a uri-list's first address as a page with no more than its URL. */
export function parse(p) {
  const mt = (p.media_type || "").toLowerCase();
  if (mt === "text/uri-list") {
    const urls = (p.body || "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
    return urls.length ? { url: urls[0], name: p.title || hostOf(urls[0]), more: urls.slice(1) } : null;
  }
  try {
    const d = JSON.parse(p.body);
    const page = Array.isArray(d) ? d[0] : d;
    if (!page || typeof page !== "object") return null;
    return { ...page, name: page.name || p.title || hostOf(page.url), more: [] };
  } catch {
    return null;
  }
}

/** The host, without www, for a line under a title. */
export function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return String(url ?? "");
  }
}

/** A JSON-LD value as a name: a string, or a thing's name. */
export const nameOf = (v) => (v == null ? null : typeof v === "object" ? (Array.isArray(v) ? nameOf(v[0]) : nameOf(v.name)) : String(v));

/** A date as its year, month, and day in the reader's language, or the string as given. */
export function dateOf(v) {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? String(v) : new Date(t).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}

function placeholder(hash) {
  if (!hash) return null;
  try {
    const bytes = Uint8Array.from(atob(hash), (c) => c.charCodeAt(0));
    const { r, g, b } = thumbHashToAverageRGBA(bytes);
    return { "--placeholder-color": `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)})`, "--placeholder": `url(${thumbHashToDataURL(bytes)})` };
  } catch {
    return null;
  }
}

/** The picture with its ThumbHash under it, fading in; on failure, what `fallback` makes. */
function picture(src, hash, fallback) {
  const tint = placeholder(hash);
  const img = el("img", { src, alt: "", loading: "lazy", referrerpolicy: "no-referrer", onload: () => img.classList.remove("is-loading"), onerror: () => box.replaceWith(fallback()) });
  if (!img.complete) img.classList.add("is-loading");
  const box = el("div.picture", img);
  for (const [k, v] of Object.entries(tint ?? {})) box.style.setProperty(k, v);
  return box;
}

/** The icon the page's publisher names, as an image, or nothing. */
function icon(page) {
  const logo = page.publisher?.logo;
  const src = typeof logo === "string" ? safeSrc(logo) : null;
  return src ? el("img", { src, alt: "", referrerpolicy: "no-referrer", onerror: (e) => e.target.remove() }) : null;
}

/** The site line: the icon, the site's name, and the domain when it says more than the name. */
function siteLine(page, p) {
  const site = nameOf(page.publisher) || p.page?.site_name || null;
  const domain = hostOf(page.url);
  const parts = [icon(page), site ? el("span.name", site) : null, site && site.toLowerCase() !== domain.toLowerCase() ? el("span.dot", "·") : null, site?.toLowerCase() === domain.toLowerCase() ? null : el("span.domain", domain)];
  return el("div.site", parts);
}

/** The rating line from the product's page record (plans/38), when the site rates. */
function ratingLine(p) {
  const r = p.page;
  if (!r || typeof r.rating !== "number") return null;
  return el("p.meta", `${r.rating.toFixed(1)}★${typeof r.rating_count === "number" ? ` (${r.rating_count.toLocaleString("en-US")})` : ""} on ${r.site_name ?? r.domain}`);
}

function noimage(page, withIcon) {
  return el("div.noimage", [withIcon ? icon(page) : null, el("span.title", page.name)]);
}

function drawPreview(host, p) {
  const page = parse(p);
  if (!page) return host.replaceChildren(el("div.r-page.preview", el("p", "Nothing to show.")));
  const src = p.preview?.url ?? (typeof page.image === "string" ? sizedImage(page.image, CARD_WIDTH) : null);
  host.replaceChildren(el("div.r-page.preview", src ? picture(src, p.preview?.hash, () => noimage(page, true)) : noimage(page, true)));
}

function drawOne(host, p) {
  const page = parse(p);
  if (!page) return host.replaceChildren(el("div.r-page.one", el("p", "Nothing to show.")));
  const full = p.display !== "inline";
  const link = safeHref(page.url);
  const src = p.preview?.url ?? (typeof page.image === "string" ? sizedImage(page.image, CARD_WIDTH) : null);
  const author = nameOf(page.author);
  const date = dateOf(page.datePublished);
  const meta = [author, date].filter(Boolean).join(" · ");
  const root = el("div.r-page", { class: `r-page one ${full ? "full" : ""}` });
  // The frame, when asked for: the live page, sandboxed, with no referrer and no way to steer this tab. Not in the render origin's frame, whose CSP frames nothing outside it.
  const canFrame = Boolean(link) && p.page?.embeddable === true && !p.frame;
  let frame = null;
  const showPage = () => {
    if (frame) return;
    frame = el("div.frame", el("iframe", { src: link, sandbox: "allow-scripts allow-same-origin allow-forms allow-popups", referrerpolicy: "no-referrer", loading: "lazy", title: page.name }));
    root.appendChild(frame);
    showButton.replaceWith(hideButton);
  };
  const hidePage = () => {
    frame?.remove();
    frame = null;
    hideButton.replaceWith(showButton);
  };
  const showButton = el("button", { type: "button", onclick: showPage }, "Show the page");
  const hideButton = el("button", { type: "button", onclick: hidePage }, "Hide the page");
  root.append(
    src ? picture(src, p.preview?.hash, () => el("span")) : null,
    el("div.body", [
      siteLine(page, p),
      full ? el("h1", page.name) : null,
      page.description ? el("p", String(page.description)) : null,
      meta ? el("p.meta", meta) : null,
      ratingLine(p),
      page.more?.length ? el("div.list", page.more.map((u) => el("a", { href: u, target: "_top", rel: "noopener noreferrer" }, u))) : null,
      el("div.actions", [link ? el("a", { href: link, target: "_top", rel: "noopener noreferrer" }, `Open ${hostOf(link)}`) : null, canFrame ? showButton : null]),
    ]),
  );
  host.replaceChildren(root);
  return () => hidePage();
}

export default defineRenderer({ style: ["page", CSS], one: drawOne, preview: drawPreview });
