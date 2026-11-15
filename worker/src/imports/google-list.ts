import type { Env } from "../../workers/env";
import { fetchable } from "../images/guard";
import { relayFetch } from "../pages/relay";
import { isGoogleHost, mapsPageUrl } from "../resolvers/google";
import type { Hint } from "../resolvers/types";

// A Google Maps shared list, read from its link (issue #107; plan 62, 4.4).
//
// Google has no API for a list. Read 2026-11-15: a list's short link
// (maps.app.goo.gl) redirects to a Maps URL that carries the list's id, as
// `/maps/@/data=…!11m2!2s{id}!3e3` or `/maps/placelists/list/{id}`. The Maps
// page there is drawn by JavaScript and its HTML holds only the title, the
// count, and a map image; the places come from one JSON call the page makes,
// `/maps/preview/entitylist/getlist`, which answers from the id alone, signed
// out, for any public or link-shared list. Google documents none of this; it
// can change without notice. A private or deleted list answers
// `[null,null,[4,"{id}"]]`.
//
// The Worker reads only the redirects and that one answer. Google refuses
// Cloudflare its Maps pages (plans/38); if it refuses this call too, the page
// fetcher (plans/39) is asked, which passes JSON on only once it has been
// redeployed with the change made alongside this file.

/** The most places one import reads; the rest are reported, not dropped silently. A proposal. */
export const MAX_PLACES = 100;

/** One place in a list, as the list holds it. */
export interface ListPlace {
  name: string;
  /** The list owner's note on the place. */
  note: string;
  address?: string;
  lat?: number;
  lng?: number;
  /** The place's customer id, decimal (the number in maps.google.com/?cid=). */
  cid?: string;
  /** The Knowledge Graph id, when the list gives one. */
  kgmid?: string;
}

/** A list as Google answers it, without its owner: the owner's name, photo, and account id are never read. */
export interface MapsList {
  id: string;
  title: string;
  description: string;
  /** How many places Google says the list has. */
  count: number;
  places: ListPlace[];
}

/** The list's own page, the link kept as each imported item's source. */
export function listPageUrl(id: string): string {
  return `https://www.google.com/maps/placelists/list/${id}`;
}

/** The JSON call that answers a list's places, asking for at most `size`. */
export function getlistUrl(id: string, size = MAX_PLACES + 1): string {
  return `https://www.google.com/maps/preview/entitylist/getlist?authuser=0&hl=en&gl=us&pb=!1m4!1s${id}!2e1!3m1!1e1!2e2!3e2!4i${size}!16b1`;
}

const LIST_ID = /^[A-Za-z0-9_-]{10,64}$/;

/** The list id a Maps URL carries, or null: the data blob's `!11m…!2s{id}`, or `/maps/placelists/list/{id}`. */
export function listIdOf(raw: string): string | null {
  const u = urlOf(raw);
  if (!u) return null;
  const host = u.hostname.toLowerCase();
  // An old Maps app link (a Firebase Dynamic Link) carries the real URL in `link`.
  if (host === "maps.app.goo.gl") {
    const inner = u.searchParams.get("link");
    return inner ? listIdOf(inner) : null;
  }
  if (!isGoogleHost(host)) return null;
  const path = safeDecode(u.pathname);
  const page = /^\/maps\/placelists\/list\/([^/]+)/.exec(path);
  if (page && LIST_ID.test(page[1]!)) return page[1]!;
  if (!path.startsWith("/maps")) return null;
  const blob = /!11m\d+!2s([A-Za-z0-9_-]+)/.exec(path);
  return blob && LIST_ID.test(blob[1]!) ? blob[1]! : null;
}

/** A link a person might paste for a list: a Maps app short link, or a Maps URL naming a list. */
export function isListLink(raw: string): boolean {
  const u = urlOf(raw);
  if (!u) return false;
  return u.hostname.toLowerCase() === "maps.app.goo.gl" || listIdOf(raw) !== null;
}

/**
 * Reads getlist's answer: `)]}'` then JSON, the list at [0]. Its title at
 * [0][4], description [0][5], places [0][8], the count [0][12]. Each place:
 * [1][2] "name, address", [1][4] the address, [1][5][2..3] the point, [1][6]
 * the feature id as two signed decimal int64s (the second is the customer
 * id), [1][7] the Knowledge Graph id; [2] its name, [3] the owner's note.
 * Null for anything else, a private or missing list included.
 */
export function parseGetlist(text: string): MapsList | null {
  const body = text.replace(/^\)\]\}'\s*/, "");
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  const root = Array.isArray(data) ? data[0] : null;
  if (!Array.isArray(root)) return null;
  const id = Array.isArray(root[0]) && typeof root[0][0] === "string" ? root[0][0] : null;
  if (!id) return null;
  const rows = Array.isArray(root[8]) ? (root[8] as unknown[]) : [];
  const places: ListPlace[] = [];
  for (const row of rows) {
    const place = placeOf(row);
    if (place) places.push(place);
  }
  return {
    id,
    title: str(root[4]).trim(),
    description: str(root[5]).trim(),
    count: typeof root[12] === "number" ? root[12] : places.length,
    places,
  };
}

function placeOf(row: unknown): ListPlace | null {
  if (!Array.isArray(row)) return null;
  const loc = Array.isArray(row[1]) ? (row[1] as unknown[]) : [];
  const name = str(row[2]).trim() || str(loc[2]).split(", ")[0]!.trim();
  if (!name) return null;
  const out: ListPlace = { name, note: str(row[3]).trim() };
  const address = str(loc[4]).trim();
  if (address) out.address = address;
  const point = Array.isArray(loc[5]) ? (loc[5] as unknown[]) : [];
  const lat = point[2];
  const lng = point[3];
  if (typeof lat === "number" && typeof lng === "number" && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    out.lat = lat;
    out.lng = lng;
  }
  const feature = Array.isArray(loc[6]) ? (loc[6] as unknown[]) : [];
  const cid = unsigned(feature[1]);
  if (cid) out.cid = cid;
  const kgmid = str(loc[7]);
  if (/^\/[gm]\/[0-9a-z_]+$/i.test(kgmid)) out.kgmid = kgmid;
  return out;
}

/** A signed decimal int64 as Google writes it, as the unsigned decimal a customer id is; null for zero or anything else. */
function unsigned(v: unknown): string | null {
  if (typeof v !== "string" || !/^-?\d{1,20}$/.test(v)) return null;
  try {
    const n = BigInt.asUintN(64, BigInt(v));
    return n === 0n ? null : n.toString();
  } catch {
    return null;
  }
}

/**
 * The hint a place resolves from, the way any place does (plans/32, 38): a
 * Maps link with its customer id (which proves the place among search
 * hits), the name and address Google gave it in that link's query, and its
 * point as `near`.
 */
export function placeHint(p: ListPlace): Hint {
  const hint: Hint = { text: p.name };
  if (p.address) hint.address = p.address;
  if (p.lat !== undefined && p.lng !== undefined) hint.near = { lat: p.lat, lng: p.lng };
  if (p.cid) {
    const u = new URL(mapsPageUrl(p.cid));
    // Google's own "name, address" query form; parseGoogleUrl reads the name before the first comma, and the rest as an address only when it has a number.
    const name = p.name.replace(/,\s*/g, " ");
    u.searchParams.set("q", p.address && /\d/.test(p.address) ? `${name}, ${p.address}` : name);
    if (hint.near) u.searchParams.set("ll", `${hint.near.lat},${hint.near.lng}`);
    hint.url = u.toString();
  }
  return hint;
}

export type ListFailure = "not_a_list" | "not_found" | "unreachable";

const BOT_UA = "Mozilla/5.0 (compatible; MenagerieBot/1.0; +https://menagerie.fyi/bot)";

/**
 * The list a link names: its redirects followed until a URL carries a list
 * id (never past Google, never loading a Maps page), then getlist asked
 * once, directly and then through the page fetcher. One deadline for all of it.
 */
export async function fetchMapsList(env: Pick<Env, "OG_FETCHER_URL" | "OG_FETCHER_TOKEN">, link: string, fetcher: typeof fetch, opts: { timeoutMs?: number } = {}): Promise<{ list: MapsList; truncated: boolean } | { error: ListFailure }> {
  const signal = AbortSignal.timeout(opts.timeoutMs ?? 10_000);
  const id = listIdOf(link) ?? (await expandToList(link, fetcher, signal));
  if (id === null) return { error: "not_a_list" };
  if (id === undefined) return { error: "unreachable" };
  const url = getlistUrl(id);
  let text: string | null = null;
  try {
    const res = await fetcher(url, { signal, headers: { "user-agent": BOT_UA, accept: "*/*" } });
    if (res.ok) text = await res.text();
    else await res.body?.cancel().catch(() => undefined);
  } catch {
    text = null;
  }
  // Cloudflare's network may be refused where the fetcher on Netlify is not (plans/39).
  if (!text || !text.startsWith(")]}'")) {
    const relayed = await relayFetch(env, url, fetcher);
    const body = relayed && relayed.status === 200 ? (relayed.text ?? relayed.html ?? null) : null;
    if (body) text = body;
  }
  if (!text || !text.startsWith(")]}'")) return { error: "unreachable" };
  const list = parseGetlist(text);
  if (!list) return { error: "not_found" };
  const truncated = list.places.length > MAX_PLACES || list.count > MAX_PLACES;
  return { list: { ...list, places: list.places.slice(0, MAX_PLACES) }, truncated };
}

/** Follows a short link's redirects to the first URL with a list id: the id, null when the chain names no list, undefined when Google didn't answer. */
async function expandToList(raw: string, fetcher: typeof fetch, signal: AbortSignal): Promise<string | null | undefined> {
  let current = raw;
  for (let hop = 0; hop <= 5; hop++) {
    const id = listIdOf(current);
    if (id) return id;
    const host = urlOf(current)?.hostname.toLowerCase() ?? "";
    if (host !== "maps.app.goo.gl" && host !== "goo.gl") return null;
    if (!fetchable(current)) return null;
    let res: Response;
    try {
      res = await fetcher(current, { redirect: "manual", signal, headers: { "user-agent": BOT_UA, accept: "text/html" } });
    } catch {
      return undefined;
    }
    await res.body?.cancel().catch(() => undefined);
    const location = res.headers.get("location");
    if (res.status === 404) return null;
    if (res.status < 300 || res.status >= 400 || !location) return undefined;
    const next = new URL(location, current).toString();
    if (/\/sorry\//.test(urlOf(next)?.pathname ?? "")) return undefined;
    current = next;
  }
  return null;
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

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
