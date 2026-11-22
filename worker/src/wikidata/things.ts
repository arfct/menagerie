import { resolve as resolveType, wikidataClasses } from "@menagerie/spec/catalog";
import { wikidataType } from "@menagerie/spec/vocab";
import { matchLink, type SourceMatch } from "../entities/link-sources";
import { expandGoogleLink, isGoogleShortLink } from "../resolvers/google";
import { parseMapsUrl } from "../resolvers/places";
import type { Env } from "../../workers/env";
import { findByAlias, putEntity, type EntityRow } from "../entities/store";
import { LD_JSON } from "../entities/types";
import { imagesForItems } from "./portraits";
import type { Candidate, Resolver } from "../resolvers/types";
import { cached, classesOf, commonsUrl, dateValue, description, enwikiTitle, enwikiUrl, getItems, itemByStatement, itemForArticle, itemIds, label, qid, statements, stringValue, type WikidataItem } from "./client";

// Wikidata as an identity for any type (plans/58, decisions 1 and 3). An item
// is a thing of the catalog type whose Wikidata class its `instance of`
// reaches through `subclass of`; the body carries the fields that type's
// card names, and the aliases its Wikidata id and, for films and people,
// its IMDb id, so a row another resolver made under the IMDb id is the same
// record and gains the Wikidata alias when this one is saved.

/** A Wikidata item id named by a `wikidata:` URI or a wikidata.org link. */
export function parseWikidataRef(s: string | undefined): string | null {
  if (!s) return null;
  const uri = /^wikidata:(Q\d+)$/i.exec(s.trim());
  if (uri) return uri[1]!.toUpperCase();
  try {
    const u = new URL(s);
    if (!/^(www\.|m\.)?wikidata\.org$/i.test(u.hostname)) return null;
    return qid(/^\/(?:wiki|entity)\/(Q\d+)$/.exec(u.pathname)?.[1]) ?? qid(u.searchParams.get("title"));
  } catch {
    return null;
  }
}

/** An IMDb id, a person's (`imdb:nm…`) or a title's (`imdb:tt…`), found on Wikidata by P345. */
export function parseImdbRef(s: string | undefined): string | null {
  return /^imdb:((?:nm|tt)\d{7,8})$/.exec(s?.trim() ?? "")?.[1] ?? null;
}

/** The site ("enwiki") and title of a Wikipedia article link. */
export function parseWikipediaUrl(s: string | undefined): { site: string; title: string } | null {
  if (!s) return null;
  try {
    const u = new URL(s);
    const m = /^([a-z][a-z-]*)\.(?:m\.)?wikipedia\.org$/i.exec(u.hostname);
    const t = /^\/wiki\/(.+)$/.exec(u.pathname)?.[1];
    if (!m || !t) return null;
    const title = decodeURIComponent(t).replace(/_/g, " ");
    // Special:, File:, Talk: and the like are not articles.
    if (/^[A-Za-z ]+:/.test(title) && !/^[^:]+: /.test(title)) return null;
    return { site: `${m[1]!.toLowerCase().replace(/-/g, "_")}wiki`, title };
  } catch {
    return null;
  }
}

/**
 * The catalog type an item is, by the most specific type listing a class
 * the item reaches, or null when it reaches none. `known` skips the query
 * when the caller already has the classes.
 */
export async function catalogTypeOf(fetcher: typeof fetch, id: string, known?: Set<string>): Promise<string | null> {
  const all = wikidataClasses();
  const reached = known ?? (await classesOf(fetcher, [id], [...new Set(all.map((c) => c.q))])).get(id) ?? new Set<string>();
  return all.find((c) => reached.has(c.q))?.type ?? null;
}

/**
 * The catalog type an item is kept as (plans/68, decision 4): the classes
 * its `instance of` names, through the table in spec/vocab, then the
 * catalog's own classes reached through `subclass of` (plans/58).
 */
export async function typeOfItem(fetcher: typeof fetch, item: WikidataItem): Promise<string | null> {
  return wikidataType(itemIds(item, "P31")) ?? (await catalogTypeOf(fetcher, item.id));
}

/** A month, as the other Wikimedia reads are kept; an id Wikidata doesn't know is asked again next time. */
const STATEMENT_TTL_MS = 30 * 86_400_000;

/**
 * The item that states `property` = `value` (plans/68, decision 2): a link's
 * own id, such as a Knowledge Graph mid under P646 or a Rotten Tomatoes id
 * under P1258, finds the one item it names. Kept for a month in BYTES.
 */
export async function itemForStatement(env: Env | null, fetcher: typeof fetch, property: string, value: string): Promise<string | null> {
  if (!/^P\d+$/.test(property) || !value || value.length > 400 || /["\s]/.test(value)) return null;
  const load = async () => {
    const id = await itemByStatement(fetcher, property, value);
    return id ? { id } : null;
  };
  const got = env ? await cached(env, "wikidata-statement", `${property}=${value}`, STATEMENT_TTL_MS, load) : await load();
  return got?.id ?? null;
}

/** A link as a source names it: Google's short links expanded first (share.google, g.co/kgs). */
export interface LinkRef {
  /** The link as given. */
  given: string;
  /** Where a short link leads, else the link as given. */
  long: string;
  /** The source and the link in its canonical form, or null for a link no source recognizes. */
  match: SourceMatch | null;
}

/** Whether a link is a Google short link that may name a Knowledge Graph entity; Maps' own short links are places. */
export function kgShortLink(raw: string): boolean {
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    return host === "share.google" || (host === "g.co" && u.pathname.startsWith("/kgs/"));
  } catch {
    return false;
  }
}

/** Reads a link as its source names it, expanding a Google short link from its redirects. */
export async function linkRef(raw: string, fetcher: typeof fetch): Promise<LinkRef> {
  const given = raw.trim();
  const long = isGoogleShortLink(given) ? ((await expandGoogleLink(given, fetcher)) ?? given) : given;
  return { given, long, match: matchLink(long) };
}

/**
 * The Wikidata item a link names, or null (plans/68, decision 2): a
 * wikidata.org link or a Wikipedia article by itself, any other source by
 * its id under the source's `wikidata_property`.
 */
export async function itemForLink(env: Env | null, fetcher: typeof fetch, ref: LinkRef): Promise<string | null> {
  const direct = parseWikidataRef(ref.long);
  if (direct) return direct;
  const wiki = parseWikipediaUrl(ref.long);
  if (wiki) return itemForArticle(fetcher, wiki.site, wiki.title);
  const m = ref.match;
  if (m?.source.wikidata_property && m.id) return itemForStatement(env, fetcher, m.source.wikidata_property, m.id);
  return null;
}

/**
 * Whether the Wikidata resolver takes a link: a source with a Wikidata
 * property, a Knowledge Graph short link, Wikipedia, or Wikidata. Open
 * Library's own resolver keeps its links, since it gives a book the ids
 * that dedupe editions (isbn:); its property still joins links (plans/68).
 */
export function mayNameItem(raw: string): boolean {
  if (parseWikidataRef(raw) || parseWikipediaUrl(raw) || kgShortLink(raw)) return true;
  const m = matchLink(raw);
  return Boolean(m?.source.wikidata_property && m.id && m.source.kind !== "openlibrary");
}

const names = (items: Map<string, WikidataItem>, ids: string[], type = "Person") =>
  ids.map((i) => items.get(i)).filter((e): e is WikidataItem => Boolean(e && label(e))).map((e) => ({ "@type": type, name: label(e)!, sameAs: `wikidata:${e.id}` }));

const one = <T>(xs: T[]): T | T[] | undefined => (xs.length === 0 ? undefined : xs.length === 1 ? xs[0] : xs);

/** The ids an item gives a thing of `type`: its Wikidata id, and an IMDb id where the type declares that scheme. */
export function aliasesFor(type: string, item: WikidataItem): string[] {
  const out = [`wikidata:${item.id}`];
  const imdb = stringValue(item, "P345");
  const schemes = resolveType({ media_type: LD_JSON, subtype: type }).identity.map((i) => i.scheme);
  if (imdb && schemes.includes("imdb") && (type === "Person" ? /^nm\d{7,8}$/ : /^tt\d{7,8}$/).test(imdb)) out.push(`imdb:${imdb}`);
  return out;
}

/** A schema.org body for an item kept as `type`, with the people it names (`people` holds their items). */
export function bodyFor(type: string, item: WikidataItem, people: Map<string, WikidataItem> = new Map(), fallbackImage: string | null = null): Record<string, unknown> {
  const body: Record<string, unknown> = { "@context": "https://schema.org", "@type": type, name: label(item) ?? item.id };
  const desc = description(item);
  if (desc) body.description = desc;
  // A person's picture is P18, else the English article's free lead image, read by the caller (plans/58).
  // A work's is its poster (P3383) only: its P18 and article image are stills, often of an actor.
  const image = commonsUrl(stringValue(item, type === "Person" ? "P18" : "P3383")) ?? fallbackImage;
  if (image) body.image = image;
  const title = enwikiTitle(item);
  if (title) body.url = enwikiUrl(title);
  if (type === "Person") {
    body.sameAs = `wikidata:${item.id}`;
    const born = dateValue(item, "P569");
    if (born) body.birthDate = born;
    return body;
  }
  if (type === "Place") {
    const at = statements(item, "P625")[0]?.mainsnak.datavalue?.value as { latitude?: number; longitude?: number } | undefined;
    if (typeof at?.latitude === "number" && typeof at.longitude === "number") body.geo = { "@type": "GeoCoordinates", latitude: at.latitude, longitude: at.longitude };
    return body;
  }
  const published = dateValue(item, "P577");
  if (published) body.datePublished = published;
  const set = (key: string, v: unknown) => v !== undefined && (body[key] = v);
  if (type === "Movie") {
    set("director", one(names(people, itemIds(item, "P57"))));
    set("actor", one(names(people, itemIds(item, "P161").slice(0, 10))));
  } else if (type === "Book") set("author", one(names(people, itemIds(item, "P50"))));
  else if (type === "MusicAlbum" || type === "MusicRecording") set("byArtist", one(names(people, itemIds(item, "P175"), "MusicGroup")));
  else if (type === "TVSeries") set("creator", one(names(people, itemIds(item, "P170"))));
  return body;
}

/** The people a type's card names, to read their labels in one request. */
function peopleIds(type: string, item: WikidataItem): string[] {
  if (type === "Movie") return [...itemIds(item, "P57"), ...itemIds(item, "P161").slice(0, 10)];
  if (type === "Book") return itemIds(item, "P50");
  if (type === "MusicAlbum" || type === "MusicRecording") return itemIds(item, "P175");
  if (type === "TVSeries") return itemIds(item, "P170");
  return [];
}

/** The candidate an item makes as `type`. */
export async function candidateFor(fetcher: typeof fetch, type: string, item: WikidataItem, env: Env | null = null): Promise<Candidate> {
  const people = new Map((await getItems(fetcher, peopleIds(type, item), "labels")).map((e) => [e.id, e]));
  const fallback = (await imagesForItems(env, fetcher, [item], () => type !== "Person")).get(item.id) ?? null;
  const body = bodyFor(type, item, people, fallback);
  const aliases = aliasesFor(type, item);
  const name = String(body.name);
  // A person's canonical page is its English Wikipedia article (plans/58, decision 8); anything else keeps Wikidata's.
  const url = type === "Person" && typeof body.url === "string" ? body.url : `https://www.wikidata.org/wiki/${item.id}`;
  const wiki = url !== `https://www.wikidata.org/wiki/${item.id}`;
  return {
    media_type: LD_JSON,
    subtype: type,
    title: name,
    subtitle: ["Wikidata", description(item)?.slice(0, 140)].filter(Boolean).join(" · "),
    aliases,
    confidence: 0.95,
    page: { url, domain: wiki ? "en.wikipedia.org" : "wikidata.org", site_name: wiki ? "Wikipedia" : "Wikidata", rating: null, rating_count: null, embeddable: null },
    entity_input: { media_type: LD_JSON, subtype: type, body: JSON.stringify(body), title: name, aliases, ...(typeof body.image === "string" ? { image: body.image } : {}) },
  };
}

/**
 * Pasted Wikidata and Wikipedia links, and `wikidata:` ids, become things
 * of the catalog type the item is (plans/58, decision 3). So does a link
 * from any source Wikidata keeps an id for (plans/68, decision 2): a
 * Knowledge Graph link by its mid (P646), an IMDb page (P345), Rotten
 * Tomatoes (P1258), TCM (P2631). An item of no catalog type gives nothing,
 * so the link resolver keeps it as a link; a place named by a Google link
 * is left to the places resolver, which gives its Google place id.
 */
export const wikidataResolver: Resolver = {
  key: "wikidata",
  accepts(type, _subtype, hint) {
    if (type !== LD_JSON && type !== "text/uri-list") return false;
    const link = hint.url ?? hint.page?.url;
    return Boolean(parseWikidataRef(hint.uri) ?? parseImdbRef(hint.uri) ?? (link && mayNameItem(link)));
  },
  async resolve(ctx, hint) {
    const link = hint.url ?? hint.page?.url;
    const imdb = parseImdbRef(hint.uri);
    let id = parseWikidataRef(hint.uri) ?? (imdb ? await itemForStatement(ctx.env, ctx.fetcher, "P345", imdb) : null);
    if (!id && link) id = await itemForLink(ctx.env, ctx.fetcher, await linkRef(link, ctx.fetcher));
    if (!id) return [];
    const [item] = await getItems(ctx.fetcher, [id]);
    if (!item) return [];
    const type = await typeOfItem(ctx.fetcher, item);
    if (!type || (ctx.wanted && ctx.wanted !== type)) return [];
    if (type === "Place" && link && (kgShortLink(link) || parseMapsUrl(link))) return [];
    return [await candidateFor(ctx.fetcher, type, item, ctx.env)];
  },
};

/**
 * The shared Person for a Wikidata item (plans/58, decision 1): the one
 * stored under its `wikidata:` or `imdb:` id in scope '', or a new one made
 * from the item and owned by `ownerId`, its first writer. Null when none is
 * stored and `mayCreate` is false (the credits read's budget is spent).
 */
export async function ensurePerson(env: Env, ownerId: string, item: WikidataItem, fallbackImage: string | null = null, mayCreate = true): Promise<{ entity: EntityRow; created: boolean } | null> {
  const aliases = aliasesFor("Person", item);
  for (const a of aliases) {
    const [row] = (await findByAlias(env, a, [""])).filter((r) => r.subtype === "Person");
    if (row) return { entity: row, created: false };
  }
  if (!mayCreate) return null;
  const body = bodyFor("Person", item, new Map(), fallbackImage);
  const put = await putEntity(env, { mediaType: LD_JSON, subtype: "Person", bytes: new TextEncoder().encode(JSON.stringify(body)), title: String(body.name), aliases, ownerId, serverAliases: true });
  return { entity: put.entity, created: put.created };
}
