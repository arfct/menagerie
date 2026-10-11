import { LD_JSON } from "../entities/types";
import { pageAliases, type PageSnapshot } from "../pages/snapshot";
import { stripTags } from "./html";
import { canonicalUrl, type Candidate, type Resolver } from "./types";

// The universal fallback (plans/08, item 1; plans/10, step 4; plans/42): any
// URL becomes a page, a JSON-LD WebPage built from the page's snapshot when
// there is one (the title, the description, the site, the picture, the
// icon, the author, the date) and from the URL alone when there is not. It
// runs last, so a page that is a recipe, a product, or any described type
// arrives as that.

export const WEB_PAGE = "WebPage";

export interface WebPage {
  "@context": "https://schema.org";
  "@type": "WebPage";
  url: string;
  name: string;
  description?: string;
  image?: string;
  inLanguage?: string;
  publisher?: { "@type": "Organization"; name: string; logo?: string };
  author?: { "@type": "Person"; name: string };
  datePublished?: string;
}

/** The host and path, short, for a page with no title: "github.com/private/repo". */
function bareName(u: URL): string {
  return `${u.hostname.replace(/^www\./, "")}${u.pathname === "/" ? "" : u.pathname}`.slice(0, 80);
}

/** A date from `article:published_time` or the like, kept as the day; dropped when it does not parse. */
function dayOf(v: string | undefined): string | undefined {
  if (!v) return undefined;
  const t = Date.parse(v);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString().slice(0, 10);
}

/** The page as a WebPage record: what its own metadata says of it, nothing fetched beyond the snapshot. */
export function webPageFromSnapshot(url: string, snap: PageSnapshot | null): WebPage {
  const canonical = snap?.canonical_url ?? canonicalUrl(url) ?? url;
  const u = new URL(canonical);
  const name = stripTags(snap?.title ?? "").slice(0, 200) || bareName(u);
  const page: WebPage = { "@context": "https://schema.org", "@type": WEB_PAGE, url: canonical, name };
  const description = snap?.description ? stripTags(snap.description).slice(0, 2000) : "";
  if (description) page.description = description;
  if (snap?.images[0]) page.image = snap.images[0];
  if (snap?.lang) page.inLanguage = snap.lang.slice(0, 35);
  const site = (snap?.site_name ?? "").trim().slice(0, 100) || u.hostname.replace(/^www\./, "");
  page.publisher = { "@type": "Organization", name: site, ...(snap?.favicon ? { logo: snap.favicon } : {}) };
  const author = stripTags(snap?.meta["article:author"] ?? snap?.meta["book:author"] ?? "").slice(0, 200);
  // An author given as a link is a profile, not a name.
  if (author && !/^https?:\/\//i.test(author)) page.author = { "@type": "Person", name: author };
  const published = dayOf(snap?.meta["article:published_time"]);
  if (published) page.datePublished = published;
  return page;
}

export function linkCandidateFromSnapshot(url: string, snap: PageSnapshot | null): Candidate {
  const page = webPageFromSnapshot(url, snap);
  const aliases = snap ? pageAliases(snap) : [page.url];
  const site = page.publisher?.name ?? null;
  return {
    media_type: LD_JSON,
    subtype: WEB_PAGE,
    title: page.name,
    subtitle: [site, page.description?.slice(0, 140)].filter(Boolean).join(" · "),
    aliases,
    confidence: snap?.title ? 0.85 : 0.5,
    page: { url: page.url, domain: new URL(page.url).hostname.replace(/^www\./, ""), site_name: site, rating: null, rating_count: null, embeddable: snap?.embeddable ?? null },
    entity_input: { media_type: LD_JSON, subtype: WEB_PAGE, body: JSON.stringify(page), title: page.name, aliases, ...(page.image ? { image: page.image } : {}) },
  };
}

export const linkResolver: Resolver = {
  key: "link",
  accepts(_type, _subtype, hint) {
    return Boolean(hint.url && /^https?:\/\//i.test(hint.url));
  },
  async resolve(ctx, hint) {
    return [linkCandidateFromSnapshot(hint.url!, await ctx.snapshot())];
  },
};
