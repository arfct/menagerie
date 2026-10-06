import { pageAliases, type PageSnapshot } from "../pages/snapshot";
import { canonicalUrl, type Candidate, type Resolver } from "./types";

// The universal fallback (plans/08, item 1; plans/10, step 4): any URL
// becomes a link, titled and imaged from the page's snapshot when there is
// one, and from the URL alone when there is not. It runs last, so a page
// that is a recipe, a product, or any described type arrives as that.

const LINK = "text/uri-list";

export function linkCandidateFromSnapshot(url: string, snap: PageSnapshot | null): Candidate {
  const canonical = snap?.canonical_url ?? canonicalUrl(url) ?? url;
  const u = new URL(canonical);
  const bare = `${u.hostname.replace(/^www\./, "")}${u.pathname === "/" ? "" : u.pathname}`.slice(0, 80);
  const title = snap?.title?.trim().slice(0, 200) || bare;
  const site = snap?.site_name ?? u.hostname.replace(/^www\./, "");
  const aliases = snap ? pageAliases(snap) : [canonical];
  const image = snap?.images[0];
  return {
    media_type: LINK,
    title,
    subtitle: [site, snap?.description?.trim().slice(0, 140)].filter(Boolean).join(" · "),
    aliases,
    confidence: snap?.title ? 0.85 : 0.5,
    entity_input: { media_type: LINK, body: canonical, title, aliases, ...(image ? { image } : {}) },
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
