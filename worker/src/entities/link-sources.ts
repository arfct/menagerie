import type { Env } from "../../workers/env";
import { cidOf } from "../resolvers/google";

// Link sources (plans/56): the sites whose links an anchor keeps in a
// canonical form, as rows in D1 rather than code. A row says how to
// recognize a link (a host pattern, a path pattern, query parameters), how
// to write it canonically (a URL template filled from the named groups),
// which types of thing it may anchor, and how its preview is read and shown.
// A link no row recognizes is still kept, marked not canonical, and is
// upgraded when a row comes to recognize it (plans/56, "Upgrades"). Adding
// a site is an operator write to the table (/admin/link-sources), with no
// deploy. Only what a pattern can't say is code, named by the row: the
// Google Maps place id (`extract: "google-maps"`) and two readers.

/** One way a source's links look. Patterns are JavaScript regular expressions with named groups; templates take `{group}`. */
export interface LinkRule {
  /** Matched against the whole hostname, lowercased. */
  host?: string;
  /** Matched against the path, from the leading slash. */
  path?: string;
  /** Query parameters that must be present, each matched against its decoded value; their named groups join the path's. */
  query?: Record<string, string>;
  /** Regular-expression flags for `path` and `query` ("i" for case-insensitive). */
  flags?: string;
  /** A prewritten function that reads the groups from the whole URL instead of the patterns. */
  extract?: string;
  /** The canonical URL. */
  url: string;
  /** Groups lowercased before they fill the templates. */
  lower?: string[];
  /** An identifier the link names, joined to the thing's aliases when its type takes it: `imdb:{tt}`. */
  alias?: string;
  /** The source's own id for the thing, as Wikidata states it under the source's `wikidata_property` (plans/68): `{kgmid}`, `{kind}/{slug}`. */
  id?: string;
}

/** How a source's page is read into a preview. Every field is optional; without any, the page's link preview and JSON-LD rating are read. */
export interface LinkRead {
  /** A prewritten reader in place of the page: "wikipedia" (its REST summary) or "google-maps" (the place's remembered preview). */
  reader?: string;
  /** A pattern run on the preview's title, with `title` and `rating` groups, for a site that puts its rating there (IMDb). */
  title_rating?: string;
  /** The meta tag whose picture comes first (a Knowledge Graph page's poster is its `twitter:image`). */
  image_meta?: string;
  /** A title that means the page is not the thing (Google's plain search page): the read is dropped. */
  reject_title?: string;
}

export interface LinkSource {
  /** The anchor kind, lowercase: "yelp". "web" is reserved for links no source recognizes. */
  kind: string;
  /** The source's name, shown when its preview doesn't say. */
  site: string;
  rules: LinkRule[];
  /** The subtypes of thing this source may anchor ("Place"); null for any. */
  types: string[] | null;
  read: LinkRead;
  /** The top of the source's rating scale. */
  rating_scale: number;
  /** Where its description ranks for a thing's "About", lowest first; null when its words never describe the thing. */
  about_rank: number | null;
  /** Order sources are tried in, lowest first. */
  position: number;
  /** The Wikidata property whose value is the id a link names (its rule's `id`), so a link finds its item (plans/68, decision 2): P646 for Google's Knowledge Graph, P345 for IMDb. Null when Wikidata has none. */
  wikidata_property: string | null;
  /** A pattern with a `title` group that takes the thing's name out of the page's title ("That's Dancing! | Rotten Tomatoes"), for the title check on a join Wikidata can't make (plans/68, decision 11). Null to use the title as it is. */
  title_pattern: string | null;
}

export { SEED_SOURCES, WEB_ABOUT_RANK } from "./link-sources-seed";
import { SEED_SOURCES } from "./link-sources-seed";

/** The prewritten functions a rule may name: each reads named groups from the whole URL, or null. */
const EXTRACTORS: Record<string, (u: URL) => Record<string, string> | null> = {
  // A Maps link names its place by customer id in a dozen shapes, one of them a hex pair in the data blob (plans/38).
  "google-maps": (u) => {
    const cid = cidOf(u.toString());
    return cid ? { cid } : null;
  },
};

/** The prewritten readers a source may name; anchors.ts implements them. */
export const READERS = ["wikipedia", "google-maps"] as const;

interface CompiledRule {
  rule: LinkRule;
  host: RegExp | null;
  path: RegExp | null;
  query: [string, RegExp][];
}

interface Compiled {
  source: LinkSource;
  rules: CompiledRule[];
}

const compile = (s: LinkSource): Compiled => ({
  source: s,
  rules: s.rules.map((rule) => ({
    rule,
    host: rule.host ? new RegExp(rule.host) : null,
    path: rule.path ? new RegExp(rule.path, rule.flags) : null,
    query: Object.entries(rule.query ?? {}).map(([k, v]) => [k, new RegExp(v, rule.flags)] as [string, RegExp]),
  })),
});

/** How long a Worker keeps the table before reading it again. */
const TTL_MS = 60_000;

let current: Compiled[] = SEED_SOURCES.map(compile);
let byKind = new Map(current.map((c) => [c.source.kind, c.source]));
let loadedAt = 0;

interface SourceRow {
  kind: string;
  site: string;
  rules: string;
  types: string | null;
  read: string;
  rating_scale: number;
  about_rank: number | null;
  position: number;
  wikidata_property: string | null;
  title_pattern: string | null;
}

export function sourceFromRow(r: SourceRow): LinkSource {
  return {
    kind: r.kind,
    site: r.site,
    rules: JSON.parse(r.rules) as LinkRule[],
    types: r.types ? (JSON.parse(r.types) as string[]) : null,
    read: JSON.parse(r.read) as LinkRead,
    rating_scale: r.rating_scale,
    about_rank: r.about_rank,
    position: r.position,
    wikidata_property: r.wikidata_property ?? null,
    title_pattern: r.title_pattern ?? null,
  };
}

/** Every source as the table has it, in the order they are tried. */
export async function readSources(env: Env): Promise<LinkSource[]> {
  const rows = await env.DB.prepare("SELECT * FROM link_source ORDER BY position, kind").all<SourceRow>();
  return rows.results.map(sourceFromRow);
}

/**
 * Reads the table into this Worker's copy, at most once a minute unless
 * forced. A row that no longer compiles is skipped and logged; a failed
 * read keeps the copy it had.
 */
export async function loadSources(env: Env, opts: { force?: boolean } = {}): Promise<void> {
  if (!opts.force && Date.now() - loadedAt < TTL_MS) return;
  try {
    const list = await readSources(env);
    const next: Compiled[] = [];
    for (const s of list) {
      const problems = sourceProblems(s);
      if (problems.length) {
        console.warn("link source", s.kind, problems.join("; "));
        continue;
      }
      next.push(compile(s));
    }
    current = next;
    byKind = new Map(next.map((c) => [c.source.kind, c.source]));
    loadedAt = Date.now();
  } catch (err) {
    console.warn("link sources", (err as Error).message);
  }
}

/** The source of an anchor kind, or null for "web" and kinds no longer in the table. */
export const sourceOf = (kind: string): LinkSource | null => byKind.get(kind) ?? null;

export interface SourceMatch {
  source: LinkSource;
  url: string;
  alias?: string;
  /** The source's own id for the thing (the rule's `id`), to find its Wikidata item by the source's property. */
  id?: string;
}

const fill = (template: string, groups: Record<string, string>) => template.replace(/\{([a-z_][a-z0-9_]*)\}/gi, (_, name: string) => groups[name] ?? "");

function matchRule(c: CompiledRule, u: URL): Record<string, string> | null {
  if (c.rule.extract) return EXTRACTORS[c.rule.extract]?.(u) ?? null;
  const groups: Record<string, string> = {};
  const take = (re: RegExp | null, value: string) => {
    if (!re) return true;
    const m = re.exec(value);
    if (!m) return false;
    Object.assign(groups, m.groups ?? {});
    return true;
  };
  if (!take(c.host, u.hostname.toLowerCase())) return null;
  if (!take(c.path, u.pathname)) return null;
  for (const [name, re] of c.query) {
    const v = u.searchParams.get(name);
    if (v === null || !take(re, v)) return null;
  }
  for (const g of c.rule.lower ?? []) if (groups[g]) groups[g] = groups[g].toLowerCase();
  return groups;
}

/**
 * The source a link is from and the link in its canonical form, or null.
 * With a subtype, only sources that may anchor that type count.
 */
export function matchLink(raw: string, subtype?: string | null): SourceMatch | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  for (const c of current) {
    const types = c.source.types;
    if (subtype && types && !types.includes(subtype)) continue;
    for (const r of c.rules) {
      const groups = matchRule(r, u);
      if (!groups) continue;
      const url = fill(r.rule.url, groups);
      if (!/^https:\/\//.test(url) || url.length > 2048) continue;
      try {
        new URL(url);
      } catch {
        continue;
      }
      const id = r.rule.id ? fill(r.rule.id, groups) : "";
      return { source: c.source, url, ...(r.rule.alias ? { alias: fill(r.rule.alias, groups) } : {}), ...(id ? { id } : {}) };
    }
  }
  return null;
}

/** A pattern that could take time exponential in its input: a repeated group that itself repeats. */
const NESTED_REPEAT = /\((?:[^()\\]|\\.)*[+*}](?:[^()\\]|\\.)*\)\s*(?:[+*]|\{\d+,\d*\})/;

function patternProblem(name: string, p: unknown, flags?: string): string | null {
  if (typeof p !== "string" || !p) return `${name} is a non-empty string`;
  if (p.length > 300) return `${name} is longer than 300 characters`;
  if (NESTED_REPEAT.test(p)) return `${name} repeats a group that repeats`;
  try {
    new RegExp(p, flags);
  } catch (err) {
    return `${name} doesn't compile: ${(err as Error).message}`;
  }
  return null;
}

/** What is wrong with a source as written, or nothing. The admin route refuses a source with any problem. */
export function sourceProblems(s: LinkSource): string[] {
  const out: string[] = [];
  if (typeof s.kind !== "string" || !/^[a-z][a-z0-9-]{0,39}$/.test(s.kind) || s.kind === "web") out.push("kind is lowercase letters, digits, and hyphens, and not \"web\"");
  if (typeof s.site !== "string" || !s.site.trim() || s.site.length > 100) out.push("site is 1 to 100 characters");
  if (!Array.isArray(s.rules) || s.rules.length === 0 || s.rules.length > 10) out.push("rules is a list of 1 to 10 rules");
  for (const [i, r] of (Array.isArray(s.rules) ? s.rules : []).entries()) {
    const at = `rules[${i}]`;
    if (!r || typeof r !== "object") {
      out.push(`${at} is an object`);
      continue;
    }
    if (r.flags !== undefined && !/^[imsu]{0,4}$/.test(r.flags)) out.push(`${at}.flags is some of i, m, s, u`);
    if (r.extract !== undefined) {
      if (!(r.extract in EXTRACTORS)) out.push(`${at}.extract is one of ${Object.keys(EXTRACTORS).join(", ")}`);
    } else if (!r.host) out.push(`${at} needs a host pattern or an extract`);
    const groups = new Set<string>(r.extract === "google-maps" ? ["cid"] : []);
    for (const [name, p, flags] of [["host", r.host, undefined], ["path", r.path, r.flags], ...Object.entries(r.query ?? {}).map(([k, v]) => [`query.${k}`, v, r.flags])] as [string, string | undefined, string | undefined][]) {
      if (p === undefined) continue;
      const problem = patternProblem(`${at}.${name}`, p, flags);
      if (problem) out.push(problem);
      else for (const m of p.matchAll(/\(\?<([a-zA-Z_][a-zA-Z0-9_]*)>/g)) groups.add(m[1]!);
    }
    if (typeof r.url !== "string" || !/^https:\/\//.test(r.url)) out.push(`${at}.url is an https template`);
    if (r.id !== undefined && (typeof r.id !== "string" || !r.id || r.id.length > 200)) out.push(`${at}.id is a template of 1 to 200 characters`);
    for (const t of [r.url, r.alias, r.id].filter((x): x is string => typeof x === "string")) {
      for (const m of t.matchAll(/\{([a-z_][a-z0-9_]*)\}/gi)) if (!groups.has(m[1]!)) out.push(`${at} names {${m[1]}}, which no pattern captures`);
    }
  }
  if (s.types !== null && (!Array.isArray(s.types) || s.types.some((t) => typeof t !== "string" || !t))) out.push("types is a list of subtypes, or null for any");
  const read = s.read ?? {};
  if (typeof read !== "object") out.push("read is an object");
  if (read.reader !== undefined && !(READERS as readonly string[]).includes(read.reader)) out.push(`read.reader is one of ${READERS.join(", ")}`);
  for (const k of ["title_rating", "reject_title"] as const) {
    if (read[k] === undefined) continue;
    const problem = patternProblem(`read.${k}`, read[k]);
    if (problem) out.push(problem);
  }
  if (read.image_meta !== undefined && (typeof read.image_meta !== "string" || !/^[a-z:_.-]{1,60}$/i.test(read.image_meta))) out.push("read.image_meta is a meta property name");
  if (!Number.isInteger(s.rating_scale) || s.rating_scale < 1 || s.rating_scale > 10) out.push("rating_scale is 1 to 10");
  if (s.about_rank !== null && !Number.isInteger(s.about_rank)) out.push("about_rank is an integer or null");
  if (!Number.isInteger(s.position)) out.push("position is an integer");
  if (s.wikidata_property != null && (typeof s.wikidata_property !== "string" || !/^P[1-9]\d{0,8}$/.test(s.wikidata_property))) out.push("wikidata_property is a property id, P646, or null");
  if (s.wikidata_property != null && !(Array.isArray(s.rules) && s.rules.some((r) => r && typeof r.id === "string"))) out.push("wikidata_property needs a rule with an id");
  if (s.title_pattern != null) {
    const problem = patternProblem("title_pattern", s.title_pattern);
    if (problem) out.push(problem);
    else if (!/\(\?<title>/.test(s.title_pattern)) out.push("title_pattern has a title group");
  }
  return out;
}

/** Writes a source to the table and reloads this Worker's copy. Other Workers pick it up within a minute. */
export async function putSource(env: Env, s: LinkSource): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO link_source (kind, site, rules, types, read, rating_scale, about_rank, position, wikidata_property, title_pattern, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (kind) DO UPDATE SET site = excluded.site, rules = excluded.rules, types = excluded.types, read = excluded.read,
       rating_scale = excluded.rating_scale, about_rank = excluded.about_rank, position = excluded.position,
       wikidata_property = excluded.wikidata_property, title_pattern = excluded.title_pattern, updated_at = excluded.updated_at`,
  )
    .bind(s.kind, s.site, JSON.stringify(s.rules), s.types ? JSON.stringify(s.types) : null, JSON.stringify(s.read ?? {}), s.rating_scale, s.about_rank, s.position, s.wikidata_property ?? null, s.title_pattern ?? null, new Date().toISOString())
    .run();
  await loadSources(env, { force: true });
}

export async function deleteSource(env: Env, kind: string): Promise<boolean> {
  const res = await env.DB.prepare("DELETE FROM link_source WHERE kind = ?").bind(kind).run();
  await loadSources(env, { force: true });
  return Boolean(res.meta.changes);
}

/** For tests: forget the table so the next load reads it. */
export function resetSources(): void {
  current = SEED_SOURCES.map(compile);
  byKind = new Map(current.map((c) => [c.source.kind, c.source]));
  loadedAt = 0;
}
