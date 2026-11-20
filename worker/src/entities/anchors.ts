import type { Env } from "../../workers/env";
import { sizedImage } from "@menagerie/spec/catalog";
import { fetchSnapshot, type PageSnapshot } from "../pages/snapshot";
import { cidOf, expandGoogleLink, isGoogleShortLink } from "../resolvers/google";
import { stripTags } from "../resolvers/html";
import { nowIso } from "../db/ids";
import { googleComposite } from "../images/collage";
import { applyCanonicalPage, canonicalPage, recallMapsPreview } from "./page";
import type { EntityRow } from "./store";
import { loadSources, matchLink, sourceOf, WEB_ABOUT_RANK } from "./link-sources";
import { isPublicRecord } from "./access";
import { marksFor, statusOf } from "../marks/store";
import type { Viewer } from "../auth/viewer";

// Anchors (plans/50): the links that define a thing and supply its data, a
// Knowledge Graph page for a film, a Maps or Yelp page for a place, a
// Wikipedia article, the thing's own page. Each keeps what its link
// preview said when it was last read, and the thing's page shows each the
// way iOS shows a link preview, so the picture and the words read as the
// source's, linked to the source. An anchor is not identity: a link someone
// adds never becomes an alias, so it cannot change what a shared record
// answers to (plans/50; #228). A Knowledge Graph id is kept only inside its URL, never as an
// identifier of its own.

/** A link_source kind (plans/56), or "web" for a thing's own page and for links no source recognizes. */
export type AnchorKind = string;

export interface AnchorSource {
  kind: AnchorKind;
  /** The canonical link: what is stored, shown, and opened. */
  url: string;
  /** The source's name, for a preview that doesn't say. */
  site: string;
  /** The catalog identifier the link names, when its type declares one: `imdb:tt…`, `olwork:OL…W`. */
  alias?: string;
  /** False for a link someone added that no source recognizes (plans/56): kept as given, shown marked, and upgraded when a source comes to recognize it. */
  canonical?: false;
}

/** A preview older than this is read again when the thing is stored or added again. */
export const ANCHOR_STALE_MS = 7 * 86_400_000;

/**
 * The known source a link is, in its canonical form, or null. The sources
 * are link_source's rows (plans/56), as this Worker last read them; with a
 * subtype, only sources that may anchor that type count. Google's short
 * links need expanding first (canonicalAnchor).
 */
export function anchorSource(raw: string, subtype?: string | null): AnchorSource | null {
  const m = matchLink(raw, subtype);
  return m ? { kind: m.source.kind, url: m.url, site: m.source.site, ...(m.alias ? { alias: m.alias } : {}) } : null;
}

/**
 * A link no source recognizes, kept as given (plans/56): https, without its
 * fragment, named by its host. Null for anything but a web link.
 */
export function looseAnchor(raw: string): AnchorSource | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  u.protocol = "https:";
  u.hash = "";
  const url = u.toString();
  return url.length <= 2048 ? { kind: "web", url, site: u.hostname.toLowerCase().replace(/^www\./, ""), canonical: false } : null;
}

/** A link as a known source, Google's short links expanded from their redirects first. */
export async function canonicalAnchor(raw: string, subtype?: string | null, fetcher: typeof fetch = fetch): Promise<AnchorSource | null> {
  const direct = anchorSource(raw, subtype);
  if (direct) return direct;
  if (!isGoogleShortLink(raw)) return null;
  const long = await expandGoogleLink(raw, fetcher);
  return long ? anchorSource(long, subtype) : null;
}

/** The anchors a thing's own data names: its canonical page (plans/38), then any alias that is a known source. */
export function anchorsFromData(row: Pick<EntityRow, "media_type" | "subtype" | "body" | "title">, aliases: string[]): AnchorSource[] {
  const out: AnchorSource[] = [];
  const seen = new Set<string>();
  const add = (s: AnchorSource | null) => {
    if (s && !seen.has(s.url)) {
      seen.add(s.url);
      out.push(s);
    }
  };
  const page = canonicalPage(row, aliases);
  if (page) add(page.cid ? { kind: "google-maps", url: page.url, site: "Google Maps" } : (anchorSource(page.url, row.subtype) ?? { kind: "web", url: page.url, site: page.site ?? new URL(page.url).hostname.replace(/^www\./, "") }));
  const body = bodyOf(row);
  // Links the thing's own data names (schema.org sameAs), as known sources.
  for (const s of [body?.sameAs].flat()) if (typeof s === "string") add(anchorSource(s, row.subtype));
  for (const a of aliases) if (/^https?:\/\//i.test(a)) add(anchorSource(a, row.subtype));
  // The thing's own website, last: a place's or a product's page, with its own picture and words (plans/55).
  if (row.subtype !== "WebPage" && typeof body?.url === "string") add(ownSite(body.url, row.subtype));
  return out;
}

function bodyOf(row: Pick<EntityRow, "media_type" | "body">): Record<string, unknown> | null {
  if (!row.body || !/json/.test(row.media_type)) return null;
  try {
    const b = JSON.parse(row.body) as unknown;
    return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** A thing's own website as a web anchor, asked for over https (the table keeps https links only); a known source keeps its own kind. */
export function ownSite(raw: string, subtype?: string | null): AnchorSource | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const known = anchorSource(u.toString(), subtype);
  if (known) return known;
  u.protocol = "https:";
  u.hash = "";
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  // Social and link-in-bio pages say little about the thing; Maps and search pages are covered above.
  if (/(^|\.)(facebook|instagram|google|goo|linktr|x|twitter|tiktok)\.(com|gl|ee)$/.test(host)) return null;
  const url = u.toString();
  return url.length <= 2048 ? { kind: "web", url, site: host } : null;
}

/** Whether a save with these aliases has anchors to keep, so a thing with none costs nothing behind the response. */
export function hasAnchors(row: Pick<EntityRow, "media_type" | "subtype" | "body" | "title">, aliases: string[]): boolean {
  return anchorsFromData(row, aliases).length > 0;
}

export interface AnchorRow {
  entity_id: string;
  url: string;
  kind: AnchorKind;
  position: number;
  site_name: string | null;
  title: string | null;
  description: string | null;
  image_src: string | null;
  rating: number | null;
  rating_count: number | null;
  fetched_at: string | null;
  added_by: string | null;
  created_at: string;
  image_width: number | null;
  image_height: number | null;
  /** 0 for a link no source recognized when it was added (plans/56). */
  canonical: number;
  /** The picture's ThumbHash (plans/64), kept for the primary link with a picture; '' when the picture gave none. */
  image_hash: string | null;
  /** 1 when the link joined the thing after its title matched (plans/69, decision 11); null otherwise. */
  title_checked?: number | null;
}

export async function anchorsOf(env: Env, entityId: string): Promise<AnchorRow[]> {
  const rows = await env.DB.prepare("SELECT * FROM entity_anchor WHERE entity_id = ? ORDER BY position, created_at").bind(entityId).all<AnchorRow>();
  return rows.results;
}

/**
 * The picture's shape, so it shows whole: a Google composite's own size and
 * matrix from its URL (the page's width tags describe another picture),
 * else what the source stated.
 */
export function imageShape(a: Pick<AnchorRow, "image_src" | "image_width" | "image_height">): { image_width: number | null; image_height: number | null; image_grid: { rows: number; cols: number } | null } {
  const composite = googleComposite(a.image_src);
  if (composite?.width && composite.height) return { image_width: composite.width, image_height: composite.height, image_grid: composite.grid };
  return { image_width: a.image_width, image_height: a.image_height, image_grid: composite?.grid ?? null };
}

/** A site's icon at 64 px from Google's favicon service, which serves a small PNG for any host (a plain globe, with a 404, when it has none). */
export function faviconFor(domain: string): string | null {
  return domain ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64` : null;
}

/** An anchor as the API shows it: the link, its source, what its preview said, and whether the viewer may take it off. */
export function serializeAnchor(a: AnchorRow, viewerId: string | null) {
  let domain = "";
  try {
    domain = new URL(a.url).hostname.replace(/^www\./, "");
  } catch {
    /* a stored URL always parses */
  }
  return {
    url: a.url,
    kind: a.kind,
    domain,
    site_name: a.site_name,
    title: a.title,
    description: a.description,
    image_url: a.image_src ? sizedImage(a.image_src, 640) : null,
    ...imageShape(a),
    image_hash: a.image_hash && a.image_hash !== "~" ? a.image_hash : null,
    rating: a.rating,
    rating_count: a.rating_count,
    read_at: a.fetched_at,
    removable: Boolean(viewerId && a.added_by === viewerId),
    favicon_url: faviconFor(domain),
    canonical: a.canonical !== 0,
    rating_scale: sourceOf(a.kind)?.rating_scale ?? 5,
    about_rank: a.kind === "web" ? WEB_ABOUT_RANK : (sourceOf(a.kind)?.about_rank ?? null),
  };
}

/** Keeps an anchor for a thing, after the ones it has unless a position is given; an existing one stays as it is. `titleChecked` records a join by title (plans/69, decision 11). */
export async function putAnchor(env: Env, entityId: string, src: AnchorSource, opts: { addedBy?: string | null; position?: number; titleChecked?: 0 | 1 | null } = {}): Promise<void> {
  await env.DB.prepare(
    `INSERT OR IGNORE INTO entity_anchor (entity_id, url, kind, position, site_name, added_by, created_at, canonical, title_checked)
     VALUES (?1, ?2, ?3, coalesce(?4, (SELECT coalesce(max(position) + 1, 0) FROM entity_anchor WHERE entity_id = ?1)), ?5, ?6, ?7, ?8, ?9)`,
  )
    .bind(entityId, src.url, src.kind, opts.position ?? null, src.site.slice(0, 100), opts.addedBy ?? null, nowIso(), src.canonical === false ? 0 : 1, opts.titleChecked ?? null)
    .run();
}

/** Google's plain search page, which is what a Knowledge Graph link shows anyone but a link-preview request, or when Google can't place the id: not a preview of the thing. */
export const isGoogleSearchTitle = (title: string | null | undefined) => Boolean(title && /(^|\s-\s)Google Search$/.test(title.trim()));

const clip = (s: string | null | undefined, n: number) => {
  const t = stripTags(s ?? "").trim();
  return t ? t.slice(0, n) : null;
};

/** IMDb puts its rating in the title it gives link previews: "The Shawshank Redemption (1994) ⭐ 9.3 | Drama". */
export function imdbTitle(title: string | null): { title: string | null; rating: number | null } {
  return titleRating(title, sourceOf("imdb")?.read.title_rating ?? null);
}

/** A rating a source puts in its preview's title, read with the source's pattern (plans/56: `read.title_rating`, with `title` and `rating` groups). */
export function titleRating(title: string | null, pattern: string | null): { title: string | null; rating: number | null } {
  if (!title || !pattern) return { title, rating: null };
  const m = new RegExp(pattern).exec(title);
  if (!m?.groups) return { title, rating: null };
  const rating = Number(m.groups.rating);
  return { title: m.groups.title?.trim() || title, rating: Number.isFinite(rating) && rating >= 0 && rating <= 10 ? rating : null };
}

/** Wikipedia's REST summary for an article: the lead's first lines, a picture, and the title without " - Wikipedia". */
export function wikipediaSummaryUrl(url: string): string | null {
  const m = /^https:\/\/([a-z-]+)\.wikipedia\.org\/wiki\/([^?#]+)$/.exec(url);
  return m ? `https://${m[1]}.wikipedia.org/api/rest_v1/page/summary/${m[2]}` : null;
}

export function previewFromWikipedia(j: unknown): { title: string | null; description: string | null; image_src: string | null; image_width: number | null; image_height: number | null } | null {
  if (!j || typeof j !== "object") return null;
  const o = j as { title?: string; extract?: string; description?: string; originalimage?: { source?: string; width?: number; height?: number }; thumbnail?: { source?: string; width?: number; height?: number } };
  if (!o.title && !o.extract) return null;
  const img = o.thumbnail?.source && /^https:\/\//.test(o.thumbnail.source) ? o.thumbnail : o.originalimage?.source && /^https:\/\//.test(o.originalimage.source) ? o.originalimage : null;
  return { title: clip(o.title, 300), description: clip(o.extract ?? o.description, 1000), image_src: img?.source ?? null, image_width: img?.width ?? null, image_height: img?.height ?? null };
}

/** What a page's link preview says, for an anchor: the picture its source names first (a Knowledge Graph page's poster-shaped twitter:image, as iOS would pick it), then the page's own. */
export function previewFromSnapshot(src: Pick<AnchorSource, "kind" | "site">, snap: PageSnapshot): { site_name: string | null; title: string | null; description: string | null; image_src: string | null; image_width: number | null; image_height: number | null; rating: number | null; rating_count: number | null } {
  const first = sourceOf(src.kind)?.read.image_meta;
  const poster = first ? (snap.meta[first] ?? null) : null;
  const image = [poster, ...snap.images].find((x): x is string => typeof x === "string" && /^https:\/\//i.test(x) && x.length <= 4096) ?? null;
  // Google calls itself www.google.com; the source's own name reads better.
  const site = src.kind === "web" ? (clip(snap.site_name, 100) ?? src.site) : src.site;
  // The stated size of whichever tag named the picture; a Google composite's own URL overrides it when shown (imageShape).
  const tag = image && first && image === snap.meta[first] ? first : image && image === snap.meta["twitter:image"] ? "twitter:image" : "og:image";
  const size = (k: string) => {
    const n = Number(snap.meta[`${tag}:${k}`]);
    return Number.isInteger(n) && n > 0 && n < 100_000 ? n : null;
  };
  return { site_name: site, title: clip(snap.title, 300), description: clip(snap.description, 1000), image_src: image, image_width: size("width"), image_height: size("height"), ...ratingOf(snap.jsonld) };
}

/** A rating the page states in its JSON-LD (Yelp's aggregateRating), on the page's own scale. */
export function ratingOf(jsonld: unknown[]): { rating: number | null; rating_count: number | null } {
  const seen = new Set<unknown>();
  const visit = (node: unknown): { rating: number | null; rating_count: number | null } | null => {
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
    const agg = o.aggregateRating as Record<string, unknown> | undefined;
    if (agg && typeof agg === "object") {
      const value = Number(agg.ratingValue);
      const count = Number(agg.reviewCount ?? agg.ratingCount);
      if (Number.isFinite(value) && value >= 0 && value <= 10) return { rating: Math.round(value * 10) / 10, rating_count: Number.isInteger(count) && count >= 0 ? count : null };
    }
    for (const v of Object.values(o)) {
      const r = typeof v === "object" ? visit(v) : null;
      if (r) return r;
    }
    return null;
  };
  return visit(jsonld) ?? { rating: null, rating_count: null };
}

/**
 * Reads an anchor's link preview and keeps it. A Maps page is read the way
 * plans/38 reads it, through the place's remembered preview; any other
 * page through the page fetcher (plans/39), which sends Google's pages and
 * any page that walls off the Worker to the fetcher on Netlify.
 */
export async function readAnchor(env: Env, entityId: string, src: AnchorSource, fetcher: typeof fetch = fetch, opts: { refresh?: boolean } = {}): Promise<boolean> {
  let preview: { site_name: string | null; title: string | null; description: string | null; image_src: string | null; image_width?: number | null; image_height?: number | null; rating?: number | null; rating_count?: number | null; read_at: string } | null = null;
  // How the source says its page is read (plans/56): a prewritten reader, or the page's link preview with the source's patterns.
  const read = sourceOf(src.kind)?.read ?? {};
  if (read.reader === "google-maps") {
    const cid = cidOf(src.url);
    const kept = cid ? await recallMapsPreview(env, cid) : null;
    if (kept) {
      const p = kept.preview;
      preview = {
        site_name: src.site,
        title: clip(p.name, 300),
        description: clip([p.category, p.address].filter(Boolean).join(" · "), 1000),
        image_src: p.image && /^https:\/\//i.test(p.image) ? p.image : null,
        rating: p.rating ?? null,
        rating_count: p.ratingCount ?? null,
        read_at: kept.read_at,
      };
    }
  } else if (read.reader === "wikipedia" && wikipediaSummaryUrl(src.url)) {
    // Wikipedia gives link previews no description; its REST summary has the lead's first lines and answers the Worker.
    const res = await fetcher(wikipediaSummaryUrl(src.url)!, { headers: { accept: "application/json", "user-agent": "Menagerie/1.0 (https://menagerie.fyi; link previews)" }, signal: AbortSignal.timeout(8000) }).catch(() => null);
    const p = res?.ok ? previewFromWikipedia(await res.json().catch(() => null)) : null;
    if (p) preview = { site_name: src.site, ...p, read_at: nowIso() };
  } else {
    const snap = await fetchSnapshot(env, src.url, fetcher, { refresh: opts.refresh });
    // A title the source says isn't the thing (Google's plain search page) lends nothing.
    const rejected = Boolean(read.reject_title && snap?.title && new RegExp(read.reject_title).test(snap.title.trim()));
    if (snap && !rejected && (snap.status ?? 200) < 400 && (snap.title || snap.description || snap.images.length)) {
      const p = previewFromSnapshot(src, snap);
      if (read.title_rating) Object.assign(p, titleRating(p.title, read.title_rating));
      preview = { ...p, read_at: snap.fetched_at ?? nowIso() };
    }
  }
  if (!preview) return false;
  await env.DB.prepare(
    `UPDATE entity_anchor SET site_name = coalesce(?, site_name), title = ?, description = ?, image_src = coalesce(?, image_src),
       image_hash = CASE WHEN ? IS NOT NULL AND (? IS NOT image_src OR image_hash = '') THEN NULL ELSE image_hash END,
       image_width = CASE WHEN ? IS NOT NULL THEN ? ELSE image_width END, image_height = CASE WHEN ? IS NOT NULL THEN ? ELSE image_height END,
       rating = coalesce(?, rating), rating_count = coalesce(?, rating_count), fetched_at = ? WHERE entity_id = ? AND url = ?`,
  )
    .bind(preview.site_name, preview.title, preview.description, preview.image_src, preview.image_src, preview.image_src, preview.image_src, preview.image_width ?? null, preview.image_src, preview.image_height ?? null, preview.rating ?? null, preview.rating_count ?? null, preview.read_at, entityId, src.url)
    .run();
  return true;
}

const stale = (a: Pick<AnchorRow, "fetched_at">) => !a.fetched_at || Date.now() - new Date(a.fetched_at).getTime() >= ANCHOR_STALE_MS;

/**
 * Upgrades a link no source recognized when it was added (plans/56) once one
 * does: the link as kept, or, given its page, where the page says it lives
 * (after redirects, and its rel=canonical). The row takes the canonical URL,
 * the source's kind, and is read again; it is dropped when the thing already
 * has that link, and left as it is when another thing does. The identifier
 * the link names does not join the thing's aliases: a link someone added is
 * not identity (#228). Returns the canonical URL, or null when nothing
 * changed.
 */
export async function upgradeAnchor(env: Env, row: Pick<EntityRow, "id" | "media_type" | "subtype" | "scope">, a: Pick<AnchorRow, "url" | "canonical">, snap: Pick<PageSnapshot, "final_url" | "canonical_url"> | null = null): Promise<string | null> {
  if (a.canonical !== 0) return null;
  let m: AnchorSource | null = null;
  for (const candidate of [a.url, snap?.final_url, snap?.canonical_url]) {
    if (candidate && (m = anchorSource(candidate, row.subtype))) break;
  }
  if (!m) return null;
  const elsewhere = await env.DB.prepare("SELECT 1 AS x FROM entity_anchor WHERE url = ? AND entity_id <> ? AND canonical = 1 LIMIT 1").bind(m.url, row.id).first();
  if (elsewhere) return null;
  const have = m.url !== a.url && (await env.DB.prepare("SELECT 1 AS x FROM entity_anchor WHERE entity_id = ? AND url = ?").bind(row.id, m.url).first());
  // An item whose picture is this link's keeps it under the link's new address (plans/65).
  if (m.url !== a.url)
    await env.DB.prepare("UPDATE relation SET attrs = json_set(attrs, '$.link', ?) WHERE kind = 'member' AND to_id = ? AND json_extract(attrs, '$.link') = ?").bind(m.url, row.id, a.url).run();
  if (have) {
    await env.DB.prepare("DELETE FROM entity_anchor WHERE entity_id = ? AND url = ?").bind(row.id, a.url).run();
  } else {
    // What the loose link's page said is the page's; the source's own read replaces it.
    await env.DB.prepare(
      `UPDATE entity_anchor SET url = ?, kind = ?, canonical = 1, site_name = ?, title = NULL, description = NULL, image_src = NULL, image_width = NULL,
         image_height = NULL, rating = NULL, rating_count = NULL, fetched_at = NULL WHERE entity_id = ? AND url = ?`,
    )
      .bind(m.url, m.kind, m.site.slice(0, 100), row.id, a.url)
      .run();
  }
  return m.url;
}

/**
 * Brings a stored thing's anchors up to date (plans/50): its canonical page
 * first (plans/38), then every anchor its data names is kept, a link no
 * source recognized is upgraded if one now does (plans/56), and any whose
 * preview is missing or a week old is read again. The primary link with a
 * picture that loads gives the thing its picture and blurred thumbnail
 * (pictureFromLinks, plans/64).
 */
export async function syncAnchors(env: Env, row: EntityRow, aliases: string[], fetcher: typeof fetch = fetch): Promise<void> {
  await loadSources(env);
  if (canonicalPage(row, aliases)) await applyCanonicalPage(env, row, null, fetcher, aliases);
  const named = anchorsFromData(row, aliases);
  for (const src of named) await putAnchor(env, row.id, src);
  const kept = await anchorsOf(env, row.id);
  for (const a of kept) {
    if (a.canonical === 0) {
      // By the sources as they are now; then, when it's due a read anyway, by where its page says it lives.
      let url = await upgradeAnchor(env, row, a);
      if (!url && stale(a)) url = await upgradeAnchor(env, row, a, await fetchSnapshot(env, a.url, fetcher).catch(() => null));
      const src = url ? anchorSource(url, row.subtype) : null;
      if (src) {
        await readAnchor(env, row.id, src, fetcher).catch((err) => console.warn("anchor", url, (err as Error).message));
        continue;
      }
    }
    if (!stale(a)) continue;
    const src = anchorSource(a.url) ?? { kind: a.kind, url: a.url, site: a.site_name ?? "" };
    await readAnchor(env, row.id, { ...src, kind: a.kind, url: a.url }, fetcher).catch((err) => console.warn("anchor", a.url, (err as Error).message));
  }
  await pictureFromLinks(env, row, await anchorsOf(env, row.id), fetcher);
}

/** The links whose pictures a thing may take, in order: recognized links (plans/56), first position first, each with a picture not already found dead. */
export const pictureCandidates = <T extends Pick<AnchorRow, "image_src" | "image_hash" | "canonical">>(kept: T[]): T[] => kept.filter((a) => a.image_src && a.canonical !== 0 && a.image_hash !== "");

/** Whether a thing's picture lags its links (plans/64): a link has a picture to try, and the thing has none or that link's picture was never hashed. */
export function pictureBehind(row: Pick<EntityRow, "media_type" | "preview_src" | "preview_key">, kept: Pick<AnchorRow, "image_src" | "image_hash" | "canonical">[]): boolean {
  const first = pictureCandidates(kept)[0];
  if (!first) return false;
  return first.image_hash == null || (!row.media_type.startsWith("image/") && !row.preview_src && !row.preview_key);
}

/** An anchor's image_hash for a picture that fetched but can't be decoded into a hash (an AVIF): it shows, with no blur. Not base64, so never a hash. */
const UNHASHED = "~";

/**
 * Gives a thing the picture of its primary link with one (plans/64): the
 * links are tried in position order, recognized ones only, and the first
 * picture that fetches and hashes is kept. Its blurred thumbnail goes on
 * the link, so the link's card paints before the picture arrives or if it
 * fails, and the picture is offered as the thing's at the page rank
 * (plans/50), which a picture in the thing's own data still outranks. A
 * picture that won't fetch is marked ('') and the next link is tried, so
 * one dead image doesn't leave the thing blank while another link has one;
 * the mark is cleared when the link is read again. A picture that fetches
 * but won't hash is kept only when no later link's does.
 */
export async function pictureFromLinks(env: Env, row: Pick<EntityRow, "id">, kept: AnchorRow[], fetcher: typeof fetch = fetch): Promise<void> {
  const { fetchAndHash, offerPicture } = await import("./preview");
  const candidates = pictureCandidates(kept);
  // Tests and local runs without outbound fetches keep the first picture, unhashed.
  if (env.PREVIEW_FETCH === "0") {
    if (candidates[0]) await offerPicture(env, row, candidates[0].image_src!, "page", fetcher);
    return;
  }
  let fallback: AnchorRow | null = null;
  for (const a of candidates) {
    let hash = a.image_hash;
    if (hash == null) {
      const hashed = await fetchAndHash(a.image_src!, fetcher);
      hash = hashed ? (hashed.hash ?? UNHASHED) : "";
      await env.DB.prepare("UPDATE entity_anchor SET image_hash = ? WHERE entity_id = ? AND url = ? AND image_src IS ?").bind(hash, row.id, a.url, a.image_src).run();
      if (hashed?.hash) {
        await offerPicture(env, row, a.image_src!, "page", fetcher, hashed);
        return;
      }
    } else if (hash !== UNHASHED) {
      await offerPicture(env, row, a.image_src!, "page", fetcher);
      return;
    }
    if (hash === UNHASHED) fallback ??= a;
  }
  if (fallback) await offerPicture(env, row, fallback.image_src!, "page", fetcher);
}

/** Whether a thing's anchors lag its data: a link its data names isn't kept, a kept one was never read or is a week old, or a source now recognizes a link none did (plans/56). */
export function anchorsBehind(row: Pick<EntityRow, "media_type" | "subtype" | "body" | "title">, aliases: string[], kept: (Pick<AnchorRow, "url" | "fetched_at"> & { canonical?: number })[]): boolean {
  const have = new Set(kept.map((k) => k.url));
  return anchorsFromData(row, aliases).some((s) => !have.has(s.url)) || kept.some(stale) || kept.some((k) => upgradable(k, row.subtype));
}

/** A link kept as given that a source now recognizes. */
export const upgradable = (k: { url: string; canonical?: number }, subtype: string | null) => k.canonical === 0 && anchorSource(k.url, subtype) !== null;

/** Whether the person holds the thing: it's in a collection of theirs, Saved included. */
export async function holdsEntity(env: Env, personId: string, entityId: string): Promise<boolean> {
  const row = await env.DB.prepare(
    `SELECT 1 AS x FROM relation r JOIN entity c ON c.id = r.from_id
      WHERE r.kind = 'member' AND r.to_id = ? AND c.owner_id = ? AND c.deleted_at IS NULL LIMIT 1`,
  )
    .bind(entityId, personId)
    .first();
  return row !== null;
}

/**
 * Who may anchor a thing to a link (plans/69, decision 6). A public record
 * stands alone: a link a source recognizes, anyone signed in; any other
 * link, the row's owner, someone holding it in a collection, or someone with
 * a mark on it. Anything else: someone holding it in a collection, as
 * plans/50 has it.
 */
export async function mayAnchor(env: Env, personId: string, row: Pick<EntityRow, "id" | "owner_id" | "media_type" | "subtype" | "scope">, recognized: boolean): Promise<boolean> {
  if (!isPublicRecord(row)) return holdsEntity(env, personId, row.id);
  if (recognized || row.owner_id === personId) return true;
  if (await holdsEntity(env, personId, row.id)) return true;
  const marks = (await marksFor(env, { personId } as Viewer, [row.id])).get(row.id);
  return statusOf(marks) !== null;
}
