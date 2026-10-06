// OpenGraph-style card for products, bookmarks, and apps: JSON-LD with
// name, image, url, description, brand, offers. Also accepts text/uri-list
// (one URL per line) and shows the links. Preview: the image, or the name.
import { resolve as resolveType } from "../../spec/catalog/index.js";
import { el, ensureStyle, safeHref } from "./el.js";

const CSS = `
.r-cards { display: grid; gap: 16px; padding: 16px; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); font-size: 15px; line-height: 1.5; }
.r-cards .card { display: grid; grid-template-rows: 160px 1fr; text-decoration: none; color: inherit; border-radius: 12px; overflow: hidden; background: rgba(127,127,127,0.08); }
.r-cards .card img, .r-cards .card .noimage { width: 100%; height: 160px; object-fit: cover; background: rgba(127,127,127,0.15); }
.r-cards .card .body { padding: 12px; } .r-cards .card h1 { font-size: 1.05em; margin: 0 0 4px; } .r-cards .card p { margin: 2px 0; font-size: 0.9em; }
.r-cards .card .url, .r-cards .card .brand { opacity: 0.6; } .r-cards .card .price { font-weight: 600; }
.r-cards.preview { padding: 0; gap: 0; grid-template-columns: 1fr; height: 100%; }
.r-cards.preview .card { grid-template-rows: 1fr; border-radius: 0; height: 100%; }
.r-cards.preview .card img { height: 100%; }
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
/** One JSON-LD value as text: a string, a number, a named thing, or the first of a list. */
const asText = (v) => {
  if (v == null) return null;
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).slice(0, 3).join(", ") || null;
  if (typeof v === "object") return asText(v.name ?? v.price ?? v["@id"] ?? null);
  return String(v);
};
/** The catalog's fields for the type (plans/18), as "Game Boy Advance · Nintendo · 2004". */
const detailsOf = (it, p) => {
  const type = Array.isArray(it["@type"]) ? it["@type"][0] : it["@type"];
  const fields = resolveType({ media_type: p.media_type, subtype: p.subtype ?? type ?? null }).card;
  return fields.map((f) => asText(it[f])).filter(Boolean).map((t) => (/^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 4) : t)).join(" · ") || null;
};

export default function mount(host, params) {
  ensureStyle("card", CSS);
  const draw = (p) => {
    const items = parse(p);
    const preview = p.mode === "preview";
    host.replaceChildren(
      el("div.r-cards", { class: `r-cards ${preview ? "preview" : ""}` }, items.length ? items.slice(0, preview ? 1 : undefined).map((it) => {
        const img = imageOf(it);
        const name = it.name ?? it.headline ?? it.url ?? "Untitled";
        const link = safeHref(it.url);
        return el(preview ? "div.card" : "a.card", { href: link ?? undefined, target: "_top", rel: "noopener" }, [
          img ? el("img", { src: img, alt: "", loading: "lazy" }) : el("div.noimage", preview ? name : null),
          preview ? null : el("div.body", [
            el("h1", name),
            detailsOf(it, p) ? el("p.brand", detailsOf(it, p)) : it.brand ? el("p.brand", it.brand.name ?? String(it.brand)) : null,
            it.description ? el("p", String(it.description).slice(0, 280)) : null,
            price(it.offers) ? el("p.price", price(it.offers)) : null,
            link ? el("p.url", new URL(link).hostname) : null,
          ]),
        ]);
      }) : el("p", "Nothing to show.")),
    );
  };
  draw(params);
  return { update: draw, unmount: () => host.replaceChildren() };
}
