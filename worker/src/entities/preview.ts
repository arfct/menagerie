import { sizedImage } from "@menagerie/spec/catalog";
import type { Env } from "../../workers/env";
import { fetchable, guardedFetch, readCapped } from "../images/guard";
import { hashImage, type Hashed } from "../images/thumbhash";
import { BOT_UA } from "../pages/snapshot";
import { FETCH_TIMEOUT_MS } from "../resolvers/types";
import { readBytes, type EntityRow } from "./store";

// Previews (plans/29). A picture a thing's data names is referenced at its
// source, never copied: the row keeps the https URL, and every response
// hands out that URL sized for a card. The Worker fetches it once, after
// the response, only to keep a ThumbHash and the image's size, so the
// product can draw a placeholder in the image's colors and shape before
// the source loads and after it fails. R2 keeps only pictures that exist
// nowhere else: drawn covers and uploaded images, which are hashed when
// written.

const MAX_PREVIEW_BYTES = 5 * 1024 * 1024;
/** Cards ask sources that take a size for this many pixels across. */
export const CARD_WIDTH = 640;
const MAX_SOURCE_LENGTH = 2048;
const ACCEPT = "image/webp,image/jpeg,image/png,image/gif;q=0.9,image/*;q=0.5";

/** The image URL an entity's bytes name, when its type carries one. */
export function imageUrlOf(row: Pick<EntityRow, "body" | "media_type">): string | null {
  if (!row.body) return null;
  if (!/json/.test(row.media_type)) return null;
  try {
    const data = JSON.parse(row.body) as Record<string, unknown>;
    let image: unknown = data.image ?? data.thumbnailUrl ?? data.logo;
    if (Array.isArray(image)) image = image[0];
    if (image && typeof image === "object") image = (image as { url?: unknown; contentUrl?: unknown }).url ?? (image as { contentUrl?: unknown }).contentUrl;
    return typeof image === "string" && /^https?:\/\//i.test(image) ? image : null;
  } catch {
    return null;
  }
}

/**
 * The URL a source is kept as: https, on a public host, at most 2,048
 * characters. An http URL is kept as its https form; `upgraded` says so.
 */
export function previewSource(url: string | null | undefined): { src: string; upgraded: boolean } | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const upgraded = u.protocol === "http:";
  if (upgraded) u.protocol = "https:";
  if (u.protocol !== "https:") return null;
  const src = u.toString();
  if (src.length > MAX_SOURCE_LENGTH || !fetchable(src)) return null;
  return { src, upgraded };
}

/** The preview fields every response carries, from whichever of the row's columns it has. */
export function previewOf(env: Pick<Env, "PUBLIC_ORIGIN">, row: Pick<EntityRow, "id" | "media_type" | "preview_key" | "preview_src" | "preview_hash" | "preview_width" | "preview_height">) {
  const hosted = row.preview_key || row.media_type.startsWith("image/") ? `${env.PUBLIC_ORIGIN}/api/entities/${row.id}/preview` : null;
  return {
    preview_url: row.preview_src ? sizedImage(row.preview_src, CARD_WIDTH) : hosted,
    preview_hash: row.preview_hash ?? null,
    preview_width: row.preview_width ?? null,
    preview_height: row.preview_height ?? null,
  };
}

/** Columns a query selects so previewOf has what it needs; `e` is the entity's alias. */
export const PREVIEW_COLUMNS = (e: string) => `${e}.preview_key, ${e}.preview_src, ${e}.preview_hash, ${e}.preview_width, ${e}.preview_height`;

/** Fetches an image under the guard and the caps, and hashes it. Null when it can't be fetched or isn't an image. */
export async function fetchAndHash(src: string, fetcher: typeof fetch = fetch): Promise<Hashed | null> {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  try {
    const got = await guardedFetch(sizedImage(src, CARD_WIDTH), fetcher, { headers: { accept: ACCEPT, "user-agent": BOT_UA }, signal });
    if (!got) return null;
    const { res } = got;
    const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!res.ok || !type.startsWith("image/") || type === "image/svg+xml" || Number(res.headers.get("content-length") ?? 0) > MAX_PREVIEW_BYTES) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }
    const { bytes, over } = await readCapped(res, MAX_PREVIEW_BYTES, signal);
    if (over || bytes.byteLength === 0) return null;
    return await hashImage(bytes);
  } catch {
    return null;
  }
}

async function saveHash(env: Env, id: string, hashed: Hashed): Promise<void> {
  await env.DB.prepare("UPDATE entity SET preview_hash = ?, preview_width = ?, preview_height = ? WHERE id = ?").bind(hashed.hash, hashed.width, hashed.height, id).run();
}

/** Hashes bytes the product holds, a drawn cover or an upload, and keeps the hash on the row. */
export async function hashStored(env: Env, id: string, bytes: Uint8Array): Promise<void> {
  const hashed = await hashImage(bytes);
  if (hashed) await saveHash(env, id, hashed);
}

/** Where a picture came from, ranked (plans/38): a picture is replaced only by one from higher up. */
const RANK = { drawn: 5, data: 4, page: 3, site: 2, client: 1 } as const;
export type PictureOrigin = keyof typeof RANK;
/** The rank of the picture a row holds, in SQL; a picture from before origins ranks as a client's. */
const RANK_SQL = `CASE coalesce(preview_origin, 'client') WHEN 'drawn' THEN 5 WHEN 'data' THEN 4 WHEN 'page' THEN 3 WHEN 'site' THEN 2 ELSE 1 END`;

/**
 * Offers a thing a picture from `origin`, kept when the thing has none or
 * the one it has ranks lower (plans/38): the canonical page's picture
 * replaces one a client offered first, and nothing replaces the thing's own.
 * Uploads and drawn covers are never replaced. Then the picture is hashed,
 * as plans/29 does, unless the caller already has its hash. True when the
 * picture was taken.
 */
export async function offerPicture(env: Env, row: Pick<EntityRow, "id">, offered: string, origin: PictureOrigin, fetcher: typeof fetch = fetch, hashed?: Hashed | null): Promise<boolean> {
  const source = previewSource(offered);
  if (!source) return false;
  // The same picture offered from higher up keeps its hash and takes the better origin.
  const raised = await env.DB.prepare(`UPDATE entity SET preview_origin = ? WHERE id = ? AND preview_src = ? AND ${RANK_SQL} < ?`).bind(origin, row.id, source.src, RANK[origin]).run();
  if (raised.meta.changes) return true;
  // The source is kept first, so the picture shows even when its hash can't be made.
  const kept = await env.DB.prepare(
    `UPDATE entity SET preview_src = ?, preview_origin = ?, preview_hash = NULL, preview_width = NULL, preview_height = NULL
     WHERE id = ? AND media_type NOT LIKE 'image/%' AND preview_key IS NULL AND coalesce(preview_src, '') <> ? AND (preview_src IS NULL OR ${RANK_SQL} < ?)`,
  )
    .bind(source.src, origin, row.id, source.src, RANK[origin])
    .run();
  if (!kept.meta.changes) return false;
  if (hashed) {
    await saveHash(env, row.id, hashed);
    return true;
  }
  if (env.PREVIEW_FETCH === "0") return true;
  const made = await fetchAndHash(source.src, fetcher);
  if (made) await saveHash(env, row.id, made);
  // An http source tried as https and not answering there gives no preview.
  else if (source.upgraded) await env.DB.prepare("UPDATE entity SET preview_src = NULL, preview_origin = NULL WHERE id = ? AND preview_src = ?").bind(row.id, source.src).run();
  return true;
}

/**
 * Settles a thing's preview: an upload is hashed from its bytes; a thing
 * whose data names an image takes that one, which nothing outranks; else
 * the one it was offered, from `origin`, if it outranks what the thing has
 * (plans/29, plans/38). Calling again with the same picture is a no-op.
 */
export async function hashPreview(env: Env, row: EntityRow, fetcher: typeof fetch = fetch, offered?: string | null, origin: PictureOrigin = "client"): Promise<void> {
  if (row.media_type.startsWith("image/")) {
    if (row.preview_hash) return;
    const bytes = await readBytes(env, row);
    if (bytes) await hashStored(env, row.id, bytes);
    return;
  }
  const own = imageUrlOf(row);
  if (own) await offerPicture(env, row, own, "data", fetcher);
  else if (offered) await offerPicture(env, row, offered, origin, fetcher);
}

/**
 * The picture a caller sent, when it may be offered (#134): a shared row
 * (scope '') that already existed takes its picture from its own data, its
 * page, or a resolver, so a later writer cannot set it for everyone.
 */
export const callerPicture = (stored: { entity: Pick<EntityRow, "scope">; created: boolean }, image?: string | null): string | null =>
  stored.created || stored.entity.scope !== "" ? (image ?? null) : null;

/** Queues the preview behind the response; `origin` says where an offered picture came from (plans/38). */
export function schedulePreview(env: Env, ctx: Pick<ExecutionContext, "waitUntil"> | undefined, row: EntityRow, image?: string | null, origin: PictureOrigin = "client"): void {
  if (!ctx) return;
  if (row.media_type.startsWith("image/") ? row.preview_hash : !imageUrlOf(row) && !image) return;
  ctx.waitUntil(hashPreview(env, row, fetch, image, origin).catch((err) => console.warn("preview", row.id, (err as Error).message)));
}
