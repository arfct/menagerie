import type { Entity } from "./types";

// One view of a thing gathered from its sources (plans/55): the best
// description, every rating side by side on its own scale, and the facts its
// data holds, each part saying which source it came from. Sources disagree;
// the view never averages them, it picks by kind and names the pick.

export type Anchor = NonNullable<Entity["anchors"]>[number];

export interface About {
  text: string;
  site: string;
  url: string;
}

export interface Rating {
  site: string;
  url: string;
  rating: number;
  count: number | null;
  /** The source's own top score: IMDb rates out of 10, the rest out of 5. */
  scale: number;
}

export interface Fact {
  label: string;
  value: string;
  href?: string;
  /** The source the fact came from, when it isn't the thing's own data. */
  site?: string;
}

export interface Sources {
  about: About | null;
  ratings: Rating[];
  facts: Fact[];
}

/** Which source's words describe a thing best, first to last, for an older answer without `about_rank`. Maps gives a category and an address, not a description. */
const ABOUT_ORDER = ["wikipedia", "google-kg", "openlibrary", "web", "yelp", "imdb"];

/** Where a link's description ranks for "About", lowest first, as its source says (plans/56); null when it never describes the thing. */
const aboutRank = (a: Anchor): number | null => (a.about_rank !== undefined ? a.about_rank : ABOUT_ORDER.includes(a.kind) ? ABOUT_ORDER.indexOf(a.kind) * 10 : null);

/** The top of a link's rating scale, as its source says. */
export const ratingScale = (a: Pick<Anchor, "kind" | "rating_scale">) => a.rating_scale ?? (a.kind === "imdb" ? 10 : 5);

export const siteOf = (a: Pick<Anchor, "site_name" | "domain">) => (a.site_name && a.site_name.toLowerCase() !== a.domain ? a.site_name : a.domain);

const humanize = (s: string) => {
  const t = s.replace(/_/g, " ").trim();
  return t ? t[0]!.toUpperCase() + t.slice(1) : t;
};

function bodyOf(e: Pick<Entity, "body">): Record<string, unknown> {
  if (!e.body) return {};
  try {
    const b = JSON.parse(e.body) as unknown;
    return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function addressOf(a: unknown): string | null {
  if (typeof a === "string") return a.trim() || null;
  if (a && typeof a === "object") {
    const o = a as Record<string, unknown>;
    const parts = [o.streetAddress, o.addressLocality, o.addressRegion, o.postalCode, o.addressCountry].filter((x): x is string => typeof x === "string" && Boolean(x.trim()));
    return parts.length ? parts.join(", ") : null;
  }
  return null;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function aggregateSources(e: Pick<Entity, "media_type" | "subtype" | "body">, all: Anchor[]): Sources {
  const body = bodyOf(e);
  // A link no known source recognizes is shown, marked, but never speaks for the thing (plans/56).
  const anchors = all.filter((a) => a.canonical !== false);
  // A description says something only past a line: IMDb's "2h 22m | R" and Maps' "Bakery · 210 Vermont Rte 100" don't.
  const described = anchors.filter((a) => a.description && a.description.length >= 40 && aboutRank(a) !== null);
  described.sort((a, b) => aboutRank(a)! - aboutRank(b)!);
  const pick = described[0];
  const about = pick ? { text: pick.description!, site: siteOf(pick), url: pick.url } : null;

  const ratings: Rating[] = anchors
    .filter((a) => a.rating != null)
    .map((a) => ({ site: siteOf(a), url: a.url, rating: a.rating!, count: a.rating_count ?? null, scale: ratingScale(a) }));

  const facts: Fact[] = [];
  const maps = anchors.find((a) => a.kind === "google-maps");
  if (e.subtype === "Place" || maps) {
    // Google's category reads as people say it ("Coffee shop"); the thing's own type is the fallback.
    const head = maps?.description?.split(" · ")[0]?.trim();
    const category = head && !/\d/.test(head) ? { value: head, site: siteOf(maps!) } : typeof body.additionalType === "string" ? { value: humanize(body.additionalType) } : null;
    if (category) facts.push({ label: "Category", ...category });
    const address = addressOf(body.address);
    if (address) facts.push({ label: "Address", value: address, ...(maps ? { href: maps.url } : {}) });
  }
  if (typeof body.telephone === "string" && body.telephone.trim()) facts.push({ label: "Phone", value: body.telephone.trim(), href: `tel:${body.telephone.replace(/[^+\d]/g, "")}` });
  if (typeof body.url === "string" && /^https?:\/\//.test(body.url) && e.subtype !== "WebPage") facts.push({ label: "Website", value: hostOf(body.url), href: body.url });
  const imdb = anchors.find((a) => a.kind === "imdb" && a.description && a.description.length < 40);
  if (imdb) facts.push({ label: "Runtime", value: imdb.description!, site: siteOf(imdb) });
  return { about, ratings, facts };
}
