import type { Env } from "../../workers/env";
import { sha256Hex } from "../db/ids";
import { fetchWithTimeout } from "../resolvers/types";

// Reading Wikidata and Wikipedia (plans/58): items by id, a class check that
// follows `instance of` through `subclass of`, a name search, and an English
// article's sections. Keyless; every request names the product in its
// User-Agent, as Wikimedia asks of bots.

export const WIKIMEDIA_UA = "Menagerie/1.0 (https://menagerie.fyi; hello@menagerie.fyi) public-people";
export const WIKIDATA_API = "https://www.wikidata.org/w/api.php";
export const WIKIDATA_SPARQL = "https://query.wikidata.org/sparql";
export const ENWIKI_API = "https://en.wikipedia.org/w/api.php";

/** One statement's main value and qualifiers, as wbgetentities returns them. */
export interface Statement {
  mainsnak: { snaktype?: string; datavalue?: { value: unknown; type?: string } };
  qualifiers?: Record<string, { datavalue?: { value: unknown } }[]>;
  rank?: string;
}

export interface WikidataItem {
  id: string;
  labels?: Record<string, { value: string }>;
  descriptions?: Record<string, { value: string }>;
  claims?: Record<string, Statement[]>;
  sitelinks?: Record<string, { title: string }>;
  missing?: string;
}

/** The JSON at `url` with Wikimedia's headers, or null on any failure. */
export async function wikimediaJson(fetcher: typeof fetch, url: string, init: RequestInit = {}): Promise<unknown> {
  try {
    const res = await fetchWithTimeout(fetcher, url, { ...init, headers: { accept: "application/json", "user-agent": WIKIMEDIA_UA, ...(init.headers as Record<string, string> | undefined) } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/** A month's cache in BYTES under `cache/<source>/<sha256 of key>`, the way resolvers cache a day (plans/42). */
export async function cached<T>(env: Env, source: string, key: string, ttlMs: number, load: () => Promise<T | null>): Promise<T | null> {
  const k = `cache/${source}/${await sha256Hex(key)}`;
  const hit = await env.BYTES.get(k);
  if (hit) {
    try {
      const got = (await hit.json()) as { fetched_at: string; body: T };
      if (Date.now() - new Date(got.fetched_at).getTime() < ttlMs) return got.body;
    } catch {
      /* unreadable: load over it */
    }
  }
  const body = await load();
  if (body === null) return null;
  await env.BYTES.put(k, JSON.stringify({ fetched_at: new Date().toISOString(), body }), { httpMetadata: { contentType: "application/json" } });
  return body;
}

export const qid = (s: string | null | undefined): string | null => (s && /^Q\d+$/.test(s) ? s : null);

/** Items by id, fifty to a request, in the order asked; missing ones left out. */
export async function getItems(fetcher: typeof fetch, ids: string[], props = "labels|descriptions|claims|sitelinks"): Promise<WikidataItem[]> {
  const out = new Map<string, WikidataItem>();
  const unique = [...new Set(ids.filter((i) => qid(i)))];
  for (let i = 0; i < unique.length; i += 50) {
    const batch = unique.slice(i, i + 50);
    const url = `${WIKIDATA_API}?${new URLSearchParams({ action: "wbgetentities", ids: batch.join("|"), props, languages: "en|mul", sitefilter: "enwiki", format: "json" })}`;
    const got = (await wikimediaJson(fetcher, url)) as { entities?: Record<string, WikidataItem> } | null;
    for (const [id, e] of Object.entries(got?.entities ?? {})) if (!e.missing) out.set(id, { ...e, id });
  }
  return unique.map((id) => out.get(id)).filter((e): e is WikidataItem => Boolean(e));
}

/** The item a Wikipedia article is about, from its site ("enwiki") and title. */
export async function itemForArticle(fetcher: typeof fetch, site: string, title: string): Promise<string | null> {
  const url = `${WIKIDATA_API}?${new URLSearchParams({ action: "wbgetentities", sites: site, titles: title, props: "info", normalize: "1", format: "json" })}`;
  const got = (await wikimediaJson(fetcher, url)) as { entities?: Record<string, { id?: string; missing?: string }> } | null;
  return Object.values(got?.entities ?? {}).find((e) => !("missing" in e) && qid(e.id))?.id ?? null;
}

/** The first item carrying `property` = `value` (an IMDb id under P345, say), by the search index's statement filter. */
export async function itemByStatement(fetcher: typeof fetch, property: string, value: string): Promise<string | null> {
  const url = `${WIKIDATA_API}?${new URLSearchParams({ action: "query", list: "search", srsearch: `haswbstatement:${property}=${value}`, srlimit: "1", format: "json" })}`;
  const got = (await wikimediaJson(fetcher, url)) as { query?: { search?: { title: string }[] } } | null;
  return qid(got?.query?.search?.[0]?.title);
}

/**
 * Which of `classes` each item is an instance of, following `subclass of`
 * (P31/P279*), in one SPARQL query. An item reaching none is absent.
 */
export async function classesOf(fetcher: typeof fetch, items: string[], classes: string[]): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>();
  const its = items.filter((i) => qid(i));
  const cls = classes.filter((c) => qid(c));
  if (!its.length || !cls.length) return out;
  const query = `SELECT ?item ?class WHERE { VALUES ?item { ${its.map((i) => `wd:${i}`).join(" ")} } VALUES ?class { ${cls.map((c) => `wd:${c}`).join(" ")} } ?item wdt:P31/wdt:P279* ?class . }`;
  const got = (await wikimediaJson(fetcher, WIKIDATA_SPARQL, { method: "POST", body: new URLSearchParams({ query, format: "json" }), headers: { accept: "application/sparql-results+json", "content-type": "application/x-www-form-urlencoded" } })) as {
    results?: { bindings?: { item?: { value: string }; class?: { value: string } }[] };
  } | null;
  for (const b of got?.results?.bindings ?? []) {
    const item = b.item?.value.split("/").pop();
    const cls2 = b.class?.value.split("/").pop();
    if (!item || !cls2) continue;
    if (!out.has(item)) out.set(item, new Set());
    out.get(item)!.add(cls2);
  }
  return out;
}

/** The items English Wikipedia articles are about, fifty titles to a request: title (as asked) to item id. */
export async function itemsForArticles(fetcher: typeof fetch, titles: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(titles.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 50) {
    const batch = unique.slice(i, i + 50);
    const url = `${WIKIDATA_API}?${new URLSearchParams({ action: "wbgetentities", sites: "enwiki", titles: batch.join("|"), props: "sitelinks", sitefilter: "enwiki", normalize: "1", format: "json" })}`;
    const got = (await wikimediaJson(fetcher, url)) as { entities?: Record<string, { id?: string; missing?: string; sitelinks?: Record<string, { title: string }> }> } | null;
    const byTitle = new Map<string, string>();
    for (const e of Object.values(got?.entities ?? {})) if (!("missing" in e) && qid(e.id) && e.sitelinks?.enwiki) byTitle.set(articleKey(e.sitelinks.enwiki.title), e.id!);
    for (const t of batch) {
      const id = byTitle.get(articleKey(t));
      if (id) out.set(t, id);
    }
  }
  return out;
}

/** An article title as MediaWiki compares them: spaces for underscores, the first letter in capitals. */
export function articleKey(title: string): string {
  const t = title.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** The wikitext of an English article's section, found by `pick` among its sections; null when it has none. */
export async function articleSection(fetcher: typeof fetch, title: string, pick: (sections: { line: string; index: string }[]) => string | null): Promise<string | null> {
  const sections = (await wikimediaJson(fetcher, `${ENWIKI_API}?${new URLSearchParams({ action: "parse", page: title, prop: "sections", redirects: "1", format: "json" })}`)) as { parse?: { sections?: { line: string; index: string }[] } } | null;
  const index = pick(sections?.parse?.sections ?? []);
  if (!index) return null;
  const got = (await wikimediaJson(fetcher, `${ENWIKI_API}?${new URLSearchParams({ action: "parse", page: title, prop: "wikitext", section: index, redirects: "1", format: "json" })}`)) as { parse?: { wikitext?: { "*"?: string } } } | null;
  return got?.parse?.wikitext?.["*"] ?? null;
}

/** Items whose names match `q`, best first, from wbsearchentities. */
export async function searchItems(fetcher: typeof fetch, q: string, limit = 20): Promise<{ id: string; label: string; description: string | null }[]> {
  const url = `${WIKIDATA_API}?${new URLSearchParams({ action: "wbsearchentities", search: q, language: "en", uselang: "en", type: "item", limit: String(limit), format: "json" })}`;
  const got = (await wikimediaJson(fetcher, url)) as { search?: { id: string; label?: string; description?: string }[] } | null;
  return (got?.search ?? []).filter((s) => qid(s.id)).map((s) => ({ id: s.id, label: s.label ?? s.id, description: s.description ?? null }));
}

// Reading an item's statements.

/** An item's English name, else its default name for all languages (`mul`): Wikidata moves names spelled the same everywhere to `mul` (Meryl Streep, Q873, has no `en` label). */
export const label = (e: WikidataItem): string | null => e.labels?.en?.value ?? e.labels?.mul?.value ?? null;
export const description = (e: WikidataItem): string | null => e.descriptions?.en?.value ?? null;
export const enwikiTitle = (e: WikidataItem): string | null => e.sitelinks?.enwiki?.title ?? null;

/** Statements of a property, preferred first and deprecated left out. */
export function statements(e: WikidataItem, property: string): Statement[] {
  const all = (e.claims?.[property] ?? []).filter((s) => s.rank !== "deprecated");
  return [...all.filter((s) => s.rank === "preferred"), ...all.filter((s) => s.rank !== "preferred")];
}

const valueOf = (s: Statement): unknown => s.mainsnak.datavalue?.value;

/** The item ids a property points at, in statement order (unknown values left out). */
export function itemIds(e: WikidataItem, property: string): string[] {
  return (e.claims?.[property] ?? []).filter((s) => s.rank !== "deprecated").map((s) => (valueOf(s) as { id?: string } | undefined)?.id).filter((v): v is string => Boolean(qid(v)));
}

/** A property's first string value (an external id, a file name). */
export function stringValue(e: WikidataItem, property: string): string | null {
  for (const s of statements(e, property)) if (typeof valueOf(s) === "string") return valueOf(s) as string;
  return null;
}

/** A property's first date, at the precision Wikidata gives (a year, a month, or a day). */
export function dateValue(e: WikidataItem, property: string): string | null {
  for (const s of statements(e, property)) {
    const v = valueOf(s) as { time?: string; precision?: number } | undefined;
    const m = v?.time && /^\+?(-?\d{4,})-(\d\d)-(\d\d)/.exec(v.time);
    if (!m) continue;
    if ((v.precision ?? 11) >= 11) return `${m[1]}-${m[2]}-${m[3]}`;
    if (v.precision === 10) return `${m[1]}-${m[2]}`;
    return m[1]!;
  }
  return null;
}

/** A Commons file as its Special:FilePath URL, the form the image proxy sizes (P18). */
export function commonsUrl(file: string | null): string | null {
  return file ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replace(/ /g, "_"))}` : null;
}

/** A month, as the other Wikimedia reads are kept. */
const IMAGE_TTL_MS = 30 * 86_400_000;

/**
 * The freely licensed lead image of English Wikipedia articles, fifty titles
 * to a request: title (as asked) to its Special:FilePath URL. `pilicense=free`
 * keeps non-free (fair-use) images out; an article with none is absent. A
 * failed request gives nothing and is not cached.
 */
export async function enwikiImages(env: Env | null, fetcher: typeof fetch, titles: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(titles.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 50) {
    const batch = unique.slice(i, i + 50);
    const load = async (): Promise<Record<string, string | null> | null> => {
      const url = `${ENWIKI_API}?${new URLSearchParams({ action: "query", prop: "pageimages", piprop: "original|name", pilicense: "free", redirects: "1", titles: batch.join("|"), format: "json" })}`;
      const got = (await wikimediaJson(fetcher, url)) as { query?: { normalized?: { from: string; to: string }[]; redirects?: { from: string; to: string }[]; pages?: Record<string, { title?: string; pageimage?: string; original?: { source?: string } }> } } | null;
      if (!got?.query) return null;
      const files = new Map<string, string>();
      for (const p of Object.values(got.query.pages ?? {})) if (p.title && p.pageimage && p.original?.source) files.set(p.title, p.pageimage);
      const result: Record<string, string | null> = {};
      for (const t of batch) {
        let at = t;
        for (const m of [got.query.normalized ?? [], got.query.redirects ?? []]) at = m.find((x) => x.from === at)?.to ?? at;
        result[t] = files.get(at) ?? null;
      }
      return result;
    };
    const key = `pageimages/v1/${[...batch].sort().join("|")}`;
    const got = env ? await cached(env, "wikipedia-image", key, IMAGE_TTL_MS, load) : await load();
    for (const [t, file] of Object.entries(got ?? {})) {
      const url = commonsUrl(file);
      if (url) out.set(t, url);
    }
  }
  return out;
}

/** The English Wikipedia article URL for a title, the canonical page of a public person (plans/58). */
export const enwikiUrl = (title: string): string => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
