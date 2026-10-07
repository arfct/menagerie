import { env } from "cloudflare:test";
import { thumbHashToApproximateAspectRatio } from "thumbhash";
import { describe, expect, it } from "vitest";
import { adminPreviews } from "../src/admin/previews";
import { fetchAndHash, hashPreview, previewSource } from "../src/entities/preview";
import { putEntity, getEntity } from "../src/entities/store";
import { guardedFetch, readCapped } from "../src/images/guard";
import { formatOf, probeImage } from "../src/images/probe";
import { hashImage } from "../src/images/thumbhash";
import { IMAGES } from "./fixtures/images";
import { call, makePerson, type Json } from "./helpers";

// Plan 29: a fetched preview is referenced at its source and kept as a
// ThumbHash and a size; R2 keeps only drawn covers and uploads; the fetch
// that makes the hash checks every redirect and caps the body.

const LD = "application/ld+json";
const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const unhash = (h: string) => Uint8Array.from(atob(h), (c) => c.charCodeAt(0));
const on = { ...env, PREVIEW_FETCH: "1" };

/** A fetcher that serves the given URLs and records what was asked. */
function serving(routes: Record<string, Response | (() => Response)>, asked: string[] = []): typeof fetch {
  return async (input) => {
    const url = String(input);
    asked.push(url);
    const r = routes[url];
    if (!r) return new Response("not found", { status: 404 });
    return typeof r === "function" ? r() : r.clone();
  };
}
const image = (b64: string, type: string) => new Response(bytes(b64), { headers: { "content-type": type } });

describe("reading an image's header", () => {
  it("knows each format by its first bytes and reads its size", () => {
    for (const [name, b64] of Object.entries(IMAGES)) {
      const info = probeImage(bytes(b64));
      expect(info, name).toMatchObject({ width: 40, height: 30 });
    }
    expect(formatOf(new TextEncoder().encode("<!doctype html><html>"))).toBeNull();
  });
});

describe("hashing an image", () => {
  it("hashes every format it decodes, keeping the shape", async () => {
    for (const name of ["jpeg", "png", "pngAlpha", "pngPalette", "pngGray16", "webp", "webpLossless", "gif"] as const) {
      const hashed = await hashImage(bytes(IMAGES[name]));
      expect(hashed, name).toMatchObject({ width: 40, height: 30 });
      expect(hashed!.hash, name).toBeTruthy();
      expect(hashed!.hash!.length, name).toBeLessThanOrEqual(48);
      expect(thumbHashToApproximateAspectRatio(unhash(hashed!.hash!)), name).toBeCloseTo(40 / 30, 0);
    }
  });

  it("keeps the size of an image it can't decode, with no hash", async () => {
    expect(await hashImage(bytes(IMAGES.avif))).toEqual({ hash: null, width: 40, height: 30 });
  });

  it("turns away an image too large to decode before decoding it", async () => {
    // A PNG header naming 5000 by 5000 pixels, and nothing after it.
    const header = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0x13, 0x88, 0, 0, 0x13, 0x88, 8, 6, 0, 0, 0]);
    expect(await hashImage(header)).toEqual({ hash: null, width: 5000, height: 5000 });
  });

  it("is not fooled by a server's word: text labeled as an image is no image", async () => {
    expect(await hashImage(new TextEncoder().encode("<html>not an image</html>"))).toBeNull();
  });
});

describe("the guarded fetch", () => {
  it("checks every redirect hop against the address guard", async () => {
    const asked: string[] = [];
    const fetcher = serving({ "https://img.example/a.jpg": new Response(null, { status: 302, headers: { location: "http://127.0.0.1/secret" } }) }, asked);
    expect(await guardedFetch("https://img.example/a.jpg", fetcher, { headers: {}, signal: AbortSignal.timeout(1000) })).toBeNull();
    expect(asked).toEqual(["https://img.example/a.jpg"]);
  });

  it("stops reading a body that runs past the cap, with or without a length", async () => {
    const endless = new ReadableStream<Uint8Array>({ pull: (c) => c.enqueue(new Uint8Array(64 * 1024)) });
    const { bytes: got, over } = await readCapped(new Response(endless), 256 * 1024);
    expect(over).toBe(true);
    expect(got.byteLength).toBe(256 * 1024);
  });

  it("gives up on a body that outlasts the deadline", async () => {
    const stalled = new ReadableStream<Uint8Array>({ start: (c) => c.enqueue(new Uint8Array(10)) });
    await expect(readCapped(new Response(stalled), 1024, AbortSignal.timeout(50))).rejects.toBeTruthy();
  });

  it("hashes what it fetches, asking sized hosts for a card's width", async () => {
    const asked: string[] = [];
    const fetcher = serving({ "https://m.media-amazon.com/images/M/x@._V1_UX640_.jpg": image(IMAGES.jpeg, "image/jpeg") }, asked);
    const hashed = await fetchAndHash("https://m.media-amazon.com/images/M/x@._V1_.jpg", fetcher);
    expect(hashed).toMatchObject({ width: 40, height: 30 });
    expect(asked).toEqual(["https://m.media-amazon.com/images/M/x@._V1_UX640_.jpg"]);
  });
});

describe("a thing's preview", () => {
  it("keeps sources as https, on public hosts, at most 2,048 characters", () => {
    expect(previewSource("https://img.example/a.jpg")).toEqual({ src: "https://img.example/a.jpg", upgraded: false });
    expect(previewSource("http://img.example/a.jpg")).toEqual({ src: "https://img.example/a.jpg", upgraded: true });
    expect(previewSource("https://10.0.0.1/a.jpg")).toBeNull();
    expect(previewSource("data:image/png;base64,AAAA")).toBeNull();
    expect(previewSource(`https://img.example/${"a".repeat(2100)}.jpg`)).toBeNull();
  });

  it("references a link's offered image at its source, hashed, and stores no copy", async () => {
    const owner = await makePerson("linker");
    const stored = await putEntity(env, { mediaType: "text/uri-list", bytes: new TextEncoder().encode("https://glass.example/why-marbles-roll"), title: "Why marbles roll", ownerId: owner.id });
    await hashPreview(on, stored.entity, serving({ "https://glass.example/img/marbles.png": image(IMAGES.png, "image/png") }), "https://glass.example/img/marbles.png");
    const row = (await getEntity(env, stored.entity.id))!;
    expect(row).toMatchObject({ preview_src: "https://glass.example/img/marbles.png", preview_width: 40, preview_height: 30, preview_key: null });
    expect(row.preview_hash).toBeTruthy();
    expect(await env.BYTES.get(`preview/${row.id}/card`)).toBeNull();
    // A second call is a no-op.
    await hashPreview(on, row, serving({}));
    expect((await getEntity(env, row.id))!.preview_hash).toBe(row.preview_hash);
  });

  it("drops an http source that doesn't answer as https", async () => {
    const owner = await makePerson("insecure");
    const stored = await putEntity(env, { mediaType: "text/uri-list", bytes: new TextEncoder().encode("https://plain.example/"), ownerId: owner.id });
    await hashPreview(on, stored.entity, serving({}), "http://plain.example/a.jpg");
    expect((await getEntity(env, stored.entity.id))!.preview_src).toBeNull();
  });

  it("keeps the source when the hash can't be made, so the picture still shows", async () => {
    const owner = await makePerson("walled");
    const stored = await putEntity(env, { mediaType: "text/uri-list", bytes: new TextEncoder().encode("https://walled.example/"), ownerId: owner.id });
    await hashPreview(on, stored.entity, serving({ "https://walled.example/a.jpg": new Response("no", { status: 403 }) }), "https://walled.example/a.jpg");
    expect(await getEntity(env, stored.entity.id)).toMatchObject({ preview_src: "https://walled.example/a.jpg", preview_hash: null });
  });

  it("answers with the sized source as preview_url, and the hash beside it", async () => {
    const ada = await makePerson("ada");
    const movie = JSON.stringify({ "@context": "https://schema.org", "@type": "Movie", name: "Heat", image: "https://m.media-amazon.com/images/M/heat@._V1_.jpg" });
    const made = await call("POST", "/entities", { headers: ada.headers, body: { media_type: LD, subtype: "Movie", body: movie } });
    expect(made.status).toBe(201);
    const got = await call("GET", `/entities/${made.json.id}`, { headers: ada.headers });
    expect(got.json).toMatchObject({ preview_url: "https://m.media-amazon.com/images/M/heat@._V1_UX640_.jpg", preview_hash: null });
    // A collection's previews carry the same fields.
    const list = await call("POST", "/collections", { headers: ada.headers, body: { title: "Films", visibility: "private" } });
    await call("POST", `/collections/${list.json.id}/items`, { headers: ada.headers, body: { items: [{ entity_id: made.json.id }] } });
    const summary = await call("GET", `/collections/${list.json.id}`, { headers: ada.headers });
    expect((summary.json.previews as Json[])[0]).toMatchObject({ entity_id: made.json.id, preview_url: "https://m.media-amazon.com/images/M/heat@._V1_UX640_.jpg" });
  });

  it("hashes an uploaded image from its bytes and keeps serving the upload", async () => {
    const ada = await makePerson("uploader");
    const made = await call("POST", "/entities", { headers: ada.headers, body: { media_type: "image/webp", bytes_base64: IMAGES.webp } });
    const got = await call("GET", `/entities/${made.json.id}`, { headers: ada.headers });
    expect(got.json.preview_url).toMatch(/\/api\/entities\/.*\/preview$/);
    expect(got.json).toMatchObject({ preview_width: 40, preview_height: 30 });
    expect(got.json.preview_hash).toBeTruthy();
  });

  it("sends a collection's share image to a fetched cover's source", async () => {
    const ada = await makePerson("sharer");
    const list = await call("POST", "/collections", { headers: ada.headers, body: { title: "Books", visibility: "private" } });
    const book = JSON.stringify({ "@context": "https://schema.org", "@type": "Book", name: "Tigana", image: "https://covers.openlibrary.org/b/id/1-L.jpg" });
    const added = await call("POST", `/collections/${list.json.id}/items`, { headers: ada.headers, body: { items: [{ entity: { media_type: LD, subtype: "Book", body: book } }] } });
    const entityId = (added.json.added as { entity: { id: string } }[])[0]!.entity.id;
    await call("PATCH", `/collections/${list.json.id}`, { headers: ada.headers, body: { cover_entity_id: entityId } });
    const card = await call("GET", `/collections/${list.json.id}/og.png`, { headers: ada.headers });
    expect(card.status).toBe(302);
    expect(card.headers.get("location")).toBe("https://covers.openlibrary.org/b/id/1-L.jpg");
  });
});

describe("the backfill", () => {
  const token = { ...env, BACKFILL_TOKEN: "backfill-test-token" };
  const admin = (method: string, path: string, e: typeof env = token) =>
    adminPreviews.request(`https://menagerie.test/admin/previews/${path}`, { method, headers: { authorization: "Bearer backfill-test-token" } }, e);

  it("answers only to the token, and not at all when none is set", async () => {
    expect((await admin("GET", "report", env)).status).toBe(404);
    expect((await adminPreviews.request("https://menagerie.test/admin/previews/report", { headers: { authorization: "Bearer wrong" } }, token)).status).toBe(404);
  });

  it("hashes stored copies, finds their sources, and deletes only fetched copies with a source", async () => {
    const owner = await makePerson("backfill");
    const put = async (body: string, subtype: string) => (await putEntity(env, { mediaType: LD, subtype, bytes: new TextEncoder().encode(body), ownerId: owner.id })).entity;
    // A copy fetched before plan 29, its source named in the body.
    const fetched = await put(JSON.stringify({ "@type": "Book", name: "Copied", image: "https://covers.openlibrary.org/b/id/2-L.jpg" }), "Book");
    // A copy whose source can't be found again.
    const orphan = await put(JSON.stringify({ "@type": "Product", name: "Orphan" }), "Product");
    for (const row of [fetched, orphan]) {
      await env.BYTES.put(`preview/${row.id}/card`, bytes(IMAGES.jpeg), { httpMetadata: { contentType: "image/jpeg" } });
      await env.DB.prepare("UPDATE entity SET preview_key = ? WHERE id = ?").bind(`preview/${row.id}/card`, row.id).run();
    }

    let next: string | null = "";
    while (next !== null) {
      const res = await admin("POST", `hash?after=${next}&limit=2`);
      expect(res.status).toBe(200);
      next = ((await res.json()) as { next: string | null }).next;
    }
    expect(await getEntity(env, fetched.id)).toMatchObject({ preview_src: "https://covers.openlibrary.org/b/id/2-L.jpg", preview_width: 40 });
    expect((await getEntity(env, fetched.id))!.preview_hash).toBeTruthy();
    expect(await getEntity(env, orphan.id)).toMatchObject({ preview_src: null, preview_width: 40 });

    const report = (await (await admin("GET", "report")).json()) as { kept_copies: { id: string }[] };
    expect(report.kept_copies.map((k) => k.id)).toContain(orphan.id);

    expect((await admin("POST", "delete")).status).toBe(400);
    const deleted = (await (await admin("POST", "delete?confirm=yes&limit=50")).json()) as { ids: string[] };
    expect(deleted.ids).toContain(fetched.id);
    expect(deleted.ids).not.toContain(orphan.id);
    expect(await env.BYTES.get(`preview/${fetched.id}/card`)).toBeNull();
    expect(await env.BYTES.get(`preview/${orphan.id}/card`)).not.toBeNull();
    expect(await getEntity(env, fetched.id)).toMatchObject({ preview_key: null });
  });
});
