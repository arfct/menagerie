// OpenGraph-style card for products, bookmarks, and apps: JSON-LD with
// name, image, url, description, brand, offers. Also accepts text/uri-list
// (one URL per line) and shows the links.
const mt = (window.params.media_type || "").toLowerCase();
let items = [];
if (mt === "text/uri-list") {
  items = (window.params.body || "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).map((url) => ({ url, name: url }));
} else {
  try {
    const d = JSON.parse(window.params.body);
    items = Array.isArray(d) ? d : [d];
  } catch {
    items = [];
  }
}
const price = (o) => {
  const offer = Array.isArray(o) ? o[0] : o;
  if (!offer?.price) return null;
  return `${offer.priceCurrency ?? ""} ${offer.price}`.trim();
};
document.body.replaceChildren(
  el("main.cards", items.length ? items.map((it) =>
    el("a.card", { href: it.url || "#", target: "_top", rel: "noopener" }, [
      it.image ? el("img", { src: Array.isArray(it.image) ? it.image[0] : (it.image.url ?? it.image), alt: "", loading: "lazy" }) : el("div.card-noimage"),
      el("div.card-body", [
        el("h1", it.name ?? it.headline ?? it.url ?? "Untitled"),
        it.brand ? el("p.brand", it.brand.name ?? String(it.brand)) : null,
        it.description ? el("p", String(it.description).slice(0, 280)) : null,
        price(it.offers) ? el("p.price", price(it.offers)) : null,
        it.url ? el("p.url", new URL(it.url, location.href).hostname) : null,
      ]),
    ]),
  ) : el("p", "Nothing to show.")),
);
if (items[0]?.name) document.title = items[0].name;
