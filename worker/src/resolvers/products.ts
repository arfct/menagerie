import { LD_JSON } from "../entities/types";
import { pageAliases, snapshotFromHtml, type PageSnapshot } from "../pages/snapshot";
import { findLdType } from "./html";
import { canonicalUrl, type Candidate, type Hint, type Resolver } from "./types";

// Products by canonical URL, with GTIN or ASIN when the page or URL yields
// one, OpenGraph fetched from the Worker (plans/02, Resolvers). When the
// site refuses the fetch, a low-confidence candidate built from the URL
// alone is returned so the client can fill it in.

export function asinFromUrl(url: string): string | null {
  const m = /amazon\.[a-z.]+\/(?:.*\/)?(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i.exec(url) ?? /amazon\.[a-z.]+\/.*[?&]asin=([A-Z0-9]{10})/i.exec(url);
  return m ? m[1]!.toUpperCase() : null;
}

export function gtinOf(value: unknown): string | null {
  const s = String(value ?? "").replace(/\D/g, "");
  return /^\d{8}$|^\d{12,14}$/.test(s) ? s : null;
}

export function productCandidateFromHtml(html: string, pageUrl: string): Candidate {
  return productCandidateFromSnapshot(snapshotFromHtml(html, pageUrl));
}

/** Whether a page is a product: Product JSON-LD, og:type product, product: price or identifiers, or an Amazon item URL. */
export function isProductPage(snap: PageSnapshot): boolean {
  if (findLdType(snap.jsonld, "Product").length) return true;
  const m = snap.meta;
  if ((m["og:type"] ?? "").toLowerCase().startsWith("product")) return true;
  if (m["product:price:amount"] || m["product:gtin"] || m["product:upc"] || m["product:ean"] || m["og:price:amount"]) return true;
  return Boolean(asinFromUrl(snap.final_url) ?? asinFromUrl(snap.url));
}

export function productCandidateFromSnapshot(snap: PageSnapshot): Candidate {
  const meta = new Map(Object.entries(snap.meta));
  const ld = findLdType(snap.jsonld, "Product")[0];
  const canonical = snap.canonical_url;
  const pageUrl = snap.url;
  const name = (ld?.name as string | undefined) ?? snap.title ?? new URL(canonical).hostname;
  const image = (Array.isArray(ld?.image) ? ld!.image[0] : (ld?.image as { url?: string } | string | undefined)) ?? snap.images[0];
  const description = (ld?.description as string | undefined) ?? snap.description;
  const brand = ld?.brand ? ((ld.brand as { name?: string }).name ?? String(ld.brand)) : meta.get("product:brand") ?? meta.get("og:brand");
  const offers = ld?.offers as { price?: string | number; priceCurrency?: string } | { price?: string | number; priceCurrency?: string }[] | undefined;
  const offer = Array.isArray(offers) ? offers[0] : offers;
  const price = offer?.price ?? meta.get("product:price:amount") ?? meta.get("og:price:amount");
  const currency = offer?.priceCurrency ?? meta.get("product:price:currency") ?? meta.get("og:price:currency");
  const gtin = gtinOf(ld?.gtin ?? ld?.gtin13 ?? ld?.gtin12 ?? ld?.gtin14 ?? ld?.gtin8 ?? meta.get("product:gtin") ?? meta.get("product:ean") ?? meta.get("product:upc"));
  const asin = asinFromUrl(canonical) ?? asinFromUrl(pageUrl);

  const body: Record<string, unknown> = { "@context": "https://schema.org", "@type": "Product", name, url: canonical };
  if (typeof image === "string") body.image = image;
  else if (image && typeof image === "object" && image.url) body.image = image.url;
  if (description) body.description = String(description).slice(0, 1000);
  if (brand) body.brand = { "@type": "Brand", name: brand };
  if (price) body.offers = { "@type": "Offer", price: String(price), ...(currency ? { priceCurrency: currency } : {}) };
  if (gtin) body.gtin = gtin;
  if (asin) body.sku = asin;
  const aliases = [...pageAliases(snap)];
  if (gtin) aliases.unshift(`gtin:${gtin}`);
  if (asin) aliases.unshift(`asin:${asin}`);
  const preview = typeof body.image === "string" ? body.image : snap.images[0];
  return {
    media_type: LD_JSON,
    subtype: "Product",
    title: name,
    subtitle: brand ?? new URL(canonical).hostname,
    aliases,
    confidence: ld ? 0.9 : meta.has("og:title") ? 0.8 : 0.6,
    entity_input: { media_type: LD_JSON, subtype: "Product", body: JSON.stringify(body), title: name, aliases, ...(preview ? { image: preview } : {}) },
  };
}

export function productCandidateFromUrl(url: string): Candidate {
  const canonical = canonicalUrl(url) ?? url;
  const asin = asinFromUrl(canonical);
  const u = new URL(canonical);
  const title = asin ? `Amazon ${asin}` : `${u.hostname}${u.pathname === "/" ? "" : u.pathname}`.slice(0, 120);
  const aliases = asin ? [`asin:${asin}`, canonical] : [canonical];
  const body = { "@context": "https://schema.org", "@type": "Product", name: title, url: canonical, ...(asin ? { sku: asin } : {}) };
  return { media_type: LD_JSON, subtype: "Product", title, subtitle: u.hostname, aliases, confidence: 0.3, entity_input: { media_type: LD_JSON, subtype: "Product", body: JSON.stringify(body), title, aliases } };
}

export const productsResolver: Resolver = {
  key: "product",
  accepts(type, subtype, hint) {
    return type === LD_JSON && (subtype === "Product" || subtype === "SoftwareApplication" || !subtype) && Boolean(hint.url);
  },
  async resolve(ctx, hint: Hint) {
    const url = hint.url!;
    // Only pages that are products; everything else falls through to the JSON-LD and link resolvers.
    try {
      const snap = await ctx.snapshot();
      if (snap && (snap.title || snap.jsonld.length) && isProductPage(snap)) return [productCandidateFromSnapshot(snap)];
      // A refused fetch of an Amazon item, or of anything asked for as a product, still yields a candidate to fill in.
      if (!snap && (asinFromUrl(url) || ctx.wanted === "Product")) return [productCandidateFromUrl(url)];
      return [];
    } catch {
      return asinFromUrl(url) ? [productCandidateFromUrl(url)] : [];
    }
  },
};
