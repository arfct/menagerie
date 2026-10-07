import { sizedImage } from "@menagerie/spec/catalog";
import type { Env } from "../../workers/env";
import { fetchable, guardedFetch, readCapped } from "../images/guard";
import { hashImage, type Hashed } from "../images/thumbhash";
import { BOT_UA } from "../pages/snapshot";
import { FETCH_TIMEOUT_MS } from "../resolvers/types";
import { readBytes, type EntityRow } from "./store";

// Previews (plans/27). A picture a thing's data names is referenced at its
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

/**
 * Settles a thing's preview once: an upload is hashed from its bytes; a
 * thing whose data names an image, or that was offered one (a link's
 * og:image), keeps the source and then its hash. A second call is a no-op.
 */
export async function hashPreview(env: Env, row: EntityRow, fetcher: typeof fetch = fetch, offered?: string | null): Promise<void> {
  if (row.preview_src || row.preview_hash) return;
  if (row.media_type.startsWith("image/")) {
    const bytes = await readBytes(env, row);
    if (bytes) await hashStored(env, row.id, bytes);
    return;
  }
  // The image the bytes name wins; else the one the page or the client offered.
  const source = previewSource(imageUrlOf(row) ?? offered);
  if (!source) return;
  // The source is kept first, so the picture shows even when its hash can't be made.
  const kept = await env.DB.prepare("UPDATE entity SET preview_src = ? WHERE id = ? AND preview_src IS NULL").bind(source.src, row.id).run();
  if (!kept.meta.changes) return;
  if (env.PREVIEW_FETCH === "0") return;
  const hashed = await fetchAndHash(source.src, fetcher);
  if (hashed) await saveHash(env, row.id, hashed);
  // An http source tried as https and not answering there gives no preview.
  else if (source.upgraded) await env.DB.prepare("UPDATE entity SET preview_src = NULL WHERE id = ? AND preview_src = ?").bind(row.id, source.src).run();
}

/** Queues the preview behind the response. */
export function schedulePreview(env: Env, ctx: Pick<ExecutionContext, "waitUntil"> | undefined, row: EntityRow, image?: string | null): void {
  if (!ctx || row.preview_src || row.preview_hash) return;
  if (!row.media_type.startsWith("image/") && !imageUrlOf(row) && !image) return;
  ctx.waitUntil(hashPreview(env, row, fetch, image).catch((err) => console.warn("preview", row.id, (err as Error).message)));
}
