import { isKnown } from "@menagerie/spec/catalog";
import { LD_JSON } from "../entities/types";
import { anchorSource, isGoogleSearchTitle, previewFromSnapshot } from "../entities/anchors";
import { fetchSnapshot } from "../pages/snapshot";
import { expandGoogleLink, isGoogleShortLink, sameName } from "./google";
import type { Candidate, Resolver } from "./types";

// Google Knowledge Graph links (plans/50; docs/sources/google-share-links.md):
// a share.google or g.co/kgs link, or the search it opens, names one entity
// by its kgmid. Google's link preview for it gives the name, a line of
// description, and a picture, but not what kind of thing it is, so the type
// comes from the caller: the type asked for, or the one it expects (the
// collection it adds to). Without one, or for a place, this steps aside and
// the places resolver or the link resolver takes the link as before.

/** A short link that may name a Knowledge Graph entity; Maps' own short links are places, the places resolver's. */
function maybeKg(raw: string): boolean {
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "share.google") return true;
    if (host === "g.co") return u.pathname.startsWith("/kgs/");
    if (host === "google.com") return (u.pathname === "/search" || u.pathname === "/knowledgegraphshares") && u.searchParams.has("kgmid");
  } catch {
    /* not a link */
  }
  return false;
}

/** The type to keep the thing as, or null to step aside: a known type that isn't a place or a web page. */
function typeFor(wanted: string | null, expect: string | undefined): string | null {
  const t = wanted ?? expect ?? null;
  if (!t || t === "Place" || t === "WebPage" || !isKnown(t)) return null;
  return t;
}

export const kgResolver: Resolver = {
  key: "kg",
  accepts(type, subtype, hint) {
    if (type !== LD_JSON) return false;
    const link = hint.url ?? hint.page?.url;
    return Boolean(link && maybeKg(link) && typeFor(subtype, hint.expect?.subtype));
  },
  async resolve(ctx, hint) {
    const subtype = typeFor(ctx.wanted, hint.expect?.subtype);
    const link = hint.url ?? hint.page?.url;
    if (!subtype || !link) return [];
    // The link as shared names the thing in its q; the URL kept is Google's own, by the id alone.
    const long = isGoogleShortLink(link) ? await expandGoogleLink(link, ctx.fetcher) : link;
    const src = long ? anchorSource(long) : null;
    if (!src || src.kind !== "google-kg") return [];
    const snap = await fetchSnapshot(ctx.env, src.url, ctx.fetcher);
    if (!snap?.title) return [];
    const preview = previewFromSnapshot(src, snap);
    const name = preview.title ?? "";
    // A link Google can't place shows its search page ("Lucali - Google Search"), and a wrong id shows something else entirely: only a preview of the named thing counts.
    const asked = new URL(long!).searchParams.get("q");
    if (!name || isGoogleSearchTitle(name) || (asked && !sameName(name, asked))) return [];
    const body: Record<string, unknown> = { "@context": "https://schema.org", "@type": subtype, name, sameAs: src.url };
    if (preview.description) body.description = preview.description;
    if (preview.image_src) body.image = preview.image_src;
    const aliases = [src.url];
    const candidate: Candidate = {
      media_type: LD_JSON,
      subtype,
      title: name,
      subtitle: ["Google", preview.description?.slice(0, 140)].filter(Boolean).join(" · "),
      aliases,
      confidence: asked ? 0.95 : 0.85,
      page: { url: src.url, domain: "google.com", site_name: "Google", rating: null, rating_count: null, embeddable: null },
      entity_input: { media_type: LD_JSON, subtype, body: JSON.stringify(body), title: name, aliases, ...(preview.image_src ? { image: preview.image_src } : {}) },
    };
    return [candidate];
  },
};
