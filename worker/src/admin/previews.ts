import { Hono } from "hono";
import type { Env } from "../../workers/env";
import { fetchAndHash, imageUrlOf, previewSource } from "../entities/preview";
import { readBytes, type EntityRow } from "../entities/store";
import { hashImage } from "../images/thumbhash";
import { fetchSnapshot } from "../pages/snapshot";

// The one backfill plan 29 runs, in three phases, by the owner, then
// removed. Off the public API on purpose: it is not an operation anyone
// else calls, and it answers only to BACKFILL_TOKEN, a secret set for the
// run and deleted after.
//
// POST /admin/previews/hash?after=&limit=   hash each stored copy and upload, find each copy's source
// GET  /admin/previews/report               counts, and the rows whose copy stays
// POST /admin/previews/delete?confirm=yes&after=&limit=   delete fetched copies that have a source

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

async function authorized(env: Env, header: string | undefined): Promise<boolean> {
  if (!env.BACKFILL_TOKEN || !header?.startsWith("Bearer ")) return false;
  const a = new TextEncoder().encode(header.slice(7));
  const b = new TextEncoder().encode(env.BACKFILL_TOKEN);
  if (a.byteLength !== b.byteLength) return false;
  // Every byte is compared, so the time taken says nothing about where a guess went wrong.
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

const limitOf = (raw: string | undefined) => Math.min(MAX_LIMIT, Math.max(1, Number(raw) || DEFAULT_LIMIT));

/** The source a stored copy came from: the image the body names, or a link's page image. */
async function sourceOf(env: Env, row: EntityRow): Promise<string | null> {
  const named = previewSource(imageUrlOf(row));
  if (named) return named.src;
  if (row.media_type === "text/uri-list" && row.body) {
    const url = row.body.split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith("#"));
    const snap = url ? await fetchSnapshot(env, url).catch(() => null) : null;
    return previewSource(snap?.images[0])?.src ?? null;
  }
  return null;
}

/** A copy is the product's own when nothing outside holds it: an upload, or a cover a renderer drew. */
const fetchedCopy = (row: Pick<EntityRow, "id" | "media_type" | "preview_key">) => !row.media_type.startsWith("image/") && row.preview_key === `preview/${row.id}/card`;

export const adminPreviews = new Hono<{ Bindings: Env }>().basePath("/admin/previews");

adminPreviews.use("*", async (c, next) => {
  if (!(await authorized(c.env, c.req.header("authorization")))) return c.json({ error: "not_found" }, 404);
  await next();
});

adminPreviews.post("/hash", async (c) => {
  const after = c.req.query("after") ?? "";
  const rows = (
    await c.env.DB.prepare(
      `SELECT * FROM entity
        WHERE deleted_at IS NULL AND id > ? AND preview_hash IS NULL
          AND (preview_key IS NOT NULL OR media_type LIKE 'image/%')
        ORDER BY id LIMIT ?`,
    )
      .bind(after, limitOf(c.req.query("limit")))
      .all<EntityRow>()
  ).results;
  const out = { processed: 0, hashed: 0, sourced: 0, unhashed: [] as string[], next: null as string | null };
  // One at a time, so one decode's memory is let go before the next.
  for (const row of rows) {
    out.processed++;
    out.next = row.id;
    // A stored copy is in R2; an upload's bytes are wherever the store keeps them.
    const obj = row.preview_key ? await c.env.BYTES.get(row.preview_key) : null;
    const data = obj ? new Uint8Array(await obj.arrayBuffer()) : row.media_type.startsWith("image/") ? await readBytes(c.env, row) : null;
    let hashed = data ? await hashImage(data) : null;
    const src = !row.preview_src && row.preview_key && fetchedCopy(row) ? await sourceOf(c.env, row) : null;
    if (src) out.sourced++;
    // A stored original too large to decode is hashed from its source instead, which hosts that take a size send small.
    const source = row.preview_src ?? src;
    if (!hashed?.hash && source) hashed = (await fetchAndHash(source)) ?? hashed;
    if (hashed?.hash) out.hashed++;
    else out.unhashed.push(row.id);
    await c.env.DB.prepare(
      `UPDATE entity SET preview_hash = ?, preview_width = ?, preview_height = ?, preview_src = coalesce(preview_src, ?) WHERE id = ?`,
    )
      .bind(hashed?.hash ?? null, hashed?.width ?? null, hashed?.height ?? null, src, row.id)
      .run();
  }
  if (rows.length < limitOf(c.req.query("limit"))) out.next = null;
  return c.json(out);
});

adminPreviews.get("/report", async (c) => {
  const counts = await c.env.DB.prepare(
    `SELECT count(*) AS live,
            sum(preview_key IS NOT NULL) AS stored,
            sum(preview_key IS NOT NULL AND preview_src IS NOT NULL) AS stored_with_source,
            sum(preview_src IS NOT NULL) AS with_source,
            sum(preview_hash IS NOT NULL) AS with_hash,
            sum(media_type LIKE 'image/%') AS uploads,
            sum((preview_key IS NOT NULL OR preview_src IS NOT NULL OR media_type LIKE 'image/%') AND preview_hash IS NULL) AS without_hash
       FROM entity WHERE deleted_at IS NULL`,
  ).first();
  const kept = (
    await c.env.DB.prepare(
      `SELECT id, media_type, subtype, title FROM entity
        WHERE deleted_at IS NULL AND preview_key IS NOT NULL AND preview_src IS NULL AND media_type NOT LIKE 'image/%'
        ORDER BY id`,
    ).all()
  ).results;
  return c.json({ counts, kept_copies: kept });
});

adminPreviews.post("/delete", async (c) => {
  if (c.req.query("confirm") !== "yes") return c.json({ error: "confirm", message: "Pass confirm=yes to delete fetched copies" }, 400);
  const rows = (
    await c.env.DB.prepare(
      `SELECT id, media_type, preview_key FROM entity
        WHERE id > ? AND preview_key IS NOT NULL AND preview_src IS NOT NULL AND media_type NOT LIKE 'image/%'
        ORDER BY id LIMIT ?`,
    )
      .bind(c.req.query("after") ?? "", limitOf(c.req.query("limit")))
      .all<Pick<EntityRow, "id" | "media_type" | "preview_key">>()
  ).results;
  const deleted: string[] = [];
  for (const row of rows) {
    if (!fetchedCopy(row)) continue;
    await c.env.BYTES.delete(row.preview_key!);
    await c.env.DB.prepare("UPDATE entity SET preview_key = NULL WHERE id = ? AND preview_key = ?").bind(row.id, row.preview_key).run();
    deleted.push(row.id);
  }
  return c.json({ deleted: deleted.length, ids: deleted, next: rows.length === limitOf(c.req.query("limit")) ? rows[rows.length - 1]!.id : null });
});
