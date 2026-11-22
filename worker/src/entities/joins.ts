import type { Env } from "../../workers/env";
import type { Viewer } from "../auth/viewer";
import { fetchSnapshot, usable } from "../pages/snapshot";
import { addressMatches, placesResolver, searchText } from "../resolvers/places";
import type { Candidate, LinkReport, LinkState } from "../resolvers/types";
import { getItems, label } from "../wikidata/client";
import { candidateFor, itemForLink, linkRef, typeOfItem, type LinkRef } from "../wikidata/things";
import { looseAnchor, titleRating, type AnchorSource } from "./anchors";
import { loadSources, matchLink } from "./link-sources";
import { titleByPattern, titlesMatch } from "./titles-match";

// Links to one thing, joined into one (plans/68). Links whose ids name the
// same Wikidata item are one thing, stored under `wikidata:Q…` with the
// other ids as aliases, and their titles are not compared (decision 2). A
// link Wikidata can't place joins on its source's own id, or on nothing,
// only when its page's title names the thing (decisions 3 and 11). A link
// that names another item, another id of the same kind, or a source that
// can't anchor the thing's type is a `conflict`; one no source recognizes
// is `unrecognized`, kept as a plain link by those allowed to (decision 6).

/** At most this many links in one call (hint.urls, EntityInput.anchors). */
export const MAX_LINKS = 10;

/** One link, read: its source, its canonical form, and the item it names. */
export interface LinkRead {
  ref: LinkRef;
  /** The link as it would be kept: a source's canonical form, else as given. */
  src: AnchorSource;
  /** `wikidata:Q…`, or null. */
  item: string | null;
  /** Identifiers the source's own id gives (`imdb:nm…`, `google-place:…`), read when needed. */
  ids?: string[];
  /** The candidate a Google Maps link alone makes, when read for its place id. */
  place?: Candidate | null;
  /** The page's title after the source's patterns, read when needed. */
  title?: string | null;
}

/** The thing the links are checked against. */
export interface JoinTarget {
  name: string | null;
  /** `wikidata:Q…`, or null. */
  item: string | null;
  /** Its identifiers (not URLs). */
  ids: string[];
  subtype: string | null;
  /** Links that are already the thing's own (its aliases and anchors): such a link joins as it is. */
  own?: string[];
}

/** The decision for one link, with what the anchor row keeps. */
export interface LinkVerdict extends LinkReport {
  src: AnchorSource | null;
  /** 1 when the link joined after its title matched; null when no title was compared. */
  title_checked: 1 | null;
}

const isId = (a: string) => /^[a-z][a-z0-9-]*:/i.test(a) && !/^https?:/i.test(a);
const schemeOf = (a: string) => a.slice(0, a.indexOf(":")).toLowerCase();

/** Reads each link once, in order: duplicates by canonical form are dropped. */
export async function readLinks(env: Env, fetcher: typeof fetch, urls: string[]): Promise<LinkRead[]> {
  await loadSources(env);
  const out: LinkRead[] = [];
  const seen = new Set<string>();
  for (const raw of urls.slice(0, MAX_LINKS)) {
    const ref = await linkRef(raw, fetcher).catch(() => null);
    if (!ref) continue;
    const m = ref.match;
    const src: AnchorSource | null = m ? { kind: m.source.kind, url: m.url, site: m.source.site, ...(m.alias ? { alias: m.alias } : {}) } : looseAnchor(ref.long === ref.given ? ref.given : ref.long);
    if (!src || seen.has(src.url)) continue;
    seen.add(src.url);
    const q = await itemForLink(env, fetcher, ref).catch(() => null);
    out.push({ ref, src, item: q ? `wikidata:${q}` : null });
  }
  return out;
}

/**
 * The name a link's page gives the thing (decision 11): the og:title, else
 * the <title>, after the source's patterns; a Maps link's place name; a
 * Wikipedia article's title. Null when the page gives none.
 */
export async function titleOfLink(env: Env, fetcher: typeof fetch, read: LinkRead): Promise<string | null> {
  if (read.title !== undefined) return read.title;
  const source = read.ref.match?.source ?? null;
  let title: string | null = null;
  if (source?.kind === "google-maps") title = read.place?.title ?? (await placeOf(env, fetcher, read))?.title ?? null;
  else if (source?.read.reader === "wikipedia") title = decodeURIComponent(/\/wiki\/([^?#]+)$/.exec(read.src.url)?.[1] ?? "").replace(/_/g, " ") || null;
  else {
    const snap = await fetchSnapshot(env, read.src.url, fetcher).catch(() => null);
    const raw = usable(snap) ? (snap.meta["og:title"] ?? snap.title) : null;
    const rejected = Boolean(raw && source?.read.reject_title && new RegExp(source.read.reject_title).test(raw.trim()));
    if (raw && !rejected) title = titleByPattern(titleRating(raw, source?.read.title_rating ?? null).title, source?.title_pattern ?? null);
  }
  read.title = title;
  return title;
}

/** The place a Google Maps link names, as the places resolver reads it. */
async function placeOf(env: Env, fetcher: typeof fetch, read: LinkRead): Promise<Candidate | null> {
  if (read.place !== undefined) return read.place;
  const ctx = { env, viewer: null, fetcher, snapshot: async () => null, wanted: "Place" };
  const [c] = await placesResolver.resolve(ctx, { url: read.ref.given }).catch(() => [] as Candidate[]);
  read.place = c ?? null;
  return read.place;
}

/**
 * The place a review site's page names (plans/38 through plans/68, decision
 * 3): the page's name and street address searched on Google's Places API, the
 * hit at that address first. Null without the API, a name, or a hit.
 */
async function placeIdForPage(env: Env, fetcher: typeof fetch, read: LinkRead): Promise<string | null> {
  const key = env.GOOGLE_PLACES_API_KEY;
  if (!key) return null;
  const name = await titleOfLink(env, fetcher, read);
  if (!name) return null;
  const snap = await fetchSnapshot(env, read.src.url, fetcher).catch(() => null);
  const address = usable(snap) ? addressOf(snap.jsonld) : null;
  const places = await searchText({ fetcher }, key, address ? `${name}, ${address}` : name).catch(() => []);
  const hit = (address ? places.find((p) => p.formattedAddress && addressMatches(address, p.formattedAddress)) : null) ?? places[0];
  return hit ? `google-place:${hit.id}` : null;
}

/** The first street address a page's JSON-LD states, as one line. */
export function addressOf(jsonld: unknown[]): string | null {
  const seen = new Set<unknown>();
  const visit = (node: unknown): string | null => {
    if (!node || typeof node !== "object" || seen.has(node)) return null;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const n of node) {
        const r = visit(n);
        if (r) return r;
      }
      return null;
    }
    const o = node as Record<string, unknown>;
    const a = o.address;
    if (typeof a === "string" && a.trim()) return a.trim();
    if (a && typeof a === "object" && !Array.isArray(a)) {
      const p = a as Record<string, unknown>;
      const line = [p.streetAddress, p.addressLocality, p.addressRegion, p.postalCode].filter((x): x is string => typeof x === "string" && Boolean(x.trim())).join(", ");
      if (line) return line;
    }
    for (const v of Object.values(o)) {
      const r = typeof v === "object" ? visit(v) : null;
      if (r) return r;
    }
    return null;
  };
  return visit(jsonld);
}

/** The identifiers a link's source names by itself: its rule's alias, and for a place's links, its Google place id. */
async function idsOf(env: Env, fetcher: typeof fetch, read: LinkRead): Promise<string[]> {
  if (read.ids) return read.ids;
  const out: string[] = [];
  if (read.src.alias) out.push(read.src.alias);
  const source = read.ref.match?.source;
  if (source?.kind === "google-maps") {
    for (const a of (await placeOf(env, fetcher, read))?.aliases ?? []) if (a.startsWith("google-place:")) out.push(a);
  } else if (source?.types?.includes("Place")) {
    const id = await placeIdForPage(env, fetcher, read);
    if (id) out.push(id);
  }
  read.ids = out;
  return out;
}

/** The verdict on one link against the thing. `primary` is the link that defined the thing. */
export async function judgeLink(env: Env, fetcher: typeof fetch, read: LinkRead, target: JoinTarget, primary = false): Promise<LinkVerdict> {
  const base = { url: read.src.url, item: read.item, site: read.src.site, title: read.title ?? null };
  const verdict = (state: LinkState, extra: Partial<LinkVerdict> = {}): LinkVerdict => ({ ...base, state, src: read.src, title_checked: null, ...extra, title: extra.title !== undefined ? extra.title : (read.title ?? null) });
  if (!read.ref.match) return verdict("unrecognized");
  if (primary || target.own?.includes(read.src.url)) return verdict("joined");
  // A source that may not anchor the thing's type (a Yelp page for a film) names another thing.
  if (target.subtype && !matchLink(read.ref.long, target.subtype)) return verdict("conflict");
  // Decision 2: the same Wikidata item joins with no title compared; another item is another thing.
  if (read.item && target.item) return verdict(read.item === target.item ? "joined" : "conflict");
  // Decision 3: the source's own id, when the thing has one of the same kind, must be the thing's.
  const ids = await idsOf(env, fetcher, read);
  const theirs = new Set(target.ids.filter(isId));
  const schemes = new Set([...theirs].map(schemeOf));
  if (ids.some((a) => schemes.has(schemeOf(a)) && !theirs.has(a)) && !ids.some((a) => theirs.has(a))) return verdict("conflict");
  // Decision 11: a join Wikidata can't make needs the page's title to name the thing.
  const title = await titleOfLink(env, fetcher, read);
  if (!title) return verdict("title_unread", { title: null });
  if (!target.name || !titlesMatch(target.name, title)) return verdict("title_mismatch", { title });
  return verdict("joined", { title, title_checked: 1 });
}

export interface Joined {
  candidate: Candidate;
  verdicts: LinkVerdict[];
}

/**
 * One candidate from several links (plans/68, decision 7). The thing is the
 * first link's Wikidata item that is a catalog type; without one, what the
 * first recognized link makes by itself (a place from its Maps link), else
 * what the first link makes. `resolveOne` resolves a single link the usual
 * way. Null when no link makes anything.
 */
export async function joinLinks(env: Env, viewer: Viewer | null, urls: string[], fetcher: typeof fetch, resolveOne: (url: string) => Promise<Candidate | null>): Promise<Joined | null> {
  const reads = await readLinks(env, fetcher, urls);
  if (!reads.length) return null;
  let candidate: Candidate | null = null;
  let primary: LinkRead | null = null;
  let target: JoinTarget | null = null;
  // The first item that is a thing of the catalog's.
  for (const r of reads) {
    if (!r.item || !r.ref.match) continue;
    const [item] = await getItems(fetcher, [r.item.slice("wikidata:".length)]);
    const type = item ? await typeOfItem(fetcher, item) : null;
    if (!item || !type) continue;
    candidate = await candidateFor(fetcher, type, item, env);
    primary = r;
    target = { name: label(item), item: r.item, ids: candidate.aliases ?? [], subtype: type };
    break;
  }
  if (!candidate) {
    for (const r of [...reads.filter((x) => x.ref.match), ...reads.filter((x) => !x.ref.match)]) {
      const c = await resolveOne(r.ref.given);
      if (!c) continue;
      candidate = c;
      primary = r;
      if (r.ref.match?.source.kind === "google-maps") r.place = c;
      target = { name: c.title ?? null, item: (c.aliases ?? []).find((a) => a.startsWith("wikidata:")) ?? null, ids: c.aliases ?? [], subtype: c.subtype ?? null };
      break;
    }
  }
  if (!candidate || !target) return null;
  const verdicts: LinkVerdict[] = [];
  for (const r of reads) verdicts.push(await judgeLink(env, fetcher, r, target, r === primary));
  // Ids the joined links name that the thing's type takes (an IMDb link's imdb:tt…) join its aliases, so it is one record under all of them.
  const aliases = [...(candidate.aliases ?? [])];
  for (const [i, v] of verdicts.entries()) {
    const alias = reads[i]!.src.alias;
    if (v.state === "joined" && alias && !aliases.includes(alias) && !aliases.some((a) => schemeOf(a) === schemeOf(alias))) aliases.push(alias);
  }
  const anchors: LinkReport[] = verdicts.map(({ url, state, item, site, title }) => ({ url, state, item, site, title }));
  return { candidate: { ...candidate, aliases, ...(candidate.entity_input ? { entity_input: { ...candidate.entity_input, aliases } } : {}), name: target.name ?? candidate.title, anchors }, verdicts };
}

/** The thing as stored, as a join target: its name, its Wikidata item, its identifiers. */
export function targetOf(row: { title: string | null; subtype: string | null }, aliases: string[], anchors: string[] = []): JoinTarget {
  return { name: row.title, item: aliases.find((a) => a.startsWith("wikidata:")) ?? null, ids: aliases.filter(isId), subtype: row.subtype, own: [...aliases.filter((a) => /^https:/i.test(a)), ...anchors] };
}

