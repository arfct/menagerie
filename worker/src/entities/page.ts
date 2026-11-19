import type { Env } from "../../workers/env";
import { cidOf, mapsPageUrl, type MapsPreview } from "../resolvers/google";
import { fetchSnapshot } from "../pages/snapshot";
import type { EntityRow } from "./store";

// A shared thing's canonical page (plans/38): the web page its link preview
// comes from. For a Google place that is its Maps page, by customer id; the
// thing shows as a rich link to it, with the picture and the rating that
// page gives, and the page's domain. For a web page saved as a thing
// (plans/42) the page is the thing's own URL, and what the row keeps of it
// is whether the page lets another site frame it.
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

/** A JSON-LD body, parsed, or an empty record. */
function dataOf(row: Pick<EntityRow, "body">): Record<string, unknown> {
  if (!row.body) return {};
  try {
    const parsed = JSON.parse(row.body) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * The canonical page a thing's data names, or null: for a place, its Maps
 * page from `sameAs` (Google's googleMapsUri) or an alias, with the customer
 * id the Maps preview is kept by; for a web page (plans/42), its own URL and
 * the site that publishes it.
 */
export function canonicalPage(row: Pick<EntityRow, "media_type" | "subtype" | "body">, aliases: string[] = []): { url: string; site: string | null; cid?: string } | null {
  if (!row.body) return null;
  const data = dataOf(row);
  if (row.subtype === "Place") {
    const named = [data.sameAs, data.hasMap].flat().filter((v): v is string => typeof v === "string");
    for (const u of [...named, ...aliases]) {
      const cid = cidOf(u);
      if (cid) return { url: mapsPageUrl(cid), site: "Google Maps", cid };
    }
    return null;
  }
  // A public person's page is its English Wikipedia article (plans/58, decision 8), derived from the body's url; no read, no columns.
  if (row.subtype === "Person" && typeof data.url === "string" && /^https:\/\/en\.wikipedia\.org\/wiki\/[^?#\s]+$/.test(data.url) && data.url.length <= 2048) {
    return { url: data.url, site: "Wikipedia" };
  }
  if (row.subtype === "WebPage" && typeof data.url === "string" && /^https:\/\//i.test(data.url) && data.url.length <= 2048) {
    const publisher = data.publisher as { name?: unknown } | undefined;
    return { url: data.url, site: typeof publisher?.name === "string" ? publisher.name.slice(0, 100) : null };
  }
  return null;
}

/** A thing's link preview as the API shows it (plans/38): the page, its domain and site, the rating the site gives, and whether it may be framed (plans/42). Null without a page. */
export function pageOf(row: Pick<EntityRow, "media_type" | "subtype" | "body" | "page_url" | "page_site" | "page_rating" | "page_rating_count" | "page_fetched_at" | "page_frame">, aliases: string[] = []) {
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
    embeddable: row.page_frame == null ? null : row.page_frame === 1,
    read_at: row.page_fetched_at ?? null,
  };
}

/**
 * Brings a stored thing up to its canonical page. For a place (plans/38):
 * the page, the rating and count it gives, and its picture, which outranks
 * one the thing was given when it was added. Uses the preview given, or
 * the one last remembered for the place; nothing happens when neither is
 * newer than what the row already holds. The aliases count, as they do
 * for canonicalPage. For a web page (plans/42): the
 * page and its site from the bytes, and whether it may be framed, from the
 * snapshot the Worker took when the page was resolved (still cached) or
 * takes now.
 */
export async function applyCanonicalPage(env: Env, row: EntityRow, given?: Remembered | null, fetcher: typeof fetch = fetch, aliases: string[] = []): Promise<void> {
  // A place's Maps page may be named only by an alias (a pasted Maps link), as hasAnchors and syncAnchors read it (plans/64).
  const page = canonicalPage(row, aliases);
  if (!page || row.subtype === "Person") return;
  if (!page.cid) return applyWebPage(env, row, page, fetcher);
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

/** A web page's own page: the URL and site from its bytes, and whether its headers allow a frame, from its snapshot. A row that has its answer keeps it. */
async function applyWebPage(env: Env, row: EntityRow, page: { url: string; site: string | null }, fetcher: typeof fetch): Promise<void> {
  if (row.page_url && row.page_frame != null) return;
  const snap = await fetchSnapshot(env, page.url, fetcher);
  const frame = snap?.embeddable == null ? null : snap.embeddable ? 1 : 0;
  await env.DB.prepare("UPDATE entity SET page_url = ?, page_site = ?, page_frame = coalesce(?, page_frame), page_fetched_at = coalesce(?, page_fetched_at) WHERE id = ?")
    .bind(page.url, page.site, frame, snap?.fetched_at ?? null, row.id)
    .run();
}

/**
 * Queues the thing's canonical page and its anchors (plans/38, plans/50)
 * behind the response. With the aliases the save had, a thing with neither
 * costs nothing; without them (a thing added again) they are read first.
 */
export function schedulePage(env: Env, ctx: Pick<ExecutionContext, "waitUntil"> | undefined, row: EntityRow, aliases?: string[]): void {
  if (!ctx) return;
  if (aliases && !canonicalPage(row, aliases) && !aliases.some((a) => /^https:\/\//i.test(a))) return;
  const run = async () => {
    const { getAliases } = await import("./store");
    const known = aliases ?? (await getAliases(env, row.id));
    const { hasAnchors, syncAnchors } = await import("./anchors");
    if (hasAnchors(row, known)) await syncAnchors(env, row, known);
    else if (canonicalPage(row, known)) await applyCanonicalPage(env, row, null, fetch, known);
  };
  ctx.waitUntil(run().catch((err) => console.warn("canonical page", row.id, (err as Error).message)));
}
