import type { Env } from "../../workers/env";
import { cidOf, mapsPageUrl, type MapsPreview } from "../resolvers/google";
import type { EntityRow } from "./store";

// A shared thing's canonical page (plans/38): the web page its link preview
// comes from. For a Google place that is its Maps page, by customer id; the
// thing shows as a rich link to it, with the picture and the rating that
// page gives, and the page's domain.
//
// Google refuses the Worker's own fetch of a Maps page, so what the page
// says arrives from a person's device (the share sheet reads it the way a
// link preview does) and is checked by the place resolver before it is kept
// here: one record per place, read when the thing is stored or added again.

/** Where a place's Maps preview is kept, by customer id, once checked. */
const cacheKey = (cid: string) => `cache/maps/${cid}.json`;

interface Remembered {
  preview: MapsPreview;
  read_at: string;
}

/** Keeps a checked Maps preview for a place, for whoever stores or adds it next. */
export async function rememberMapsPreview(env: Env, cid: string, preview: MapsPreview): Promise<void> {
  const record: Remembered = { preview, read_at: new Date().toISOString() };
  await env.BYTES.put(cacheKey(cid), JSON.stringify(record), { httpMetadata: { contentType: "application/json" } });
}

/** The last checked Maps preview for a place, or null. */
export async function recallMapsPreview(env: Env, cid: string): Promise<Remembered | null> {
  const obj = await env.BYTES.get(cacheKey(cid));
  if (!obj) return null;
  try {
    return (await obj.json()) as Remembered;
  } catch {
    return null;
  }
}

/** The canonical page a thing's data names, or null: for a place, its Maps page from `sameAs` (Google's googleMapsUri) or an alias. */
export function canonicalPage(row: Pick<EntityRow, "media_type" | "subtype" | "body">, aliases: string[] = []): { url: string; site: string; cid: string } | null {
  if (row.subtype !== "Place" || !row.body) return null;
  let data: { sameAs?: unknown; hasMap?: unknown } = {};
  try {
    data = JSON.parse(row.body) as typeof data;
  } catch {
    return null;
  }
  const named = [data.sameAs, data.hasMap].flat().filter((v): v is string => typeof v === "string");
  for (const u of [...named, ...aliases]) {
    const cid = cidOf(u);
    if (cid) return { url: mapsPageUrl(cid), site: "Google Maps", cid };
  }
  return null;
}

/** A thing's link preview as the API shows it (plans/38): the page, its domain and site, and the rating the site gives. Null without a page. */
export function pageOf(row: Pick<EntityRow, "media_type" | "subtype" | "body" | "page_url" | "page_site" | "page_rating" | "page_rating_count" | "page_fetched_at">, aliases: string[] = []) {
  const derived = row.page_url ? null : canonicalPage(row, aliases);
  const url = row.page_url ?? derived?.url;
  if (!url) return null;
  let domain: string;
  try {
    domain = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
  return {
    url,
    domain,
    site_name: row.page_site ?? derived?.site ?? null,
    rating: row.page_rating ?? null,
    rating_count: row.page_rating_count ?? null,
    read_at: row.page_fetched_at ?? null,
  };
}

/**
 * Brings a stored thing up to its canonical page: the page, the rating and
 * count it gives, and its picture, which outranks one the thing was given
 * when it was added (plans/38). Uses the preview given, or the one last
 * remembered for the place; nothing happens when neither is newer than what
 * the row already holds.
 */
export async function applyCanonicalPage(env: Env, row: EntityRow, given?: Remembered | null, fetcher: typeof fetch = fetch): Promise<void> {
  const page = canonicalPage(row);
  if (!page) return;
  let remembered = given ?? (await recallMapsPreview(env, page.cid));
  // Nothing read this week: the fetcher on Netlify reads the Maps page now, checked against the place's name (plans/39).
  if (!given && (!remembered || Date.now() - new Date(remembered.read_at).getTime() >= 7 * 86_400_000)) {
    const { fetchMapsPreview } = await import("../resolvers/places");
    const fetched = await fetchMapsPreview({ env, fetcher }, page.cid, row.title ?? "", Boolean(remembered));
    if (fetched) {
      remembered = { preview: fetched, read_at: new Date().toISOString() };
      await rememberMapsPreview(env, page.cid, fetched);
    }
  }
  const fresh = remembered && (!row.page_fetched_at || remembered.read_at > row.page_fetched_at);
  if (!fresh && row.page_url) return;
  const preview = fresh ? remembered!.preview : null;
  await env.DB.prepare("UPDATE entity SET page_url = ?, page_site = ?, page_rating = ?, page_rating_count = ?, page_fetched_at = ? WHERE id = ?")
    .bind(page.url, page.site, preview?.rating ?? row.page_rating ?? null, preview?.ratingCount ?? row.page_rating_count ?? null, fresh ? remembered!.read_at : (row.page_fetched_at ?? null), row.id)
    .run();
  if (preview?.image) {
    const { offerPicture } = await import("./preview");
    await offerPicture(env, row, preview.image, "page", fetcher);
  }
}

/** Queues applyCanonicalPage behind the response, for a thing that has a canonical page. */
export function schedulePage(env: Env, ctx: Pick<ExecutionContext, "waitUntil"> | undefined, row: EntityRow): void {
  if (!ctx || !canonicalPage(row)) return;
  ctx.waitUntil(applyCanonicalPage(env, row).catch((err) => console.warn("canonical page", row.id, (err as Error).message)));
}
