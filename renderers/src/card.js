// OpenGraph-style card for products, bookmarks, and apps: JSON-LD with
// name, image, url, description, brand, offers. Also accepts text/uri-list
// (one URL per line) and shows the links. Preview: the image, or the name.
import { thumbHashToAverageRGBA, thumbHashToDataURL } from "thumbhash";
import { describe, sizedImage } from "../../spec/catalog/index.js";
import { el, safeHref } from "./el.js";
import { defineRenderer } from "./harness.js";

const CSS = `
.r-cards { display: grid; gap: 16px; padding: 16px; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); font-size: 15px; line-height: 1.5; }
.r-cards .card { display: grid; grid-template-rows: 160px 1fr; text-decoration: none; color: inherit; border-radius: 12px; overflow: hidden; background: rgba(127,127,127,0.08); }
.r-cards .card .picture, .r-cards .card .noimage { width: 100%; height: 160px; background: rgba(127,127,127,0.15); position: relative; overflow: hidden; }
.r-cards .card .picture::before { content: ""; position: absolute; inset: 0; background: var(--placeholder, none) center / cover var(--placeholder-color, transparent); opacity: 0.5; }
.r-cards .card .picture img { position: relative; width: 100%; height: 100%; object-fit: cover; display: block; transition: opacity 0.8s cubic-bezier(0.4, 0, 0.2, 1); }
.r-cards .card .picture img.is-loading { opacity: 0; }
.r-cards .card.whole { grid-template-rows: auto 1fr; }
.r-cards .card.whole .picture { height: auto; max-height: 420px; }
.r-cards .card.whole .picture img { object-fit: contain; }
@media (prefers-reduced-motion: reduce) { .r-cards .card .picture img { transition: none; } }
.r-cards .card .body { padding: 12px; } .r-cards .card h1 { font-size: 1.05em; margin: 0 0 4px; } .r-cards .card p { margin: 2px 0; font-size: 0.9em; }
.r-cards .card .url, .r-cards .card .brand { opacity: 0.6; } .r-cards .card .price { font-weight: 600; }
.r-cards.preview { padding: 0; gap: 0; grid-template-columns: 1fr; height: 100%; }
.r-cards.preview .card { grid-template-rows: 1fr; border-radius: 0; height: 100%; }
.r-cards.preview .card .picture { height: 100%; }
.r-cards.preview .card .noimage { display: grid; place-items: center; height: 100%; padding: 12px; box-sizing: border-box; text-align: center; font-size: 13px; font-weight: 600; }
`;

function parse(p) {
  const mt = (p.media_type || "").toLowerCase();
  if (mt === "text/uri-list") return (p.body || "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).map((url) => ({ url, name: url }));
  try {
    const d = JSON.parse(p.body);
    return Array.isArray(d) ? d : [d];
  } catch {
    return [];
  }
}

const price = (o) => {
  const offer = Array.isArray(o) ? o[0] : o;
  if (!offer?.price) return null;
  return `${offer.priceCurrency ?? ""} ${offer.price}`.trim();
};
const imageOf = (it) => (Array.isArray(it.image) ? it.image[0] : it.image?.url ?? it.image);
const CARD_WIDTH = 640;

/** What a ThumbHash paints (plans/29), as the custom properties the stylesheet lays under the picture at half strength. */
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

/**
 * The card's picture: the product's copy of the thing's picture first, for
 * the thing itself, else the image the body names, sized where its host
 * allows. Its ThumbHash paints the box and the picture fades in over it
 * once loaded, without a referrer; if it fails, the hash stays.
 */
function picture(src, hash, fallback, shape) {
  const tint = placeholder(hash);
  const img = el("img", { src, alt: "", loading: "lazy", referrerpolicy: "no-referrer", onload: () => img.classList.remove("is-loading"), onerror: () => img.replaceWith(tint ? el("span") : el("div.noimage", fallback)) });
  if (!img.complete) img.classList.add("is-loading");
  const box = el("div.picture", img);
  for (const [k, v] of Object.entries(tint ?? {})) box.style.setProperty(k, v);
  if (shape) box.style.aspectRatio = shape;
  return box;
}

/** The catalog's subtitle for the type (plans/18, plans/20), as "Guy Gavriel Kay · 1990". */
const detailsOf = (it, p) => describe({ media_type: p.media_type, subtype: p.subtype ?? null, body: JSON.stringify(it) }).subtitle;

function draw(host, p) {
    const items = parse(p);
    const preview = p.mode === "preview";
    host.replaceChildren(
      el("div.r-cards", { class: `r-cards ${preview ? "preview" : ""}` }, items.length ? items.slice(0, preview ? 1 : undefined).map((it, i) => {
        const named = imageOf(it);
        const kept = i === 0 ? p.preview : null;
        const img = kept?.url ?? (typeof named === "string" ? sizedImage(named, CARD_WIDTH) : null);
        const name = it.name ?? it.headline ?? it.url ?? "Untitled";
        // The thing's own page, else the page that defines it (sameAs, such as its Google Knowledge Graph page, plans/50), else its canonical page.
        const sameAs = [it.sameAs].flat().find((u) => typeof u === "string" && safeHref(u));
        const link = safeHref(it.url) ?? (sameAs ? safeHref(sameAs) : null) ?? (i === 0 ? safeHref(p.page?.url) : null);
        // The thing's own picture whole, at its own shape, when its size is known: a poster stays a poster, and a 2x2 matrix (Google's composite, plans/50) keeps every tile.
        const shape = !preview && kept?.width && kept?.height ? `${kept.width} / ${kept.height}` : null;
        return el(preview ? "div.card" : shape ? "a.card.whole" : "a.card", { href: link ?? undefined, target: "_top", rel: "noopener" }, [
          img ? picture(img, kept?.hash, preview ? name : null, shape) : el("div.noimage", preview ? name : null),
          preview ? null : el("div.body", [
            el("h1", name),
            detailsOf(it, p) ? el("p.brand", detailsOf(it, p)) : it.brand ? el("p.brand", it.brand.name ?? String(it.brand)) : null,
            it.description ? el("p", String(it.description).slice(0, 280)) : null,
            price(it.offers) ? el("p.price", price(it.offers)) : null,
            // The source's domain along the bottom, as a link preview shows it.
            link ? el("p.url", new URL(link).hostname.replace(/^www\./, "")) : null,
          ]),
        ]);
      }) : el("p", "Nothing to show.")),
    );
}

export default defineRenderer({ style: ["card", CSS], one: draw, preview: draw });
