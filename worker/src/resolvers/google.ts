import { fetchable } from "../images/guard";

// Google links (plans/38): every form a Google Maps or Search link for a
// place takes, its short links expanded, and the link preview Google's
// Maps page gives a link-preview crawler, read and checked.
//
// Google answers the Worker's own fetch of a Maps page with a 429 from
// Cloudflare's network, whatever the address or user agent, so the Worker
// never loads one. It does follow a short link's redirects, which carry the
// place's name, address, and id, and it reads the preview a person's device
// fetched (the share sheet, an agent) after checking it: the picture must be
// one of Google's own photos and the name must be the place's.

/** What a Google link says about the place it names; every field optional. */
export interface GoogleRef {
  /** The place's name, as the link spells it. */
  name?: string;
  /** The rest of a "name, address" query: the street address. */
  address?: string;
  lat?: number;
  lng?: number;
  /** A Google Place id (ChIJ…). */
  placeId?: string;
  /** The place's customer id, decimal: the number in maps.google.com/?cid=. */
  cid?: string;
  /** The Knowledge Graph id (/g/… or /m/…). */
  kgmid?: string;
}

/** Hosts that only redirect: Maps app shares, old goo.gl links, Knowledge panel shares, and Search shares. */
export function isGoogleShortLink(raw: string): boolean {
  const u = urlOf(raw);
  if (!u) return false;
  const host = u.hostname.toLowerCase();
  if (host === "maps.app.goo.gl" || host === "share.google") return true;
  if (host === "goo.gl") return u.pathname.startsWith("/maps");
  if (host === "g.co") return /^\/(kgs|maps)\//.test(u.pathname);
  return false;
}

/** Google's own hosts: google.com and its country domains, with or without www or maps. */
export function isGoogleHost(host: string): boolean {
  return /(^|\.)google\.(com|[a-z]{2,3}|com?\.[a-z]{2})$/i.test(host);
}

/** A Google link of any form: a short link, or a Maps or Search link that names a place. */
export function isGoogleLink(raw: string): boolean {
  return isGoogleShortLink(raw) || parseGoogleUrl(raw) !== null;
}

/**
 * What a Google Maps or Search URL names: the place's name and address from
 * the path or the query, its exact point from the data blob (falling back to
 * the map's center), and whichever ids the link carries. Null for any other
 * URL, and for a Google URL that names nothing.
 */
export function parseGoogleUrl(raw: string): GoogleRef | null {
  const u = urlOf(raw);
  if (!u) return null;
  const host = u.hostname.toLowerCase();
  // An old Maps app link (a Firebase Dynamic Link) carries the real URL in `link`.
  if (host === "maps.app.goo.gl") {
    const inner = u.searchParams.get("link");
    return inner ? parseGoogleUrl(inner) : null;
  }
  if (!isGoogleHost(host)) return null;
  const isMaps = host.startsWith("maps.") || u.pathname.startsWith("/maps");
  const isSearch = u.pathname === "/search";
  if (!isMaps && !isSearch) return null;
  const ref: GoogleRef = {};
  const path = safeDecode(u.pathname);
  const place = /\/maps\/(?:place|search)\/([^/]+)/.exec(path);
  if (place && !place[1]!.startsWith("@")) splitQuery(ref, place[1]!.replace(/\+/g, " "));
  // The data blob's !3d!4d is the place itself; the @ is only where the map was centred.
  const exact = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(path);
  const center = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(path);
  const point = exact ?? center;
  if (point) setPoint(ref, point[1]!, point[2]!);
  const blob = /!1s(0x[0-9a-f]+):(0x[0-9a-f]+)/i.exec(path);
  if (blob) ref.cid = hexToDecimal(blob[2]!);
  const kg = /!16s(\/[gm]\/[0-9a-z_]+)/i.exec(path);
  if (kg) ref.kgmid = kg[1];
  const q = u.searchParams.get("q") ?? u.searchParams.get("query") ?? u.searchParams.get("destination");
  if (q) {
    const pid = /^place_id:([A-Za-z0-9_-]+)$/.exec(q.trim());
    const ll = /^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/.exec(q.trim());
    if (pid) ref.placeId = pid[1];
    else if (ll) setPoint(ref, ll[1]!, ll[2]!);
    else if (!ref.name) splitQuery(ref, q);
  }
  const pid = u.searchParams.get("query_place_id") ?? u.searchParams.get("place_id") ?? u.searchParams.get("destination_place_id");
  if (pid && /^[A-Za-z0-9_-]+$/.test(pid)) ref.placeId = pid;
  const cid = u.searchParams.get("cid") ?? u.searchParams.get("ludocid");
  if (cid && /^\d+$/.test(cid)) ref.cid = cid;
  const ftid = /^(0x[0-9a-f]+):(0x[0-9a-f]+)$/i.exec(u.searchParams.get("ftid") ?? "");
  if (ftid) ref.cid = hexToDecimal(ftid[2]!);
  const kgmid = u.searchParams.get("kgmid");
  if (kgmid && /^\/[gm]\/[0-9a-z_]+$/i.test(kgmid)) ref.kgmid = kgmid;
  if (!ref.lat && u.searchParams.get("ll")) {
    const [lat, lng] = u.searchParams.get("ll")!.split(",");
    if (lat && lng) setPoint(ref, lat, lng);
  }
  // A Search link names a place only when it carries an id; a bare query is a search, not a place.
  if (isSearch && !ref.cid && !ref.kgmid && !ref.placeId) return null;
  return Object.keys(ref).length ? ref : null;
}

/** The Maps page Google keeps for a place, by its customer id: the page whose link preview is the place's. */
export function mapsPageUrl(cid: string): string {
  return `https://maps.google.com/?cid=${cid}`;
}

/**
 * The flags a Maps app share link carries (`lucs`), captured 2026-10-10.
 * Google gives a link preview of a place its rating, count, and category
 * only when the page is asked for the way a share asks for it: the share
 * marker `g_st` and this list together (plans/39). The list is the same for
 * every place; when Google changes it, expand any fresh share link to read
 * the new one.
 */
const SHARE_FLAGS = ",94297699,94231188,94280568,100821555,47071704,94218641,94282134,100835699,94286869,100820247,100822504,100804975,100838877,121816461";

/** The Maps page for a place, by customer id, asked for as a share asks: its preview carries the rating, count, category, and a photo. */
export function mapsPreviewUrl(cid: string): string {
  return `https://maps.google.com/?cid=${cid}&g_st=ic&lucs=${encodeURIComponent(SHARE_FLAGS)}`;
}

/** Whether a URL is a Google Maps or Search page, the kind Google refuses the Worker (plans/38). */
export function isGooglePage(raw: string): boolean {
  const u = urlOf(raw);
  if (!u || !isGoogleHost(u.hostname)) return false;
  return u.hostname.startsWith("maps.") || u.pathname.startsWith("/maps") || u.pathname === "/search";
}

/** The customer id in a Maps page URL such as the Places API's googleMapsUri, or null. */
export function cidOf(raw: string | null | undefined): string | null {
  return raw ? (parseGoogleUrl(raw)?.cid ?? null) : null;
}

/**
 * The URL a Google short link leads to, read from its redirects without
 * loading any page: the first hop that is a Google URL naming a place, so
 * the Maps page itself (which Google refuses the Worker) is never fetched.
 * Null when a hop is refused, the chain ends anywhere else, or it runs long.
 */
export async function expandGoogleLink(raw: string, fetcher: typeof fetch, opts: { hops?: number; timeoutMs?: number } = {}): Promise<string | null> {
  const signal = AbortSignal.timeout(opts.timeoutMs ?? 4000);
  let current = raw;
  for (let hop = 0; hop <= (opts.hops ?? 5); hop++) {
    if (!isGoogleShortLink(current) && parseGoogleUrl(current)) return current;
    if (!fetchable(current)) return null;
    // Only short links and Google's own hops are followed; the chain leaving Google ends it.
    const host = urlOf(current)?.hostname ?? "";
    if (!isGoogleShortLink(current) && !isGoogleHost(host)) return null;
    let res: Response;
    try {
      res = await fetcher(current, { redirect: "manual", signal, headers: { "user-agent": "Mozilla/5.0 (compatible; MenagerieBot/1.0; +https://menagerie.fyi/bot)", accept: "text/html" } });
    } catch {
      return null;
    }
    await res.body?.cancel().catch(() => undefined);
    const location = res.headers.get("location");
    if (res.status < 300 || res.status >= 400 || !location) return null;
    const next = new URL(location, current).toString();
    // Google's "unusual traffic" page is a dead end, not a place.
    if (/\/sorry\//.test(urlOf(next)?.pathname ?? "")) return null;
    current = next;
  }
  return null;
}

/** What a Maps page's link preview says: the name, the rating and its count as Google counts them, and what kind of place. */
export interface MapsPreview {
  name: string;
  rating?: number;
  ratingCount?: number;
  category?: string;
  address?: string;
  /** One of Google's own photos of the place, never a map tile or the Maps icon. */
  image?: string;
}

/**
 * Reads a Maps link preview, as a link-preview crawler gets it: og:title is
 * "Name · 4.8★(4981) · Category" (the rating and the category each present
 * or not, or an address in the category's place), og:description the
 * address, og:image a photo. Null when the title is Google's generic one.
 */
export function readMapsPreview(og: Record<string, string | undefined>): MapsPreview | null {
  const title = (og["og:title"] ?? "").trim();
  if (!title || /^google maps$/i.test(title)) return null;
  const parts = title.split(/\s+·\s+/);
  const out: MapsPreview = { name: parts.shift()!.trim() };
  for (const part of parts) {
    const rated = /^(\d+(?:[.,]\d)?)\s*★\s*\(([\d.,\s]+[KkMm]?)\)$/.exec(part.trim());
    if (rated) {
      out.rating = Number(rated[1]!.replace(",", "."));
      const count = countOf(rated[2]!);
      if (count !== null) out.ratingCount = count;
    } else if (/\d/.test(part) && /,/.test(part)) out.address ??= part.trim();
    else out.category ??= part.trim();
  }
  const description = (og["og:description"] ?? "").trim();
  // Google's generic description is a sentence about Maps, not an address.
  if (description && !/google maps/i.test(description)) out.address = description;
  const image = googlePhoto(og["og:image"]);
  if (image) out.image = image;
  return out.name ? out : null;
}

/**
 * One of Google's own photos, by host, as an https URL: a place photo on
 * googleusercontent or ggpht, or the dimg proxy unwrapped to the photo it
 * serves. Null for anything else, the static map and the Maps icon included,
 * so a preview can only lend a place a picture Google itself keeps of it.
 */
export function googlePhoto(raw: string | undefined): string | null {
  const u = urlOf(raw?.startsWith("//") ? `https:${raw}` : (raw ?? ""));
  if (!u) return null;
  const host = u.hostname.toLowerCase();
  if (host === "dimg-pa.googleapis.com") {
    const inner = unwrapDimg(u);
    return inner ? googlePhoto(inner) : null;
  }
  if (!/^lh\d\.googleusercontent\.com$/.test(host) && !/(^|\.)ggpht\.com$/.test(host) && host !== "streetviewpixels-pa.googleapis.com") return null;
  u.protocol = "https:";
  return u.toString();
}

/** Whether a name from a preview is this place's: the same words, or one a prefix of the other ("Shukette" and "Shukette NYC"). */
export function sameName(a: string, b: string): boolean {
  const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const x = norm(a);
  const y = norm(b);
  return Boolean(x && y && (x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `)));
}

// ---------------------------------------------------------------- helpers

function urlOf(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** "Shukette, 230 9th Ave, New York, NY 10001": the name before the first comma, the address after, when the rest reads as one. */
function splitQuery(ref: GoogleRef, q: string) {
  const text = q.trim().replace(/\s+/g, " ");
  const comma = text.indexOf(", ");
  const rest = comma > 0 ? text.slice(comma + 2) : "";
  if (rest && /\d/.test(rest)) {
    ref.name = text.slice(0, comma);
    ref.address = rest;
  } else ref.name = text;
}

function setPoint(ref: GoogleRef, lat: string, lng: string) {
  const a = Number(lat);
  const b = Number(lng);
  if (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180) {
    ref.lat = a;
    ref.lng = b;
  }
}

function hexToDecimal(hex: string): string {
  return BigInt(hex).toString();
}

/** "4981", "4,981", "12K", "1.2M": a review count as Google writes it in English. */
function countOf(raw: string): number | null {
  const s = raw.replace(/\s/g, "");
  const scaled = /^(\d+(?:\.\d+)?)([KkMm])$/.exec(s);
  if (scaled) return Math.round(Number(scaled[1]) * (/[Kk]/.test(scaled[2]!) ? 1_000 : 1_000_000));
  const n = Number(s.replace(/[.,](?=\d{3}\b)/g, ""));
  return Number.isFinite(n) ? n : null;
}

/** The photo URL inside a dimg-pa.googleapis.com/ic/… proxy URL: base64url protobuf, field 1 a string. */
function unwrapDimg(u: URL): string | null {
  const token = u.pathname.split("/").pop()?.replace(/\.(png|jpe?g|webp)$/i, "");
  if (!token) return null;
  try {
    const bin = atob(token.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(token.length / 4) * 4, "="));
    if (bin.charCodeAt(0) !== 0x0a) return null;
    let len = 0;
    let shift = 0;
    let i = 1;
    for (; i < bin.length; i++) {
      const b = bin.charCodeAt(i);
      len |= (b & 0x7f) << shift;
      shift += 7;
      if (!(b & 0x80)) break;
    }
    const inner = bin.slice(i + 1, i + 1 + len);
    return /^https:\/\//.test(inner) ? inner : null;
  } catch {
    return null;
  }
}
