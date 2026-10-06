import type { Env } from "../../workers/env";
import { sha256Hex } from "../db/ids";
import { isInternalHost } from "../entities/preview";
import { canonicalLink, decodeEntities, jsonLdBlocks, metaTags, titleTag } from "../resolvers/html";
import { canonicalUrl } from "../resolvers/types";

// The page snapshot (plans/10, Fetching a URL): one fetch per URL, read by
// every resolver. Metadata only: the URLs, the title and description, the
// og:, twitter:, and product: fields, the JSON-LD blocks, and a ranked list
// of image URLs. No page text is kept, which is what makes it safe to cache
// for everyone. A page the client already has (the extension, the share
// sheet, an agent) arrives as a PageHint and fills what the Worker could
// not fetch; it is used for that request and never cached for others.

/** Declared, with a page that says who we are and why we fetch (plans/10). */
export const BOT_UA = "Mozilla/5.0 (compatible; MenagerieBot/1.0; +https://menagerie.fyi/bot)";
export const SNAPSHOT_DAYS = 30;
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 5000;
const MAX_IMAGES = 24;

export interface PageSnapshot {
  /** The URL as given, unstripped, for the Visit link. */
  url: string;
  /** After redirects. */
  final_url: string;
  /** rel=canonical or og:url when on the same site, else the final URL, canonicalized. */
  canonical_url: string;
  title: string | null;
  description: string | null;
  site_name: string | null;
  lang: string | null;
  favicon: string | null;
  /** og:, twitter:, product:, and article: fields. */
  meta: Record<string, string>;
  jsonld: unknown[];
  /** Absolute https image URLs, best first: og:image, twitter:image, JSON-LD image. */
  images: string[];
  status: number;
  content_type: string | null;
  fetched_at: string;
  source: "worker" | "page" | "both";
}

/** What a client that already has the page can send (plans/10, step 3). */
export interface PageHint {
  url?: string;
  title?: string;
  description?: string;
  site_name?: string;
  canonical_url?: string;
  og?: Record<string, string>;
  jsonld?: unknown[];
  image?: string;
}

const KEPT_META = /^(og|twitter|product|article|book|music|video|profile):/;

/** The registrable part of a host, near enough: the last two labels, three under a short second level (co.uk, com.au). */
export function siteOf(host: string): string {
  const parts = host.toLowerCase().replace(/^www\./, "").split(".");
  if (parts.length <= 2) return parts.join(".");
  const tld = parts[parts.length - 1]!;
  const sld = parts[parts.length - 2]!;
  return tld.length === 2 && sld.length <= 3 ? parts.slice(-3).join(".") : parts.slice(-2).join(".");
}

function absolute(href: string | null | undefined, base: string): string | null {
  if (!href) return null;
  try {
    const u = new URL(decodeEntities(href.trim()), base);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** A canonical claim counts only on the same site: a page may not name another site's URL as itself. */
function sameSiteCanonical(claim: string | null, finalUrl: string): string | null {
  const abs = absolute(claim, finalUrl);
  if (!abs) return null;
  return siteOf(new URL(abs).hostname) === siteOf(new URL(finalUrl).hostname) ? abs : null;
}

function imagesOf(meta: Map<string, string> | Record<string, string>, jsonld: unknown[], base: string): string[] {
  const get = (k: string) => (meta instanceof Map ? meta.get(k) : meta[k]);
  const out: string[] = [];
  const push = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(push);
    if (v && typeof v === "object") return push((v as { url?: unknown; contentUrl?: unknown }).url ?? (v as { contentUrl?: unknown }).contentUrl);
    if (typeof v !== "string") return;
    const abs = absolute(v, base);
    if (abs && !out.includes(abs) && !isInternalHost(new URL(abs).hostname)) out.push(abs);
  };
  for (const k of ["og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src"]) push(get(k));
  const visit = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(visit);
    if (!n || typeof n !== "object") return;
    const o = n as Record<string, unknown>;
    if (o.image) push(o.image);
    if (o.thumbnailUrl) push(o.thumbnailUrl);
    if (o["@graph"]) visit(o["@graph"]);
    if (o.mainEntity) visit(o.mainEntity);
  };
  visit(jsonld);
  return out.slice(0, MAX_IMAGES);
}

/** Parses a page's HTML into a snapshot, without a DOM. Pure, for tests and for every fetch. */
export function snapshotFromHtml(html: string, url: string, finalUrl = url, status = 200, contentType: string | null = "text/html"): PageSnapshot {
  const meta = metaTags(html);
  const jsonld = jsonLdBlocks(html);
  const canonical = sameSiteCanonical(canonicalLink(html), finalUrl) ?? sameSiteCanonical(meta.get("og:url") ?? null, finalUrl) ?? finalUrl;
  const kept: Record<string, string> = {};
  for (const [k, v] of meta) if (KEPT_META.test(k)) kept[k] = v;
  const lang = /<html[^>]*\slang\s*=\s*["']([^"']+)["']/i.exec(html)?.[1] ?? null;
  const icon = /<link\s+[^>]*rel\s*=\s*["'](?:shortcut )?icon["'][^>]*href\s*=\s*["']([^"']+)["']/i.exec(html)?.[1] ?? /<link\s+[^>]*href\s*=\s*["']([^"']+)["'][^>]*rel\s*=\s*["'](?:shortcut )?icon["']/i.exec(html)?.[1];
  return {
    url,
    final_url: finalUrl,
    canonical_url: canonicalUrl(canonical) ?? canonical,
    title: meta.get("og:title") ?? meta.get("twitter:title") ?? titleTag(html),
    description: meta.get("og:description") ?? meta.get("twitter:description") ?? meta.get("description") ?? null,
    site_name: meta.get("og:site_name") ?? null,
    lang,
    favicon: absolute(icon ?? "/favicon.ico", finalUrl),
    meta: kept,
    jsonld,
    images: imagesOf(meta, jsonld, finalUrl),
    status,
    content_type: contentType,
    fetched_at: new Date().toISOString(),
    source: "worker",
  };
}

/** A snapshot from what the client already had, for when the Worker could not fetch or need not. */
export function snapshotFromPage(page: PageHint, url: string): PageSnapshot {
  const og = page.og ?? {};
  const jsonld = (page.jsonld ?? []).flatMap((b) => {
    if (typeof b !== "string") return [b];
    try {
      return [JSON.parse(b) as unknown];
    } catch {
      return [];
    }
  });
  const base = page.url ?? url;
  const canonical = sameSiteCanonical(page.canonical_url ?? og["og:url"] ?? null, base) ?? base;
  const images = imagesOf({ ...og, ...(page.image ? { "og:image": og["og:image"] ?? page.image } : {}) }, jsonld, base);
  const meta: Record<string, string> = {};
  for (const [k, v] of Object.entries(og)) if (KEPT_META.test(k) && typeof v === "string") meta[k] = v;
  return {
    url,
    final_url: base,
    canonical_url: canonicalUrl(canonical) ?? canonical,
    title: page.title ?? og["og:title"] ?? null,
    description: page.description ?? og["og:description"] ?? null,
    site_name: page.site_name ?? og["og:site_name"] ?? null,
    lang: null,
    favicon: null,
    meta,
    jsonld,
    images,
    status: 200,
    content_type: "text/html",
    fetched_at: new Date().toISOString(),
    source: "page",
  };
}

/** The Worker's snapshot, with the page filling what it lacks: a bot wall leaves the Worker a title-less shell. */
export function mergeSnapshots(worker: PageSnapshot | null, page: PageSnapshot | null): PageSnapshot | null {
  if (!worker) return page;
  if (!page) return worker;
  const workerUseful = usable(worker) && Boolean(worker.title);
  const base = workerUseful ? worker : page;
  const other = workerUseful ? page : worker;
  return {
    ...base,
    canonical_url: workerUseful ? worker.canonical_url : page.canonical_url,
    title: base.title ?? other.title,
    description: base.description ?? other.description,
    site_name: base.site_name ?? other.site_name,
    meta: { ...other.meta, ...base.meta },
    jsonld: base.jsonld.length ? base.jsonld : other.jsonld,
    images: [...new Set([...base.images, ...other.images])].slice(0, MAX_IMAGES),
    source: "both",
  };
}

async function readCapped(res: Response, cap: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < cap) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader.cancel().catch(() => undefined);
  const all = new Uint8Array(Math.min(size, cap));
  let at = 0;
  for (const c of chunks) {
    const take = Math.min(c.byteLength, all.byteLength - at);
    all.set(c.subarray(0, take), at);
    at += take;
    if (at >= all.byteLength) break;
  }
  return new TextDecoder().decode(all);
}

/** Fetches with redirects followed by hand, so every hop passes the address guard. */
async function guardedFetch(url: string, fetcher: typeof fetch): Promise<{ res: Response; finalUrl: string } | null> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const u = new URL(current);
    if ((u.protocol !== "https:" && u.protocol !== "http:") || isInternalHost(u.hostname) || u.username || u.password) return null;
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetcher(current, { headers: { accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1", "user-agent": BOT_UA }, redirect: "manual", signal: ctl.signal });
    } finally {
      clearTimeout(t);
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      current = new URL(res.headers.get("location")!, current).toString();
      continue;
    }
    return { res, finalUrl: current };
  }
  return null;
}

/** Titles of pages that stand between a bot and the content: challenge screens, robot checks, generic shells. */
const WALLED = /^(just a moment|attention required|access denied|robot check|are you a (robot|human)|security check|captcha|one more step|please wait|verify you are human|amazon(\.com)?|page not found|404)\b/i;

/** Whether the Worker's snapshot is the page itself, not an error page or a wall in front of it. */
export function usable(snap: PageSnapshot | null): snap is PageSnapshot {
  return Boolean(snap && snap.status < 400 && !WALLED.test((snap.title ?? "").trim()));
}

/** A wall or an error is remembered for an hour, so a save does not hammer a site, and retried after. */
const WALL_MS = 3_600_000;

const cacheKey = async (url: string) => `cache/og/${await sha256Hex(canonicalUrl(url) ?? url)}`;

/** A cached snapshot younger than SNAPSHOT_DAYS, or null. */
export async function cachedSnapshot(env: Env, url: string): Promise<PageSnapshot | null> {
  const obj = await env.BYTES.get(await cacheKey(url));
  if (!obj) return null;
  try {
    const snap = (await obj.json()) as PageSnapshot;
    const age = Date.now() - new Date(snap.fetched_at).getTime();
    return age < (usable(snap) ? SNAPSHOT_DAYS * 86_400_000 : WALL_MS) ? snap : null;
  } catch {
    return null;
  }
}

/**
 * The Worker's snapshot of a URL: from the cache when fresh, else fetched,
 * parsed, and cached for everyone. Null when the address is refused or the
 * fetch fails outright; a refusal by the site (403, a bot wall) is cached
 * briefly as a status so the next add does not hammer it.
 */
export async function fetchSnapshot(env: Env, url: string, fetcher: typeof fetch = fetch, opts: { refresh?: boolean } = {}): Promise<PageSnapshot | null> {
  if (!opts.refresh) {
    const hit = await cachedSnapshot(env, url);
    if (hit) return hit;
  }
  let got: { res: Response; finalUrl: string } | null;
  try {
    got = await guardedFetch(url, fetcher);
  } catch {
    return null;
  }
  if (!got) return null;
  const { res, finalUrl } = got;
  const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase() || null;
  let snap: PageSnapshot;
  if (type && type.startsWith("image/") && type !== "image/svg+xml") {
    // A link straight to an image: the image is the thing to show.
    snap = { ...snapshotFromHtml("", url, finalUrl, res.status, type), title: null, images: [finalUrl] };
    await res.body?.cancel().catch(() => undefined);
  } else if (!type || type === "text/html" || type === "application/xhtml+xml") {
    snap = snapshotFromHtml(await readCapped(res, MAX_HTML_BYTES), url, finalUrl, res.status, type);
  } else {
    snap = { ...snapshotFromHtml("", url, finalUrl, res.status, type), title: null };
    await res.body?.cancel().catch(() => undefined);
  }
  await env.BYTES.put(await cacheKey(url), JSON.stringify(snap), { httpMetadata: { contentType: "application/json" } });
  return snap;
}

/** The aliases a page earns: its canonical URL and the URL as given, both canonicalized, and the final one. */
export function pageAliases(snap: PageSnapshot): string[] {
  return [...new Set([snap.canonical_url, canonicalUrl(snap.final_url), canonicalUrl(snap.url)].filter((u): u is string => Boolean(u)))];
}
