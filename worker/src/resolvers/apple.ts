import { isA } from "@menagerie/spec/catalog";
import { LD_JSON } from "../entities/types";
import { cachedJson } from "./cache";
import type { Candidate, Hint, ResolveContext, Resolver } from "./types";

// Books, films, albums, tracks, and apps from Apple's Search API (plans/42,
// 2): one lookup, no key, artwork at any size, an Apple id per record. A
// name searches, an `apple:` id, an ISBN, a bundle id, or a store URL looks
// up. Every query is cached in BYTES for a day (./cache).

export const APPLE_TYPES = ["Book", "Movie", "MusicAlbum", "MusicRecording", "SoftwareApplication"] as const;
export type AppleType = (typeof APPLE_TYPES)[number];

const BASE = "https://itunes.apple.com";

/** Apple's media and entity words for each catalog type. `media=movie` answers nothing today; films come back under `all`, told apart by kind. */
const MEDIA: Record<AppleType, { media: string; entity?: string }> = {
  Book: { media: "ebook", entity: "ebook" },
  Movie: { media: "all" },
  MusicAlbum: { media: "music", entity: "album" },
  MusicRecording: { media: "music", entity: "song" },
  SoftwareApplication: { media: "software", entity: "software" },
};

/** The Apple-served catalog type a requested subtype is, by ancestry (an Audiobook is a Book, a MobileApplication an app), or null. */
export function appleTypeOf(subtype: string | null | undefined): AppleType | null {
  if (!subtype) return null;
  return APPLE_TYPES.find((t) => isA(subtype, t)) ?? null;
}

/** One record as Apple returns it; only the fields read here. */
export interface AppleResult {
  wrapperType?: string;
  kind?: string;
  collectionType?: string;
  trackId?: number;
  collectionId?: number;
  trackName?: string;
  collectionName?: string;
  artistName?: string;
  sellerName?: string;
  artworkUrl100?: string;
  releaseDate?: string;
  trackViewUrl?: string;
  collectionViewUrl?: string;
  description?: string;
  longDescription?: string;
  primaryGenreName?: string;
  contentAdvisoryRating?: string;
  bundleId?: string;
  minimumOsVersion?: string;
  version?: string;
  trackCount?: number;
  trackTimeMillis?: number;
  price?: number;
  currency?: string;
}

/** Which catalog type a result is, from Apple's own kind words. */
export function typeOfResult(r: AppleResult): AppleType | null {
  if (r.kind === "ebook" || r.wrapperType === "ebook") return "Book";
  if (r.kind === "feature-movie") return "Movie";
  if (r.kind === "song") return "MusicRecording";
  if (r.wrapperType === "collection" && r.collectionType === "Album") return "MusicAlbum";
  if (r.wrapperType === "software" || r.kind === "software" || r.kind === "mac-software") return "SoftwareApplication";
  return null;
}

/** Store artwork at 600 px: Apple serves any size the URL names. */
export function artwork(url: string | undefined): string | undefined {
  return url?.replace(/\/\d+x\d+[a-z]*(\.[a-z]+)$/i, "/600x600bb$1");
}

/** What a store link names: a type with an id to look up, or (Apple TV, whose ids are not iTunes ids) a title to search. */
export function parseAppleUrl(url: string): { type: AppleType; id?: string; term?: string } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  const path = u.pathname;
  const id = /\/id(\d+)(?:\/|$)/.exec(path)?.[1] ?? /\/(\d+)(?:\/|$)/.exec(path)?.[1];
  if (host === "apps.apple.com") return id ? { type: "SoftwareApplication", id } : null;
  if (host === "books.apple.com") return id ? { type: "Book", id } : null;
  if (host === "music.apple.com") {
    const track = u.searchParams.get("i");
    if (track) return { type: "MusicRecording", id: track };
    if (/\/song\//.test(path)) return id ? { type: "MusicRecording", id } : null;
    return id ? { type: "MusicAlbum", id } : null;
  }
  if (host === "tv.apple.com") {
    const slug = /\/movie\/([^/]+)/.exec(path)?.[1];
    return slug ? { type: "Movie", term: decodeURIComponent(slug).replace(/-/g, " ") } : null;
  }
  if (host === "itunes.apple.com") {
    const kind = /\/(app|book|album|movie|song)\//.exec(path)?.[1];
    const type = kind === "app" ? "SoftwareApplication" : kind === "book" ? "Book" : kind === "album" ? "MusicAlbum" : kind === "movie" ? "Movie" : kind === "song" ? "MusicRecording" : null;
    return type && id ? { type, id } : null;
  }
  return null;
}

const iso = (ms: number) => `PT${Math.floor(ms / 60000)}M${Math.round((ms % 60000) / 1000)}S`;

/** A result as a catalog JSON-LD candidate; null when Apple's kind is none of ours. */
export function appleCandidate(r: AppleResult, opts: { isbn?: string; confidence?: number } = {}): Candidate | null {
  const type = typeOfResult(r);
  if (!type) return null;
  const id = type === "MusicAlbum" ? r.collectionId : r.trackId;
  if (!id) return null;
  const name = (type === "MusicAlbum" ? r.collectionName : r.trackName) ?? "";
  const url = type === "MusicAlbum" ? r.collectionViewUrl : r.trackViewUrl;
  const image = artwork(r.artworkUrl100);
  const body: Record<string, unknown> = { "@context": "https://schema.org", "@type": type, name };
  if (url) body.url = url;
  if (image) body.image = image;
  const date = r.releaseDate?.slice(0, 10);
  if (date) body.datePublished = date;
  let subtitle: string | undefined;
  const aliases = [`apple:${id}`];
  switch (type) {
    case "Book":
      if (r.artistName) body.author = { "@type": "Person", name: r.artistName };
      if (opts.isbn) {
        body.isbn = opts.isbn;
        aliases.push(`isbn:${opts.isbn}`);
      }
      if (r.primaryGenreName) body.genre = r.primaryGenreName;
      subtitle = r.artistName;
      break;
    case "Movie":
      // Apple's film records carry no director; the card reads the year (plans/42, 2).
      if (r.primaryGenreName) body.genre = r.primaryGenreName;
      if (r.contentAdvisoryRating) body.contentRating = r.contentAdvisoryRating;
      subtitle = date?.slice(0, 4);
      break;
    case "MusicAlbum":
      if (r.artistName) body.byArtist = { "@type": "MusicGroup", name: r.artistName };
      if (r.trackCount) body.numTracks = r.trackCount;
      if (r.primaryGenreName) body.genre = r.primaryGenreName;
      subtitle = r.artistName;
      break;
    case "MusicRecording":
      if (r.artistName) body.byArtist = { "@type": "MusicGroup", name: r.artistName };
      if (r.collectionName) body.inAlbum = { "@type": "MusicAlbum", name: r.collectionName, ...(r.collectionId ? { url: r.collectionViewUrl } : {}) };
      if (r.trackTimeMillis) body.duration = iso(r.trackTimeMillis);
      if (r.primaryGenreName) body.genre = r.primaryGenreName;
      subtitle = r.artistName;
      break;
    case "SoftwareApplication":
      if (r.sellerName || r.artistName) body.author = { "@type": "Organization", name: r.sellerName ?? r.artistName };
      if (r.primaryGenreName) body.applicationCategory = r.primaryGenreName;
      body.operatingSystem = r.kind === "mac-software" ? "macOS" : "iOS";
      if (r.version) body.softwareVersion = r.version;
      if (r.bundleId) {
        body.identifier = r.bundleId;
        aliases.push(`bundle:${r.bundleId}`);
      }
      if (typeof r.price === "number" && r.currency) body.offers = { "@type": "Offer", price: String(r.price), priceCurrency: r.currency };
      subtitle = r.sellerName ?? r.artistName;
      break;
  }
  const description = r.longDescription ?? r.description;
  if (description) body.description = String(description).replace(/<[^>]+>/g, "").slice(0, 1000);
  if (url) aliases.push(url);
  return {
    media_type: LD_JSON,
    subtype: type,
    title: name,
    subtitle,
    aliases,
    confidence: opts.confidence ?? 0.9,
    entity_input: { media_type: LD_JSON, subtype: type, body: JSON.stringify(body), title: name, aliases, ...(image ? { image } : {}) },
  };
}

async function query(ctx: ResolveContext, url: string): Promise<AppleResult[]> {
  const data = (await cachedJson(ctx.env, "apple", url, ctx.fetcher)) as { results?: AppleResult[] } | null;
  return Array.isArray(data?.results) ? data.results : [];
}

function lookupUrl(param: string, value: string): string {
  return `${BASE}/lookup?${param}=${encodeURIComponent(value)}`;
}

function searchUrl(term: string, type: AppleType): string {
  const { media, entity } = MEDIA[type];
  // A mixed search is mostly episodes and songs; ask for more so the films survive the kind filter.
  return `${BASE}/search?term=${encodeURIComponent(term)}&media=${media}${entity ? `&entity=${entity}` : ""}&limit=${entity ? 10 : 50}`;
}

const ACCEPTED_URI = /^(apple|isbn|bundle):/;

export const appleResolver: Resolver = {
  key: "apple",
  accepts(type, subtype, hint) {
    if (type !== LD_JSON) return false;
    // An `apple:` id alone says only that it is some work; the lookup tells which.
    const byId = subtype === "CreativeWork" && Boolean(hint.uri?.startsWith("apple:"));
    if (!byId && !appleTypeOf(subtype)) return false;
    return Boolean(hint.text || (hint.uri && ACCEPTED_URI.test(hint.uri)) || (hint.url && parseAppleUrl(hint.url)));
  },
  async resolve(ctx, hint: Hint) {
    const wanted = appleTypeOf(ctx.wanted);
    const keep = (c: Candidate | null): c is Candidate => c !== null && (!wanted || c.subtype === wanted);
    if (hint.uri && ACCEPTED_URI.test(hint.uri)) {
      const [scheme, value] = [hint.uri.slice(0, hint.uri.indexOf(":")), hint.uri.slice(hint.uri.indexOf(":") + 1).trim()];
      const param = scheme === "apple" ? "id" : scheme === "isbn" ? "isbn" : "bundleId";
      const results = await query(ctx, lookupUrl(param, value));
      return results.map((r) => appleCandidate(r, { confidence: 0.95, ...(scheme === "isbn" ? { isbn: value } : {}) })).filter(keep);
    }
    const parsed = hint.url ? parseAppleUrl(hint.url) : null;
    if (parsed?.id) {
      const results = await query(ctx, lookupUrl("id", parsed.id));
      return results.map((r) => appleCandidate(r, { confidence: 0.95 })).filter(keep);
    }
    const term = parsed?.term ?? hint.text;
    const type = parsed?.type ?? wanted;
    if (!term || !type) return [];
    const results = await query(ctx, searchUrl(term, type));
    const lower = term.toLowerCase();
    return results
      .map((r) => {
        const name = (typeOfResult(r) === "MusicAlbum" ? r.collectionName : r.trackName) ?? "";
        return appleCandidate(r, { confidence: name.toLowerCase() === lower ? 0.9 : 0.6 });
      })
      .filter(keep);
  },
};
