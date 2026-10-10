import { LD_JSON } from "../entities/types";
import { fetchSnapshot, usable } from "../pages/snapshot";
import { canonicalUrl, fetchWithTimeout, type Candidate, type Hint, type ResolveContext, type Resolver } from "./types";

// Places by Google Place ID through Places API (New), then a name near a
// point (plans/02, Resolvers). A Google or Apple Maps URL is parsed for the
// name and coordinates and searched. The stored entity is JSON-LD Place
// with the Place ID as alias; Google's terms permit storing Place IDs
// without limit and other fields for 30 days, which the owner tracks.
//
// A candidate's picture is its website's og:image, read through the page
// snapshot (plans/33): cached for everyone, no Google terms, no cost per
// call. Google's own photos are not fetched; see the plan for what that
// would take.

const PLACES = "https://places.googleapis.com/v1";
const FIELDS = "places.id,places.displayName,places.formattedAddress,places.location,places.primaryType,places.types,places.googleMapsUri,places.websiteUri,places.internationalPhoneNumber";
const DETAIL_FIELDS = FIELDS.replace(/places\./g, "");
/** All the website fetches of one resolve, together, may add this much to it. */
const PHOTO_BUDGET_MS = 4000;
const PHOTO_CONCURRENCY = 3;

export interface GooglePlace {
  id: string;
  displayName?: { text: string; languageCode?: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  primaryType?: string;
  types?: string[];
  googleMapsUri?: string;
  websiteUri?: string;
  internationalPhoneNumber?: string;
}

export function placeToLd(p: GooglePlace) {
  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Place",
    name: p.displayName?.text ?? "",
    identifier: `google-place:${p.id}`,
  };
  if (p.formattedAddress) ld.address = p.formattedAddress;
  if (p.location) ld.geo = { "@type": "GeoCoordinates", latitude: p.location.latitude, longitude: p.location.longitude };
  if (p.primaryType) ld.additionalType = p.primaryType;
  if (p.types?.length) ld.keywords = p.types.filter((t) => t !== "point_of_interest" && t !== "establishment");
  if (p.websiteUri) ld.url = p.websiteUri;
  if (p.googleMapsUri) ld.sameAs = p.googleMapsUri;
  if (p.internationalPhoneNumber) ld.telephone = p.internationalPhoneNumber;
  return ld;
}

export function candidateFromPlace(p: GooglePlace, confidence: number, image?: string): Candidate {
  const ld = placeToLd(p);
  const aliases = [`google-place:${p.id}`];
  if (p.websiteUri) {
    const c = canonicalUrl(p.websiteUri);
    if (c) aliases.push(c);
  }
  return {
    media_type: LD_JSON,
    subtype: "Place",
    title: p.displayName?.text,
    subtitle: p.formattedAddress,
    aliases,
    confidence,
    entity_input: { media_type: LD_JSON, subtype: "Place", body: JSON.stringify(ld), title: p.displayName?.text, aliases, ...(image ? { image } : {}) },
  };
}

/** The best image the place's website names, from its snapshot; undefined when there is no site, no picture, or no answer. */
async function websiteImage(ctx: ResolveContext, p: GooglePlace): Promise<string | undefined> {
  if (!p.websiteUri) return undefined;
  try {
    const snap = await fetchSnapshot(ctx.env, p.websiteUri, ctx.fetcher);
    return usable(snap) ? snap.images[0] : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Website images for a batch of places, a few sites at a time, within one
 * budget for the whole batch: a site that is slow or down costs its place
 * the picture and nothing else. Keyed by Place ID.
 */
export async function websiteImages(ctx: ResolveContext, places: GooglePlace[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const queue = places.filter((p) => p.websiteUri);
  if (!queue.length) return out;
  const worker = async () => {
    for (let p = queue.shift(); p; p = queue.shift()) {
      const image = await websiteImage(ctx, p);
      if (image) out.set(p.id, image);
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, PHOTO_BUDGET_MS);
  });
  try {
    await Promise.race([Promise.all(Array.from({ length: Math.min(PHOTO_CONCURRENCY, queue.length) }, worker)), deadline]);
  } finally {
    clearTimeout(timer);
  }
  return out;
}

async function candidatesFromPlaces(ctx: ResolveContext, places: GooglePlace[], confidence: (p: GooglePlace, i: number) => number): Promise<Candidate[]> {
  const images = await websiteImages(ctx, places);
  return places.map((p, i) => candidateFromPlace(p, confidence(p, i), images.get(p.id)));
}

/** Name and coordinates from a Google Maps or Apple Maps URL, when present. */
export function parseMapsUrl(raw: string): { name?: string; lat?: number; lng?: number; placeId?: string; cid?: string } | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./, "");
  const out: { name?: string; lat?: number; lng?: number; placeId?: string; cid?: string } = {};
  if (/(^|\.)google\.[a-z.]+$/.test(host) || host === "maps.app.goo.gl" || host === "goo.gl") {
    const m = /\/maps\/place\/([^/]+)/.exec(u.pathname);
    if (m) out.name = decodeURIComponent(m[1]!.replace(/\+/g, " "));
    const at = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(u.pathname + u.search);
    if (at) {
      out.lat = Number(at[1]);
      out.lng = Number(at[2]);
    }
    const q = u.searchParams.get("q") ?? u.searchParams.get("query");
    if (q && !out.name) {
      const ll = /^(-?\d+\.\d+),(-?\d+\.\d+)$/.exec(q);
      if (ll) {
        out.lat = Number(ll[1]);
        out.lng = Number(ll[2]);
      } else out.name = q;
    }
    const pid = u.searchParams.get("query_place_id") ?? u.searchParams.get("place_id");
    if (pid) out.placeId = pid;
    const cid = u.searchParams.get("cid");
    if (cid) out.cid = cid;
    const hex = /!1s(0x[0-9a-f]+):(0x[0-9a-f]+)/i.exec(u.pathname + u.search);
    if (hex) out.cid = String(BigInt(hex[2]!));
    return Object.keys(out).length ? out : null;
  }
  if (host === "maps.apple.com" || host === "maps.apple") {
    const q = u.searchParams.get("q") ?? u.searchParams.get("name") ?? u.searchParams.get("address");
    if (q) out.name = q;
    const ll = (u.searchParams.get("ll") ?? u.searchParams.get("sll") ?? "").split(",");
    if (ll.length === 2 && ll[0] && ll[1]) {
      out.lat = Number(ll[0]);
      out.lng = Number(ll[1]);
    }
    return Object.keys(out).length ? out : null;
  }
  return null;
}

async function searchText(ctx: ResolveContext, key: string, query: string, near?: { lat: number; lng: number }): Promise<GooglePlace[]> {
  const body: Record<string, unknown> = { textQuery: query, maxResultCount: 5 };
  if (near) body.locationBias = { circle: { center: { latitude: near.lat, longitude: near.lng }, radius: 2000 } };
  const res = await fetchWithTimeout(ctx.fetcher, `${PLACES}/places:searchText`, {
    method: "POST",
    headers: { "content-type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": FIELDS },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`places_search_failed:${res.status}`);
  const data = (await res.json()) as { places?: GooglePlace[] };
  return data.places ?? [];
}

async function details(ctx: ResolveContext, key: string, id: string): Promise<GooglePlace | null> {
  const res = await fetchWithTimeout(ctx.fetcher, `${PLACES}/places/${encodeURIComponent(id)}`, { headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": DETAIL_FIELDS } });
  if (!res.ok) return null;
  return (await res.json()) as GooglePlace;
}

export const placesResolver: Resolver = {
  key: "place",
  accepts(type, subtype, hint) {
    if (type !== LD_JSON) return false;
    if (subtype === "Place") return true;
    if (subtype) return false;
    if (hint.uri?.startsWith("google-place:")) return true;
    return Boolean(hint.url && parseMapsUrl(hint.url));
  },
  async resolve(ctx, hint: Hint) {
    const key = ctx.env.GOOGLE_PLACES_API_KEY;
    if (!key) return [];
    if (hint.uri?.startsWith("google-place:")) {
      const p = await details(ctx, key, hint.uri.slice("google-place:".length));
      return p ? candidatesFromPlaces(ctx, [p], () => 1) : [];
    }
    let query = hint.text;
    let near = hint.near;
    if (hint.url) {
      const parsed = parseMapsUrl(hint.url);
      if (parsed?.placeId) {
        const p = await details(ctx, key, parsed.placeId);
        if (p) return candidatesFromPlaces(ctx, [p], () => 1);
      }
      if (parsed?.name) query = parsed.name;
      if (parsed?.lat !== undefined && parsed?.lng !== undefined) near = { lat: parsed.lat, lng: parsed.lng };
    }
    if (!query) return [];
    const places = await searchText(ctx, key, query, near);
    return candidatesFromPlaces(ctx, places, (p, i) => {
      const exact = p.displayName?.text?.toLowerCase() === query!.toLowerCase();
      return i === 0 ? (exact ? 0.95 : near ? 0.85 : 0.7) : Math.max(0.2, 0.6 - i * 0.1);
    });
  },
};
