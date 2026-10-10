import { LD_JSON } from "../entities/types";
import { canonicalUrl, fetchWithTimeout, type Candidate, type Hint, type ResolveContext, type Resolver } from "./types";

// Places by Google Place ID through Places API (New), then a name near a
// point (plans/02, Resolvers). A Google or Apple Maps URL is parsed for the
// name and coordinates and searched. The stored entity is JSON-LD Place
// with the Place ID as alias; Google's terms permit storing Place IDs
// without limit and other fields for 30 days, which the owner tracks.

const PLACES = "https://places.googleapis.com/v1";
const FIELDS = "places.id,places.displayName,places.formattedAddress,places.location,places.primaryType,places.types,places.googleMapsUri,places.websiteUri,places.internationalPhoneNumber";
const DETAIL_FIELDS = FIELDS.replace(/places\./g, "");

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

export function candidateFromPlace(p: GooglePlace, confidence: number): Candidate {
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
    entity_input: { media_type: LD_JSON, subtype: "Place", body: JSON.stringify(ld), title: p.displayName?.text, aliases },
  };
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
      return p ? [candidateFromPlace(p, 1)] : [];
    }
    let query = hint.text;
    let near = hint.near;
    if (hint.url) {
      const parsed = parseMapsUrl(hint.url);
      if (parsed?.placeId) {
        const p = await details(ctx, key, parsed.placeId);
        if (p) return [candidateFromPlace(p, 1)];
      }
      if (parsed?.name) query = parsed.name;
      if (parsed?.lat !== undefined && parsed?.lng !== undefined) near = { lat: parsed.lat, lng: parsed.lng };
    }
    if (!query) return [];
    const name = query;
    // A locality the caller holds apart from the name goes into the search with it (plans/32).
    const locality = hint.address?.trim() || hint.neighborhood?.trim();
    if (locality) query = `${name}, ${locality}`;
    const places = await searchText(ctx, key, query, near);
    return rankPlaces(places, name, { near, address: hint.address });
  },
};

/** Confidence at which a hit that shares its name with another is handed back as a choice, never stored unasked (plans/32). */
export const SAME_NAME_CONFIDENCE = 0.6;

/** A point this much nearer than the next branch of the same name picks that branch; closer than that, a point is a bias, not a choice. */
const NEAR_MARGIN_M = 1000;

/**
 * Candidates from a text search, best first. The first hit is confident
 * (an exact name, a name near a point, or a name alone), the rest trail
 * off. Hits that share a display name are branches of one place: each is
 * marked `same_name`, and unless the hint's address or point singles one
 * out, all of them drop below the auto-add line so add_items asks (plans/32).
 */
export function rankPlaces(places: GooglePlace[], name: string, hint: { near?: { lat: number; lng: number }; address?: string }): Candidate[] {
  const key = (p: GooglePlace) => (p.displayName?.text ?? "").trim().toLowerCase();
  const counts = new Map<string, number>();
  for (const p of places) counts.set(key(p), (counts.get(key(p)) ?? 0) + 1);
  const base = (p: GooglePlace, i: number) => {
    const exact = key(p) === name.trim().toLowerCase();
    return i === 0 ? (exact ? 0.95 : hint.near ? 0.85 : 0.7) : Math.max(0.2, 0.6 - i * 0.1);
  };
  const singled = new Set<GooglePlace>();
  for (const [k, n] of counts) {
    if (n < 2) continue;
    const branches = places.filter((p) => key(p) === k);
    const one = singleOut(branches, hint);
    if (one) singled.add(one);
  }
  return places.map((p, i) => {
    const n = counts.get(key(p))!;
    if (n < 2) return candidateFromPlace(p, base(p, i));
    // The branch the locality picks is as sure as an exact name; its siblings are choices.
    const conf = singled.has(p) ? Math.max(base(p, i), 0.95) : Math.min(base(p, i), SAME_NAME_CONFIDENCE);
    return { ...candidateFromPlace(p, conf), same_name: n };
  });
}

/** Among branches sharing a name, the one the hint's address matches, or the one its point is clearly nearest; null when neither tells. */
function singleOut(branches: GooglePlace[], hint: { near?: { lat: number; lng: number }; address?: string }): GooglePlace | null {
  if (hint.address) {
    const matched = branches.filter((p) => addressMatches(hint.address!, p.formattedAddress ?? ""));
    if (matched.length === 1) return matched[0]!;
    // Two branches both at the address given cannot be told apart; none matching leaves the point to decide.
    if (matched.length > 1) return null;
  }
  if (hint.near) {
    const near = hint.near;
    const placed = branches.filter((p) => p.location).map((p) => ({ p, d: distanceM(near, { lat: p.location!.latitude, lng: p.location!.longitude }) })).sort((a, b) => a.d - b.d);
    if (placed.length === branches.length && placed.length > 1 && placed[1]!.d - placed[0]!.d > NEAR_MARGIN_M) return placed[0]!.p;
  }
  return null;
}

/** Words of an address, lowercased, punctuation dropped. */
function addressTokens(s: string): string[] {
  return s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
}

/**
 * Does a formatted address agree with the address a caller gave? A street
 * number is decisive when the hint has one: it must appear, with at least
 * one word of the street. Without a number ("Brooklyn, NY"), every word of
 * the hint must appear, which two branches in one borough both satisfy,
 * so neither is singled out and add_items still asks.
 */
export function addressMatches(hint: string, formatted: string): boolean {
  const want = addressTokens(hint);
  const have = new Set(addressTokens(formatted));
  if (!want.length || !have.size) return false;
  const number = want.find((t) => /^\d+[a-z]?$/.test(t));
  if (number) return have.has(number) && want.some((t) => t !== number && t.length >= 3 && have.has(t));
  return want.every((t) => have.has(t));
}

/** Great-circle distance in meters. */
function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
