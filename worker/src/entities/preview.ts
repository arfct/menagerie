import type { Env } from "../../workers/env";
import { BOT_UA } from "../pages/snapshot";
import { fetchWithTimeout } from "../resolvers/types";
import type { EntityRow } from "./store";

// Preview images (plans/10, Fetching a URL, Images). An entity whose body
// names an image gets a copy stored under preview/{id}/card, never
// hotlinked: hotlinks rot and leak the viewer's referrer. The fetch runs
// after the response, is capped, and refuses addresses inside the network.

const MAX_PREVIEW_BYTES = 5 * 1024 * 1024;

/** The image URL an entity's bytes name, when its type carries one. */
export function imageUrlOf(row: EntityRow): string | null {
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

/** True for addresses the Worker must never fetch: loopback, private, link-local, metadata. */
export function isInternalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || h === "metadata.google.internal") return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split(".").map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (h.includes(":")) return h === "::1" || h === "::" || /^(fc|fd|fe[89ab])/i.test(h);
  return false;
}

/** Fetches and stores the preview once; a second call is a no-op. */
export async function fetchPreview(env: Env, row: EntityRow, fetcher: typeof fetch = fetch, image?: string | null): Promise<string | null> {
  if (row.preview_key) return row.preview_key;
  if (env.PREVIEW_FETCH === "0") return null;
  // The image the bytes name wins; else the one the page or the client offered (a link's og:image, plans/10).
  const url = imageUrlOf(row) ?? (image && /^https:\/\//i.test(image) ? image : null);
  if (!url) return null;
  const u = new URL(url);
  if (isInternalHost(u.hostname)) return null;
  const res = await fetchWithTimeout(fetcher, url, { headers: { accept: "image/*", "user-agent": BOT_UA } });
  if (!res.ok) return null;
  const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (!type.startsWith("image/") || type === "image/svg+xml") return null;
  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > MAX_PREVIEW_BYTES) return null;
  const buf = await res.arrayBuffer();
  if (buf.byteLength === 0 || buf.byteLength > MAX_PREVIEW_BYTES) return null;
  const key = `preview/${row.id}/card`;
  await env.BYTES.put(key, buf, { httpMetadata: { contentType: type, cacheControl: "public, max-age=86400" } });
  await env.DB.prepare("UPDATE entity SET preview_key = ? WHERE id = ? AND preview_key IS NULL").bind(key, row.id).run();
  return key;
}

/** Queues the fetch behind the response. */
export function schedulePreview(env: Env, ctx: Pick<ExecutionContext, "waitUntil"> | undefined, row: EntityRow, image?: string | null): void {
  if (!ctx || row.preview_key || (!imageUrlOf(row) && !image)) return;
  ctx.waitUntil(fetchPreview(env, row, fetch, image).catch((err) => console.warn("preview", row.id, (err as Error).message)));
}
