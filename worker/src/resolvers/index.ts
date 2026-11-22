import { anchorSource } from "../entities/anchors";
import { kgResolver } from "./kg";
import { wikidataResolver } from "../wikidata/things";
import type { Env } from "../../workers/env";
import type { Viewer } from "../auth/viewer";
import { aliasScopes, canSeeEntity, visibleWhere, type MemberCheck } from "../entities/access";
import { findByAlias, findByHash, getAliases, searchEntities, type EntityRow } from "../entities/store";
import { LD_JSON } from "../entities/types";
import { appleResolver, parseAppleUrl } from "./apple";
import { colorsResolver } from "./colors";
import { fontsResolver, parseFontUrl } from "./fonts";
import { ldResolver } from "./ld";
import { linkResolver } from "./link";
import { openLibraryResolver, parseOpenLibraryUrl } from "./openlibrary";
import { parseTrailUrl, trailsResolver } from "./trails";
import { cachedSnapshot, fetchSnapshot, mergeSnapshots, snapshotFromPage, usable, type PageSnapshot } from "../pages/snapshot";
import { placesResolver, parseMapsUrl } from "./places";
import { productsResolver } from "./products";
import { recipesResolver } from "./recipes";
import type { Candidate, Hint, Resolver } from "./types";
import { pageOf } from "../entities/page";
import { joinLinks, MAX_LINKS } from "../entities/joins";

// resolve_entity: exact identity first (alias URI, URL, bytes) against what
// is stored, then the type's resolver for anything new, then a title search.
// Candidates that match a stored entity by alias carry its entity_id, so a
// caller can add without creating a duplicate (plans/02, Resolvers).

// Order matters: the first resolver with candidates wins. Open Library before Apple for books (it carries the identifiers that dedupe); both before the page scrapers, since a store link is a lookup, not a page. Typefaces and routes kept as links read their sites' pages by host. JSON-LD of any known type, then a titled link, come last.
// A Knowledge Graph link with a type to keep it as goes before places, which would otherwise read a film's name as a place's (plans/50).
// A Wikidata or Wikipedia link, or a wikidata: id, names its item exactly, so it goes first (plans/58).
export const RESOLVERS: Resolver[] = [wikidataResolver, kgResolver, placesResolver, recipesResolver, openLibraryResolver, appleResolver, productsResolver, colorsResolver, fontsResolver, trailsResolver, ldResolver, linkResolver];

export interface ResolveRequest {
  type: string;
  subtype?: string | null;
  hint: Hint;
}

export interface ResolveOptions {
  fetcher?: typeof fetch;
  memberCheck?: MemberCheck;
  limit?: number;
}

/** Sniffs a JSON-LD sub-type from the hint when none is given. */
export function sniffSubtype(type: string, subtype: string | null | undefined, hint: Hint): string | null {
  if (subtype) return subtype;
  if (type !== LD_JSON) return null;
  if (hint.uri?.startsWith("google-place:") || hint.uri?.startsWith("osm:")) return "Place";
  if (hint.uri?.startsWith("gtin:") || hint.uri?.startsWith("asin:")) return "Product";
  if (hint.uri?.startsWith("isbn:") || hint.uri?.startsWith("olwork:")) return "Book";
  if (hint.uri?.startsWith("imdb:nm")) return "Person";
  if (hint.uri?.startsWith("imdb:")) return "Movie";
  if (hint.uri?.startsWith("bundle:")) return "SoftwareApplication";
  // An Apple id alone says only that it is some work; the lookup tells which.
  if (hint.uri?.startsWith("apple:")) return "CreativeWork";
  if (hint.uri?.startsWith("google-fonts:")) return "Typeface";
  // A Knowledge Graph link names a place only when nothing says otherwise: with another type expected, it is that thing's (plans/50).
  const kgElsewhere = Boolean(hint.expect?.subtype && hint.expect.subtype !== "Place" && hint.url && anchorSource(hint.url)?.kind === "google-kg");
  if (hint.url && !kgElsewhere && parseMapsUrl(hint.url)) return "Place";
  if (hint.url) {
    const apple = parseAppleUrl(hint.url);
    if (apple) return apple.type;
    if (parseOpenLibraryUrl(hint.url)) return "Book";
    if (parseFontUrl(hint.url)) return "Typeface";
    if (parseTrailUrl(hint.url)) return "Route";
  }
  if (hint.body) {
    try {
      const t = (JSON.parse(hint.body) as { "@type"?: string })["@type"];
      if (typeof t === "string") return t;
    } catch {
      /* not JSON */
    }
  }
  if (hint.near || hint.address || hint.neighborhood) return "Place";
  return null;
}

/**
 * The page at hint.url: the page the caller sent when it is enough (a title
 * and structured data or an image), else the Worker's snapshot, cached or
 * fetched, with the caller's page filling what a bot wall left out.
 */
export async function pageSnapshot(env: Env, hint: Hint, fetcher: typeof fetch): Promise<PageSnapshot | null> {
  const url = hint.url ?? hint.page?.url;
  if (!url) return null;
  const page = hint.page ? snapshotFromPage(hint.page, url) : null;
  const enough = page && page.title && (page.jsonld.length > 0 || page.images.length > 0);
  const fetched = enough ? await cachedSnapshot(env, url) : await fetchSnapshot(env, url, fetcher);
  // An error page or a bot wall lends nothing: its title and image are the wall's, not the page's.
  return mergeSnapshots(usable(fetched) ? fetched : null, page);
}

export async function resolveHint(env: Env, viewer: Viewer | null, req: ResolveRequest, opts: ResolveOptions = {}): Promise<Candidate[]> {
  const fetcher = opts.fetcher ?? fetch;
  const memberCheck = opts.memberCheck ?? (async () => false);
  const limit = opts.limit ?? 10;
  const subtype = sniffSubtype(req.type, req.subtype, req.hint);
  const scopes = aliasScopes(viewer);
  const out: Candidate[] = [];
  const seen = new Set<string>();

  const fromRow = async (row: EntityRow, confidence: number, proven = false, extra: Pick<Candidate, "same_name"> = {}) => {
    // A caller who sent the exact bytes already has them; the hash match proves it.
    if (seen.has(row.id) || (!proven && !(await canSeeEntity(viewer, row, memberCheck)))) return;
    seen.add(row.id);
    const aliases = await getAliases(env, row.id);
    // A stored thing shows its link preview as the row holds it (plans/38).
    const page = pageOf(row, aliases);
    out.push({ entity_id: row.id, media_type: row.media_type, subtype: row.subtype ?? undefined, title: row.title ?? undefined, aliases, confidence, ...(page ? { page: { url: page.url, domain: page.domain, site_name: page.site_name, rating: page.rating, rating_count: page.rating_count, embeddable: page.embeddable } } : {}), ...extra });
  };

  // Several links to one thing (plans/68, decision 7): one candidate, with what became of each link.
  if (req.hint.urls?.length) {
    const urls = [...new Set([req.hint.url, ...req.hint.urls].filter((u): u is string => Boolean(u)))].slice(0, MAX_LINKS);
    const one = async (url: string) => (await resolveHint(env, viewer, { type: req.type, subtype: req.subtype, hint: { url, ...(req.hint.expect ? { expect: req.hint.expect } : {}) } }, { ...opts, fetcher, limit: 1 }))[0] ?? null;
    const joined = await joinLinks(env, viewer, urls, fetcher, one);
    if (!joined) return [];
    const { anchors, name } = joined.candidate;
    // A thing stored under any of its ids is that thing.
    for (const alias of joined.candidate.aliases ?? []) {
      for (const row of await findByAlias(env, alias, scopes)) await fromRow(row, 1);
      if (out.length) return [{ ...out[0]!, anchors, name }];
    }
    return [joined.candidate];
  }

  // 1. Exact identity against the store: the identifier, the link, and the identifier a known source's link names (an IMDb page's imdb:tt…, plans/68).
  const known = req.hint.url ? anchorSource(req.hint.url) : null;
  for (const uri of [req.hint.uri, req.hint.url, known?.alias]) if (uri) for (const row of await findByAlias(env, uri, scopes)) await fromRow(row, 1);
  if (req.hint.body) {
    const byHash = await findByHash(env, req.type, new TextEncoder().encode(req.hint.body), scopes);
    if (byHash) await fromRow(byHash, 1, true);
  }
  if (out.some((c) => c.confidence === 1)) return out.slice(0, limit);

  // 2. The type's resolvers, for things not stored yet, sharing one snapshot of the page.
  let snap: Promise<PageSnapshot | null> | null = null;
  const snapshot = () => (snap ??= pageSnapshot(env, req.hint, fetcher));
  for (const r of RESOLVERS) {
    if (!r.accepts(req.type, subtype, req.hint)) continue;
    let candidates: Candidate[] = [];
    try {
      candidates = await r.resolve({ env, viewer, fetcher, snapshot, wanted: subtype }, req.hint);
    } catch (err) {
      console.warn("resolver", r.key, (err as Error).message);
    }
    for (const c of candidates) {
      // A resolver hit that is already stored under one of its aliases points at the stored row.
      // Being stored proves the alias, not that the name meant this branch: a same-name hit keeps its lowered confidence (plans/32).
      let matched = false;
      for (const alias of c.aliases ?? []) {
        const rows = await findByAlias(env, alias, scopes);
        if (rows.length) {
          await fromRow(rows[0]!, c.same_name ? c.confidence : Math.max(c.confidence, 0.95), false, c.same_name ? { same_name: c.same_name } : {});
          matched = true;
          break;
        }
      }
      if (!matched) out.push(c);
    }
    if (out.length) break;
  }
  if (out.length) return out.sort((a, b) => b.confidence - a.confidence).slice(0, limit);

  // 3. Title search over what the viewer may see.
  if (req.hint.text) {
    const rows = await searchEntities(env, req.hint.text, { mediaType: req.type, visible: visibleWhere(viewer), aliasScopes: scopes, limit });
    for (const row of rows) {
      if (subtype && row.subtype && row.subtype !== subtype) continue;
      await fromRow(row, row.title?.toLowerCase() === req.hint.text.toLowerCase() ? 0.9 : 0.5);
    }
  }
  return out.slice(0, limit);
}
