import { LD_JSON } from "../entities/types";
import { canonicalLink, findLdType, jsonLdBlocks, metaTags, titleTag } from "./html";
import { canonicalUrl, fetchWithTimeout, type Candidate, type Hint, type Resolver } from "./types";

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
  const meta = metaTags(html);
  const ld = findLdType(jsonLdBlocks(html), "Product")[0];
  const canonical = canonicalUrl(canonicalLink(html) ?? meta.get("og:url") ?? pageUrl) ?? pageUrl;
  const name = (ld?.name as string | undefined) ?? meta.get("og:title") ?? titleTag(html) ?? new URL(canonical).hostname;
  const image = (Array.isArray(ld?.image) ? ld!.image[0] : (ld?.image as { url?: string } | string | undefined)) ?? meta.get("og:image");
  const description = (ld?.description as string | undefined) ?? meta.get("og:description") ?? meta.get("description");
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
  const aliases = [canonical];
  if (gtin) aliases.unshift(`gtin:${gtin}`);
  if (asin) aliases.unshift(`asin:${asin}`);
  return {
    media_type: LD_JSON,
    subtype: "Product",
    title: name,
    subtitle: brand ?? new URL(canonical).hostname,
    aliases,
    confidence: ld ? 0.9 : meta.has("og:title") ? 0.8 : 0.6,
    entity_input: { media_type: LD_JSON, subtype: "Product", body: JSON.stringify(body), title: name, aliases },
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
    try {
      const res = await fetchWithTimeout(ctx.fetcher, url, { headers: { accept: "text/html", "user-agent": "Mozilla/5.0 (compatible; Collections/0.1; +https://collections.fyi)" } });
      if (!res.ok) return [productCandidateFromUrl(url)];
      const html = await res.text();
      return [productCandidateFromHtml(html, res.url || url)];
    } catch {
      return [productCandidateFromUrl(url)];
    }
  },
};
