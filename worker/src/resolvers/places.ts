import { LD_JSON } from "../entities/types";
import { fetchSnapshot, usable } from "../pages/snapshot";
import { applyCanonicalPage, recallMapsPreview, rememberMapsPreview } from "../entities/page";
import { findByAlias } from "../entities/store";
import { relayConfigured } from "../pages/relay";
import { cidOf, expandGoogleLink, isGoogleLink, isGoogleShortLink, mapsPageUrl, mapsPreviewUrl, parseGoogleUrl, readMapsPreview, sameName, type GoogleRef, type MapsPreview } from "./google";
import { canonicalUrl, fetchWithTimeout, type Candidate, type Hint, type ResolveContext, type Resolver } from "./types";

// Places by Google Place ID through Places API (New), then a name near a
// point (plans/02, Resolvers). A Google or Apple Maps URL is parsed for the
// name and coordinates and searched. The stored entity is JSON-LD Place
// with the Place ID as alias; Google's terms permit storing Place IDs
// without limit and other fields for 30 days, which the owner tracks.
//
// A place is shown as a rich link to its Maps page (plans/38): its picture
// and its rating are what that page's link preview gives. Google refuses the
// Worker that page, so the preview comes from a person's device (the share
// sheet reads it) and is checked here before it is used or remembered; a
// place with none falls back to its website's og:image (plans/33). Google
// links of every form, short links included, are read by ./google.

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

/** A place's link preview, for a candidate (plans/38): its Maps page, and the rating that page gave when last read. */
export interface PlacePage {
  url: string;
  domain: string;
  site_name: string;
  rating: number | null;
  rating_count: number | null;
  /** Google refuses frames; a Maps page is never read for its headers. */
  embeddable: null;
}

export function candidateFromPlace(p: GooglePlace, confidence: number, image?: string, page?: PlacePage): Candidate {
  const ld = placeToLd(p);
  const aliases = [`google-place:${p.id}`];
  if (p.websiteUri) {
    const c = canonicalUrl(p.websiteUri);
    if (c) aliases.push(c);
  }
  // The Maps page by customer id, so any link that leads to it finds the same place.
  const cid = cidOf(p.googleMapsUri);
  if (cid) aliases.push(mapsPageUrl(cid));
  return {
    media_type: LD_JSON,
    subtype: "Place",
    title: p.displayName?.text,
    subtitle: p.formattedAddress,
    aliases,
    confidence,
    ...(page ? { page } : {}),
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

async function candidatesFromPlaces(ctx: ResolveContext, places: GooglePlace[], confidence: (p: GooglePlace, i: number) => number, preview: MapsPreview | null = null, cid?: string): Promise<Candidate[]> {
  const looks = await looksFor(ctx, places, preview, cid);
  return places.map((p, i) => candidateFromPlace(p, confidence(p, i), looks.get(p.id)?.image, looks.get(p.id)?.page));
}

/**
 * Each place's picture and link preview (plans/38, plans/39). First, a
 * preview a device sent, for the place it names: the same name, and the
 * same customer id when the link had one; remembered for the place, and
 * applied to it if stored, when a signed-in person sent it. Then one
 * remembered within the week. Then, for the top place only, the Maps page
 * through the fetcher on Netlify, checked the same way and remembered.
 * Then an older remembered one, and last the place's website picture.
 */
async function looksFor(ctx: ResolveContext, places: GooglePlace[], preview: MapsPreview | null, linkCid?: string): Promise<Map<string, { image?: string; page?: PlacePage }>> {
  const out = new Map<string, { image?: string; page?: PlacePage }>();
  for (const [i, p] of places.entries()) {
    const cid = cidOf(p.googleMapsUri);
    if (!cid) continue;
    const name = p.displayName?.text ?? "";
    let seen = preview && sameName(preview.name, name) && (!linkCid || linkCid === cid) ? preview : null;
    if (seen && ctx.viewer) await keepPreview(ctx, p, cid, seen);
    const remembered = seen ? null : await recallMapsPreview(ctx.env, cid);
    if (!seen && remembered && fresh(remembered.read_at)) seen = remembered.preview;
    // One fetch per resolve, for the place most likely meant: the first, or the one the link named.
    if (!seen && (i === 0 || linkCid === cid)) {
      const fetched = await fetchMapsPreview(ctx, cid, name, Boolean(remembered));
      if (fetched) {
        seen = fetched;
        await keepPreview(ctx, p, cid, fetched);
      }
    }
    seen ??= remembered?.preview ?? null;
    out.set(p.id, { image: seen?.image, page: { url: mapsPageUrl(cid), domain: "maps.google.com", site_name: "Google Maps", rating: seen?.rating ?? null, rating_count: seen?.ratingCount ?? null, embeddable: null } });
  }
  // A place without a Google photo takes its website's picture.
  const sites = await websiteImages(ctx, places.filter((p) => !out.get(p.id)?.image));
  for (const [id, image] of sites) out.set(id, { ...out.get(id), image });
  return out;
}

/** A preview read within the last week; older ones are used only when nothing newer can be had. */
const fresh = (readAt: string) => Date.now() - new Date(readAt).getTime() < 7 * 86_400_000;

/** Remembers a checked preview for a place and brings the stored place, when there is one, up to it. */
async function keepPreview(ctx: ResolveContext, p: GooglePlace, cid: string, preview: MapsPreview): Promise<void> {
  await rememberMapsPreview(ctx.env, cid, preview);
  const [row] = await findByAlias(ctx.env, `google-place:${p.id}`, [""]);
  if (row) await applyCanonicalPage(ctx.env, row, { preview, read_at: new Date().toISOString() }, ctx.fetcher);
}

/**
 * A place's Maps preview through the fetcher on Netlify (plans/39), asked
 * for as a share asks so it carries the rating: the server fetched it, so
 * it needs no device, and it counts only when it names the place.
 */
export async function fetchMapsPreview(ctx: Pick<ResolveContext, "env" | "fetcher">, cid: string, name: string, refresh = false): Promise<MapsPreview | null> {
  if (!relayConfigured(ctx.env)) return null;
  const snap = await fetchSnapshot(ctx.env, mapsPreviewUrl(cid), ctx.fetcher, { refresh });
  if (!usable(snap)) return null;
  const preview = readMapsPreview(snap.meta);
  // Asked for by the place's own id, the page is the place's; a name, when known, must still agree.
  return preview && (!name || sameName(preview.name, name)) ? preview : null;
}

/**
 * A place from its link alone, for when the Places API is not set up
 * (plans/38): the name, address, and point the link and its preview give,
 * with the Maps page as its alias when the link names a customer id.
 */
function placeFromLink(ref: GoogleRef | null, preview: MapsPreview | null): Candidate[] {
  const name = preview?.name ?? ref?.name;
  if (!name) return [];
  const ld: Record<string, unknown> = { "@context": "https://schema.org", "@type": "Place", name };
  const address = preview?.address ?? ref?.address;
  if (address) ld.address = address;
  if (ref?.lat !== undefined && ref.lng !== undefined) ld.geo = { "@type": "GeoCoordinates", latitude: ref.lat, longitude: ref.lng };
  if (preview?.category) ld.additionalType = preview.category;
  const aliases: string[] = [];
  let page: PlacePage | undefined;
  if (ref?.cid) {
    ld.sameAs = mapsPageUrl(ref.cid);
    aliases.push(mapsPageUrl(ref.cid));
    page = { url: mapsPageUrl(ref.cid), domain: "maps.google.com", site_name: "Google Maps", rating: preview?.rating ?? null, rating_count: preview?.ratingCount ?? null, embeddable: null };
  }
  return [{
    media_type: LD_JSON,
    subtype: "Place",
    title: name,
    subtitle: address,
    aliases,
    confidence: ref?.cid && preview ? 0.9 : 0.7,
    ...(page ? { page } : {}),
    entity_input: { media_type: LD_JSON, subtype: "Place", body: JSON.stringify(ld), title: name, aliases, ...(preview?.image ? { image: preview.image } : {}) },
  }];
}

/** A link's place reference: any Google form, or an Apple Maps link. */
function refOf(link: string): GoogleRef | null {
  return parseGoogleUrl(link) ?? parseMapsUrl(link);
}

/** The og: fields of a page a device sent, with its plain title, description, and image standing in. */
function ogOf(page: NonNullable<Hint["page"]>): Record<string, string | undefined> {
  const og = page.og ?? {};
  return { "og:title": og["og:title"] ?? page.title, "og:description": og["og:description"] ?? page.description, "og:image": og["og:image"] ?? page.image };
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
  // Google's every form is ./google's; the name there is the whole query, as this has always read it.
  const google = parseGoogleUrl(raw);
  if (google) {
    const { address, kgmid: _kgmid, ...rest } = google;
    return { ...rest, ...(rest.name && address ? { name: `${rest.name}, ${address}` } : {}) };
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

export async function searchText(ctx: Pick<ResolveContext, "fetcher">, key: string, query: string, near?: { lat: number; lng: number }): Promise<GooglePlace[]> {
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
    const link = hint.url ?? hint.page?.url;
    return Boolean(link && (isGoogleLink(link) || parseMapsUrl(link)));
  },
  async resolve(ctx, hint: Hint) {
    const key = ctx.env.GOOGLE_PLACES_API_KEY;
    if (hint.uri?.startsWith("google-place:")) {
      if (!key) return [];
      const p = await details(ctx, key, hint.uri.slice("google-place:".length));
      return p ? candidatesFromPlaces(ctx, [p], () => 1) : [];
    }
    // A link of any form, a short link expanded from its redirects alone (plans/38).
    const link = hint.url ?? hint.page?.url;
    let ref = link ? refOf(link) : null;
    if (link && !ref && isGoogleShortLink(link)) {
      const long = await expandGoogleLink(link, ctx.fetcher);
      ref = long ? refOf(long) : null;
    }
    // What a device read of the Maps page, when it sent that; checked against the place before it counts.
    const preview = link && isGoogleLink(link) && hint.page ? readMapsPreview(ogOf(hint.page)) : null;
    if (!key) {
      if (!link || !isGoogleLink(link)) return [];
      // Without the Places API the link's own customer id is the place: a preview for it, from someone signed in, is remembered for it;
      // without one, the fetcher on Netlify reads it (plans/39).
      if (preview && ref?.cid && ctx.viewer) await rememberMapsPreview(ctx.env, ref.cid, preview);
      let seen = preview;
      if (!seen && ref?.cid) {
        seen = await fetchMapsPreview(ctx, ref.cid, ref.name ?? "");
        if (seen) await rememberMapsPreview(ctx.env, ref.cid, seen);
      }
      return placeFromLink(ref, seen);
    }
    if (ref?.placeId) {
      const p = await details(ctx, key, ref.placeId);
      if (p) return candidatesFromPlaces(ctx, [p], () => 1, preview, ref.cid);
    }
    const name = ref?.name ?? preview?.name ?? hint.text;
    if (!name) return [];
    const near = hint.near ?? (ref?.lat !== undefined && ref.lng !== undefined ? { lat: ref.lat, lng: ref.lng } : undefined);
    const address = hint.address?.trim() || ref?.address || preview?.address;
    // A locality the caller holds apart from the name goes into the search with it (plans/32).
    const locality = address || hint.neighborhood?.trim();
    const places = await searchText(ctx, key, locality ? `${name}, ${locality}` : name, near);
    // The hit whose Maps page is the one the link named is that place, whatever its name says (plans/38).
    const proven = ref?.cid ? places.find((p) => cidOf(p.googleMapsUri) === ref!.cid) : undefined;
    if (proven) return candidatesFromPlaces(ctx, [proven], () => 1, preview, ref!.cid);
    // Branches ranked by the name and locality (plans/32), each with its picture and link preview (plans/38).
    const looks = await looksFor(ctx, places, preview, ref?.cid);
    return rankPlaces(places, name, { near, address }, new Map([...looks].flatMap(([id, l]) => (l.image ? [[id, l.image] as const] : []))), looks);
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
export function rankPlaces(places: GooglePlace[], name: string, hint: { near?: { lat: number; lng: number }; address?: string }, images: Map<string, string> = new Map(), looks: Map<string, { page?: PlacePage }> = new Map()): Candidate[] {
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
    if (n < 2) return candidateFromPlace(p, base(p, i), images.get(p.id), looks.get(p.id)?.page);
    // The branch the locality picks is as sure as an exact name; its siblings are choices.
    const conf = singled.has(p) ? Math.max(base(p, i), 0.95) : Math.min(base(p, i), SAME_NAME_CONFIDENCE);
    return { ...candidateFromPlace(p, conf, images.get(p.id), looks.get(p.id)?.page), same_name: n };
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
