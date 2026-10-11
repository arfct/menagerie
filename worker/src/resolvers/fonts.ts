import { LD_JSON } from "../entities/types";
import { pageAliases, type PageSnapshot } from "../pages/snapshot";
import { cachedJson } from "./cache";
import { stripTags } from "./html";
import { canonicalUrl, type Candidate, type Hint, type ResolveContext, type Resolver } from "./types";

// Typefaces as links (plans/43, 5): a Google Fonts specimen URL, a
// `google-fonts:` id, or a family's name looks the family up in Google
// Fonts' own catalog metadata (fonts.google.com/metadata/fonts/<Family>,
// public, no key), which gives the designers, the category, the styles,
// and the license; a foundry's or a library's page becomes a Typeface from
// its snapshot, the foundry its creator and the library its publisher.
// Every lookup is cached for a day (./cache).

const CONTEXT = "https://types.artifact.com/context.jsonld";
export const TYPEFACE = "Typeface";

/** Foundries and libraries by host. A library (Adobe Fonts, Fontshare, Future Fonts) publishes other foundries' families. */
export const FOUNDRIES: Record<string, { name: string; library?: boolean }> = {
  "klim.co.nz": { name: "Klim Type Foundry" },
  "commercialtype.com": { name: "Commercial Type" },
  "fontshare.com": { name: "Fontshare", library: true },
  "fonts.adobe.com": { name: "Adobe Fonts", library: true },
  "futurefonts.xyz": { name: "Future Fonts", library: true },
  "pangrampangram.com": { name: "Pangram Pangram" },
  "displaay.net": { name: "Displaay" },
  "grillitype.com": { name: "Grilli Type" },
  "abcdinamo.com": { name: "Dinamo" },
  "typotheque.com": { name: "Typotheque" },
  "productiontype.com": { name: "Production Type" },
  "colophon-foundry.org": { name: "Colophon Foundry" },
};

/** Google Fonts' categories as the vocabulary's classes. */
const CATEGORIES: Record<string, string> = { "Serif": "Serif", "Sans Serif": "SansSerif", "Monospace": "Monospace", "Display": "Display", "Handwriting": "Script" };

/** Google Fonts' license keys as license pages. */
const LICENSES: Record<string, string> = { ofl: "https://openfontlicense.org", apache2: "https://www.apache.org/licenses/LICENSE-2.0", ufl: "https://ubuntu.com/legal/font-licence" };

/** A family name as Google writes it in URLs: spaces as plus signs. */
export const plusName = (family: string) => family.trim().replace(/\s+/g, "+");

/** What a font URL names: a Google Fonts family, or a page on a known foundry or library; null for anything else. */
export function parseFontUrl(url: string): { google: string } | { host: string } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "fonts.google.com") {
    const m = /^\/specimen\/([^/]+)/.exec(u.pathname);
    const family = m ? decodeURIComponent(m[1]!.replace(/\+/g, " ")).trim() : "";
    return family ? { google: family } : null;
  }
  // A foundry's home page is the foundry, not one of its families.
  if (FOUNDRIES[host] && u.pathname.replace(/\/+$/, "") !== "") return { host };
  return null;
}

/** One family as fonts.google.com/metadata/fonts/<Family> answers; only the fields read here. */
export interface GoogleFamily {
  family?: string;
  designers?: { name?: string }[];
  category?: string;
  fonts?: Record<string, unknown>;
  license?: string;
  description?: string;
}

/** A family's name read for its class: monospace, sans, serif, script, or display in the name itself. */
export function classOfName(name: string): string | null {
  if (/\bmono(space)?\b/i.test(name)) return "Monospace";
  if (/\bsans\b/i.test(name)) return "SansSerif";
  if (/\bserif\b/i.test(name)) return "Serif";
  if (/\bscript\b/i.test(name)) return "Script";
  if (/\bdisplay\b/i.test(name)) return "Display";
  return null;
}

/** The Typeface a Google family is, from its catalog metadata when there is some, else from its name alone. */
export function googleTypeface(family: string, meta: GoogleFamily | null, description?: string | null): Record<string, unknown> {
  const name = meta?.family?.trim() || family;
  const body: Record<string, unknown> = { "@context": CONTEXT, "@type": TYPEFACE, name, url: `https://fonts.google.com/specimen/${plusName(name)}` };
  const designers = (meta?.designers ?? []).map((d) => d.name?.trim()).filter((n): n is string => Boolean(n)).map((n) => ({ "@type": "Person", name: n }));
  if (designers.length) body.creator = designers.length === 1 ? designers[0] : designers;
  body.publisher = { "@type": "Organization", name: "Google Fonts" };
  const cls = (meta?.category && CATEGORIES[meta.category]) || classOfName(name);
  if (cls) body.typefaceClassification = cls;
  const styles = meta?.fonts ? Object.keys(meta.fonts).length : 0;
  if (styles) body.styleCount = styles;
  const license = meta?.license ? LICENSES[meta.license.toLowerCase()] : undefined;
  if (license) body.license = license;
  const text = stripTags(meta?.description ?? description ?? "").slice(0, 1000);
  if (text) body.description = text;
  return body;
}

/** A Google family's candidate: its id and its specimen URL as aliases. */
export function googleCandidate(family: string, meta: GoogleFamily | null, confidence: number, description?: string | null): Candidate {
  const body = googleTypeface(family, meta, description);
  const name = body.name as string;
  const plus = plusName(name);
  const aliases = [...(/^[A-Za-z0-9+]+$/.test(plus) ? [`google-fonts:${plus}`] : []), body.url as string];
  const designers = (meta?.designers ?? []).map((d) => d.name).filter(Boolean).join(", ");
  return {
    media_type: LD_JSON,
    subtype: TYPEFACE,
    title: name,
    subtitle: [designers, "Google Fonts"].filter(Boolean).join(" · "),
    aliases,
    confidence,
    entity_input: { media_type: LD_JSON, subtype: TYPEFACE, body: JSON.stringify(body), title: name, aliases },
  };
}

async function googleMeta(ctx: ResolveContext, family: string): Promise<GoogleFamily | null> {
  const meta = (await cachedJson(ctx.env, "google-fonts", `https://fonts.google.com/metadata/fonts/${encodeURIComponent(plusName(family)).replace(/%2B/g, "+")}`, ctx.fetcher)) as GoogleFamily | null;
  return meta && typeof meta === "object" && typeof meta.family === "string" ? meta : null;
}

const SEPARATORS = /\s+[|–—·-]\s+|\s*\|\s*/;

/** A page title less the site's own name and the words around it: "Söhne – Klim Type Foundry" is "Söhne". */
export function familyFromTitle(title: string, site: string | null): string {
  const drop = [site, ...Object.values(FOUNDRIES).map((f) => f.name)].filter((s): s is string => Boolean(s)).map((s) => s.toLowerCase());
  const parts = stripTags(title).split(SEPARATORS).map((s) => s.trim()).filter(Boolean);
  const kept = parts.filter((p) => !drop.some((d) => p.toLowerCase() === d || d.includes(p.toLowerCase())));
  return (kept[0] ?? parts[0] ?? "").replace(/\s+(typeface|font family|font|fonts)$/i, "").slice(0, 200);
}

/** A slug as words: "neue-haas-unica" is "Neue Haas Unica". */
const fromSlug = (slug: string) => decodeURIComponent(slug).replace(/[-_+]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim();

/** A creator named by the page's own JSON-LD (creator, author, or brand), or null. */
function ldCreator(jsonld: unknown[]): string | null {
  for (const block of jsonld.flatMap((b) => (Array.isArray(b) ? b : [b]))) {
    if (!block || typeof block !== "object") continue;
    for (const k of ["creator", "author", "brand"]) {
      const v = (block as Record<string, unknown>)[k];
      const name = typeof v === "string" ? v : v && typeof v === "object" && typeof (v as { name?: unknown }).name === "string" ? (v as { name: string }).name : null;
      if (name) return stripTags(name);
    }
  }
  return null;
}

/**
 * A foundry's or library's page as a Typeface: the family from the title,
 * the foundry (the page's site name, else the known host's name) as
 * creator, or for a library as publisher with any creator the page's
 * JSON-LD names; the picture and description from the page. Without a
 * snapshot (a wall), the family comes from the URL's last segment.
 */
export function pageTypeface(url: string, snap: PageSnapshot | null): Record<string, unknown> {
  const canonical = snap?.canonical_url ?? canonicalUrl(url) ?? url;
  const u = new URL(canonical);
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const known = FOUNDRIES[host];
  const site = (snap?.site_name ?? "").trim() || known?.name || host;
  const slug = u.pathname.split("/").filter(Boolean).pop() ?? host;
  const name = (snap?.title ? familyFromTitle(snap.title, site) : "") || fromSlug(slug);
  const body: Record<string, unknown> = { "@context": CONTEXT, "@type": TYPEFACE, name, url: canonical };
  if (known?.library) {
    const creator = snap ? ldCreator(snap.jsonld) : null;
    if (creator && creator.toLowerCase() !== site.toLowerCase()) body.creator = { "@type": "Organization", name: creator };
    body.publisher = { "@type": "Organization", name: site };
  } else body.creator = { "@type": "Organization", name: site };
  const cls = classOfName(name);
  if (cls) body.typefaceClassification = cls;
  if (snap?.images[0]) body.image = snap.images[0];
  const description = snap?.description ? stripTags(snap.description).slice(0, 1000) : "";
  if (description) body.description = description;
  return body;
}

export function pageTypefaceCandidate(url: string, snap: PageSnapshot | null, confidence: number): Candidate {
  const body = pageTypeface(url, snap);
  const name = body.name as string;
  const aliases = snap ? pageAliases(snap) : [body.url as string];
  const by = (body.creator as { name?: string } | undefined)?.name ?? (body.publisher as { name?: string } | undefined)?.name;
  const image = typeof body.image === "string" ? body.image : undefined;
  return {
    media_type: LD_JSON,
    subtype: TYPEFACE,
    title: name,
    subtitle: by,
    aliases,
    confidence,
    entity_input: { media_type: LD_JSON, subtype: TYPEFACE, body: JSON.stringify(body), title: name, aliases, ...(image ? { image } : {}) },
  };
}

export const fontsResolver: Resolver = {
  key: "fonts",
  accepts(type, subtype, hint) {
    if (type !== LD_JSON || (subtype && subtype !== TYPEFACE)) return false;
    if (hint.uri?.startsWith("google-fonts:")) return true;
    if (hint.url && parseFontUrl(hint.url)) return true;
    // Any page, or a family's name, when the caller asks for a typeface.
    return subtype === TYPEFACE && Boolean(hint.url || hint.text);
  },
  async resolve(ctx, hint: Hint) {
    const parsed = hint.url ? parseFontUrl(hint.url) : null;
    const id = hint.uri?.startsWith("google-fonts:") ? hint.uri.slice("google-fonts:".length).replace(/\+/g, " ").trim() : null;
    const family = id || (parsed && "google" in parsed ? parsed.google : null);
    if (family) {
      const meta = await googleMeta(ctx, family);
      // The specimen page's own description, when the catalog had nothing to say.
      const description = meta || !hint.url ? null : (await ctx.snapshot())?.description;
      return [googleCandidate(family, meta, meta ? 0.95 : 0.9, description)];
    }
    if (hint.url) return [pageTypefaceCandidate(hint.url, await ctx.snapshot(), parsed ? 0.9 : 0.7)];
    // A name alone: a Google family by that name, when there is one.
    const name = hint.text?.trim();
    if (!name) return [];
    // Google's catalog is case-sensitive: a name typed in lowercase is tried as a title too.
    const titled = name.replace(/(^|\s)(\p{Ll})/gu, (_, s: string, c: string) => s + c.toUpperCase());
    const meta = (await googleMeta(ctx, name)) ?? (titled !== name ? await googleMeta(ctx, titled) : null);
    return meta ? [googleCandidate(name, meta, meta.family!.toLowerCase() === name.toLowerCase() ? 0.9 : 0.6)] : [];
  },
};
