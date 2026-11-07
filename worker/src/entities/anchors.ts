import type { Env } from "../../workers/env";
import { sizedImage } from "@menagerie/spec/catalog";
import { fetchSnapshot, type PageSnapshot } from "../pages/snapshot";
import { cidOf, expandGoogleLink, isGoogleShortLink, mapsPageUrl } from "../resolvers/google";
import { stripTags } from "../resolvers/html";
import { nowIso } from "../db/ids";
import { googleComposite } from "../images/collage";
import { applyCanonicalPage, canonicalPage, recallMapsPreview } from "./page";
import type { EntityRow } from "./store";

// Anchors (plans/50): the links that define a thing and supply its data, a
// Knowledge Graph page for a film, a Maps or Yelp page for a place, a
// Wikipedia article, the thing's own page. Each keeps what its link
// preview said when it was last read, and the thing's page shows each the
// way iOS shows a link preview, so the picture and the words read as the
// source's, linked to the source. An anchor is not identity, though its
// canonical URL is kept as an alias, so resolving the link again finds the
// thing. A Knowledge Graph id is kept only inside its URL, never as an
// identifier of its own.

export type AnchorKind = "google-kg" | "google-maps" | "yelp" | "tripadvisor" | "opentable" | "wikipedia" | "imdb" | "openlibrary" | "web";

export interface AnchorSource {
  kind: AnchorKind;
  /** The canonical link: what is stored, shown, and opened. */
  url: string;
  /** The source's name, for a preview that doesn't say. */
  site: string;
  /** The catalog identifier the link names, when its type declares one: `imdb:tt…`, `olwork:OL…W`. */
  alias?: string;
}

/** A preview older than this is read again when the thing is stored or added again. */
export const ANCHOR_STALE_MS = 7 * 86_400_000;

const KG_ID = /^\/[gm]\/[0-9a-z_]+$/i;

/** The Knowledge Graph page for an id, as Google's own og:url names it: its search by the id alone, which is what its share links open. */
export function kgPageUrl(kgmid: string): string {
  return `https://www.google.com/search?kgmid=${kgmid}`;
}

/**
 * The known source a link is, in its canonical form, or null. Only these
 * can be added by hand, so a shared thing can't be anchored to any page at
 * all. Google's short links need expanding first (canonicalAnchor).
 */
export function anchorSource(raw: string): AnchorSource | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
  if (host === "google.com" && (u.pathname === "/search" || u.pathname === "/knowledgegraphshares")) {
    const kgmid = u.searchParams.get("kgmid");
    if (kgmid && KG_ID.test(kgmid)) return { kind: "google-kg", url: kgPageUrl(kgmid), site: "Google" };
  }
  const cid = cidOf(u.toString());
  if (cid) return { kind: "google-maps", url: mapsPageUrl(cid), site: "Google Maps" };
  if (host === "yelp.com") {
    const biz = /^\/biz\/([^/?#]+)/.exec(u.pathname);
    if (biz) return { kind: "yelp", url: `https://www.yelp.com/biz/${biz[1]}`, site: "Yelp" };
  }
  // Tripadvisor's place pages, on any of its country sites (the ids are the same on every one): a restaurant, hotel, or attraction by geo and location id, without the reviews page offset.
  if (/^tripadvisor\.(?:[a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host)) {
    const place = /^\/(Restaurant|Hotel|Attraction)_Review-g(\d+)-d(\d+)-Reviews(?:-or\d+)?(?:-([^/.?#]+))?\.html/.exec(u.pathname);
    if (place) return { kind: "tripadvisor", url: `https://www.tripadvisor.com/${place[1]}_Review-g${place[2]}-d${place[3]}-Reviews${place[4] ? `-${place[4]}` : ""}.html`, site: "Tripadvisor" };
  }
  // OpenTable's restaurant pages, by name or by profile number, on the country site it was shared from (its restaurants differ by country).
  if (/^opentable\.(?:[a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host)) {
    const named = /^\/r\/([a-z0-9-]+)/i.exec(u.pathname);
    if (named) return { kind: "opentable", url: `https://www.${host}/r/${named[1]!.toLowerCase()}`, site: "OpenTable" };
    const profile = /^\/restaurant\/profile\/(\d+)/.exec(u.pathname);
    if (profile) return { kind: "opentable", url: `https://www.${host}/restaurant/profile/${profile[1]}`, site: "OpenTable" };
  }
  const wiki = /^([a-z]{2,3}(?:-[a-z]+)?)\.(?:m\.)?wikipedia\.org$/.exec(u.hostname.toLowerCase());
  if (wiki) {
    const page = /^\/wiki\/([^?#]+)/.exec(u.pathname);
    if (page) return { kind: "wikipedia", url: `https://${wiki[1]}.wikipedia.org/wiki/${page[1]}`, site: "Wikipedia" };
  }
  if (host === "imdb.com") {
    const tt = /^\/title\/(tt\d{7,8})/.exec(u.pathname);
    if (tt) return { kind: "imdb", url: `https://www.imdb.com/title/${tt[1]}/`, site: "IMDb", alias: `imdb:${tt[1]}` };
  }
  if (host === "openlibrary.org") {
    const work = /^\/works\/(OL\d+W)/.exec(u.pathname);
    if (work) return { kind: "openlibrary", url: `https://openlibrary.org/works/${work[1]}`, site: "Open Library", alias: `olwork:${work[1]}` };
    const book = /^\/books\/(OL\d+M)/.exec(u.pathname);
    if (book) return { kind: "openlibrary", url: `https://openlibrary.org/books/${book[1]}`, site: "Open Library" };
  }
  return null;
}

/** A link as a known source, Google's short links expanded from their redirects first. */
export async function canonicalAnchor(raw: string, fetcher: typeof fetch = fetch): Promise<AnchorSource | null> {
  const direct = anchorSource(raw);
  if (direct) return direct;
  if (!isGoogleShortLink(raw)) return null;
  const long = await expandGoogleLink(raw, fetcher);
  return long ? anchorSource(long) : null;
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
  if (page) add(page.cid ? { kind: "google-maps", url: page.url, site: "Google Maps" } : (anchorSource(page.url) ?? { kind: "web", url: page.url, site: page.site ?? new URL(page.url).hostname.replace(/^www\./, "") }));
  const body = bodyOf(row);
  // Links the thing's own data names (schema.org sameAs), as known sources.
  for (const s of [body?.sameAs].flat()) if (typeof s === "string") add(anchorSource(s));
  for (const a of aliases) if (/^https?:\/\//i.test(a)) add(anchorSource(a));
  // The thing's own website, last: a place's or a product's page, with its own picture and words (plans/55).
  if (row.subtype !== "WebPage" && typeof body?.url === "string") add(ownSite(body.url));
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
export function ownSite(raw: string): AnchorSource | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const known = anchorSource(u.toString());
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
function imageShape(a: Pick<AnchorRow, "image_src" | "image_width" | "image_height">): { image_width: number | null; image_height: number | null; image_grid: { rows: number; cols: number } | null } {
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
    rating: a.rating,
    rating_count: a.rating_count,
    read_at: a.fetched_at,
    removable: Boolean(viewerId && a.added_by === viewerId),
    favicon_url: faviconFor(domain),
  };
}

/** Keeps an anchor for a thing, after the ones it has unless a position is given; an existing one stays as it is. */
export async function putAnchor(env: Env, entityId: string, src: AnchorSource, opts: { addedBy?: string | null; position?: number } = {}): Promise<void> {
  await env.DB.prepare(
    `INSERT OR IGNORE INTO entity_anchor (entity_id, url, kind, position, site_name, added_by, created_at)
     VALUES (?1, ?2, ?3, coalesce(?4, (SELECT coalesce(max(position) + 1, 0) FROM entity_anchor WHERE entity_id = ?1)), ?5, ?6, ?7)`,
  )
    .bind(entityId, src.url, src.kind, opts.position ?? null, src.site.slice(0, 100), opts.addedBy ?? null, nowIso())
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
  if (!title) return { title, rating: null };
  const m = /^(.*?)\s*⭐\s*(\d+(?:\.\d)?)\s*(?:\|.*)?$/.exec(title);
  if (!m) return { title, rating: null };
  const rating = Number(m[2]);
  return { title: m[1]!.trim() || title, rating: rating >= 0 && rating <= 10 ? rating : null };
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

/** What a page's link preview says, for an anchor: a Knowledge Graph page's poster-shaped twitter:image first, as iOS would pick it. */
export function previewFromSnapshot(src: Pick<AnchorSource, "kind" | "site">, snap: PageSnapshot): { site_name: string | null; title: string | null; description: string | null; image_src: string | null; image_width: number | null; image_height: number | null; rating: number | null; rating_count: number | null } {
  const poster = src.kind === "google-kg" ? (snap.meta["twitter:image"] ?? null) : null;
  const image = [poster, ...snap.images].find((x): x is string => typeof x === "string" && /^https:\/\//i.test(x) && x.length <= 4096) ?? null;
  // Google calls itself www.google.com; the source's own name reads better.
  const site = src.kind === "web" ? (clip(snap.site_name, 100) ?? src.site) : src.site;
  // The stated size of whichever tag named the picture; a Google composite's own URL overrides it when shown (imageShape).
  const tag = image && image === snap.meta["twitter:image"] ? "twitter:image" : "og:image";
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
  if (src.kind === "google-maps") {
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
  } else if (src.kind === "wikipedia" && wikipediaSummaryUrl(src.url)) {
    // Wikipedia gives link previews no description; its REST summary has the lead's first lines and answers the Worker.
    const res = await fetcher(wikipediaSummaryUrl(src.url)!, { headers: { accept: "application/json", "user-agent": "Menagerie/1.0 (https://menagerie.fyi; link previews)" }, signal: AbortSignal.timeout(8000) }).catch(() => null);
    const p = res?.ok ? previewFromWikipedia(await res.json().catch(() => null)) : null;
    if (p) preview = { site_name: src.site, ...p, read_at: nowIso() };
  } else {
    const snap = await fetchSnapshot(env, src.url, fetcher, { refresh: opts.refresh });
    const generic = src.kind === "google-kg" && isGoogleSearchTitle(snap?.title);
    if (snap && !generic && (snap.status ?? 200) < 400 && (snap.title || snap.description || snap.images.length)) {
      const p = previewFromSnapshot(src, snap);
      if (src.kind === "imdb") Object.assign(p, imdbTitle(p.title));
      preview = { ...p, read_at: snap.fetched_at ?? nowIso() };
    }
  }
  if (!preview) return false;
  await env.DB.prepare(
    `UPDATE entity_anchor SET site_name = coalesce(?, site_name), title = ?, description = ?, image_src = coalesce(?, image_src),
       image_width = CASE WHEN ? IS NOT NULL THEN ? ELSE image_width END, image_height = CASE WHEN ? IS NOT NULL THEN ? ELSE image_height END,
       rating = coalesce(?, rating), rating_count = coalesce(?, rating_count), fetched_at = ? WHERE entity_id = ? AND url = ?`,
  )
    .bind(preview.site_name, preview.title, preview.description, preview.image_src, preview.image_src, preview.image_width ?? null, preview.image_src, preview.image_height ?? null, preview.rating ?? null, preview.rating_count ?? null, preview.read_at, entityId, src.url)
    .run();
  return true;
}

const stale = (a: Pick<AnchorRow, "fetched_at">) => !a.fetched_at || Date.now() - new Date(a.fetched_at).getTime() >= ANCHOR_STALE_MS;

/**
 * Brings a stored thing's anchors up to date (plans/50): its canonical page
 * first (plans/38), then every anchor its data names is kept, and any whose
 * preview is missing or a week old is read again. The first anchor's
 * picture is offered as the thing's at the page rank, where plans/38 offers
 * a place's.
 */
export async function syncAnchors(env: Env, row: EntityRow, aliases: string[], fetcher: typeof fetch = fetch): Promise<void> {
  if (canonicalPage(row, aliases)) await applyCanonicalPage(env, row, null, fetcher);
  const named = anchorsFromData(row, aliases);
  for (const src of named) await putAnchor(env, row.id, src);
  const kept = await anchorsOf(env, row.id);
  for (const a of kept) {
    if (!stale(a)) continue;
    const src = anchorSource(a.url) ?? { kind: a.kind, url: a.url, site: a.site_name ?? "" };
    await readAnchor(env, row.id, { ...src, kind: a.kind, url: a.url }, fetcher).catch((err) => console.warn("anchor", a.url, (err as Error).message));
  }
  const first = (await anchorsOf(env, row.id))[0];
  if (first?.image_src && first.kind !== "google-maps") {
    const { offerPicture } = await import("./preview");
    await offerPicture(env, row, first.image_src, "page", fetcher);
  }
}

/** Whether a thing's anchors lag its data: a link its data names isn't kept, or a kept one was never read or is a week old. */
export function anchorsBehind(row: Pick<EntityRow, "media_type" | "subtype" | "body" | "title">, aliases: string[], kept: Pick<AnchorRow, "url" | "fetched_at">[]): boolean {
  const have = new Set(kept.map((k) => k.url));
  return anchorsFromData(row, aliases).some((s) => !have.has(s.url)) || kept.some(stale);
}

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
