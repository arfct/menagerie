import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { upgradeAnchor } from "../src/entities/anchors";
import { getEntity } from "../src/entities/store";
import { chooseLink } from "../src/collections/routes";
import { call, makePerson, type Json } from "./helpers";
import { IMAGES } from "./fixtures/images";

// Plan 65: a collection's admin picks which of a thing's links gives its
// item the picture in that collection, and only there.

const LD = "application/ld+json";
const OWN = "https://place.example/own.jpg";
const WIKI = "https://images.example/hardy.jpg";
const SITE = "https://hardycoffee.example/hero.jpg";
const LOOSE = "https://blog.example/hardy.jpg";
const DEAD = "https://dead.example/gone.jpg";
// A ThumbHash's shape: base64; the test only checks it is passed through.
const HASH = "1QcSHQRnh493V4dIh4eXh1h4kJUI";

type Item = { id: string; entity: { id: string; preview_url: string | null }; image: string | null; image_hash: string | null; image_width: number | null; image_height: number | null; link: string | null };
type Summary = Json & { items: Item[]; previews: { entity_id: string; preview_url: string | null; preview_hash: string | null }[]; cover_url: string | null };

let n = 0;
/** A place in two of ada's collections, with links as a sync would have read them. */
async function placeInTwo(base: string) {
  const ada = await makePerson(base);
  const name = `Hardy Coffee ${++n} ${base}`;
  const place = { media_type: LD, subtype: "Place", body: JSON.stringify({ "@context": "https://schema.org", "@type": "Place", name, image: OWN }) };
  const ids: string[] = [];
  const items: Item[] = [];
  for (const title of ["Coffee", "Mornings"]) {
    const id = (await call("POST", "/collections", { headers: ada.headers, body: { title, visibility: "private" } })).json.id as string;
    const added = await call("POST", `/collections/${id}/items`, { headers: ada.headers, body: { items: [{ entity: place }] } });
    ids.push(id);
    items.push((added.json.added as Item[])[0]!);
  }
  const entityId = items[0]!.entity.id;
  const now = new Date().toISOString();
  const rows = [
    { url: "https://en.wikipedia.org/wiki/Hardy", kind: "wikipedia", image: WIKI, hash: null, w: 800, h: 600, canonical: 1 },
    { url: "https://hardycoffee.example/", kind: "web", image: SITE, hash: HASH, w: 1200, h: 630, canonical: 1 },
    { url: "https://blog.example/hardy", kind: "web", image: LOOSE, hash: null, w: null, h: null, canonical: 0 },
    { url: "https://www.yelp.com/biz/hardy-coffee", kind: "yelp", image: null, hash: null, w: null, h: null, canonical: 1 },
    { url: "https://dead.example/", kind: "web", image: DEAD, hash: "", w: null, h: null, canonical: 1 },
  ];
  for (const [i, r] of rows.entries()) {
    await env.DB.prepare("INSERT INTO entity_anchor (entity_id, url, kind, position, site_name, image_src, image_hash, image_width, image_height, fetched_at, created_at, canonical) VALUES (?, ?, ?, ?, 'Site', ?, ?, ?, ?, ?, ?, ?)")
      .bind(entityId, r.url, r.kind, i, r.image, r.hash, r.w, r.h, now, now, r.canonical)
      .run();
  }
  return { ada, ids, items, entityId };
}

const read = async (id: string, headers: Record<string, string>) => (await call("GET", `/collections/${id}`, { headers })).json as Summary;
const patch = (id: string, itemId: string, headers: Record<string, string>, body: Json) => call("PATCH", `/collections/${id}/items/${itemId}`, { headers, body });

describe("a link's picture for one item", () => {
  it("changes the item's picture in that collection only, and resets", async () => {
    const { ada, ids, items, entityId } = await placeInTwo("chooser");
    const [here, there] = ids as [string, string];
    const shared = (await getEntity(env, entityId))!.preview_src;
    expect(shared).toBe(OWN);

    const res = await patch(here, items[0]!.id, ada.headers, { link: "https://hardycoffee.example/" });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ link: "https://hardycoffee.example/", image_hash: HASH, image_width: 1200, image_height: 630 });
    expect(res.json.image).toContain("hardycoffee.example/hero.jpg");

    // Here: the item, the mosaic, and the cover take the link's picture, with its blur.
    let s = await read(here, ada.headers);
    expect(s.items[0]!.image).toContain("hardycoffee.example/hero.jpg");
    expect(s.previews[0]).toMatchObject({ entity_id: entityId, preview_hash: HASH });
    expect(s.previews[0]!.preview_url).toContain("hardycoffee.example/hero.jpg");
    await patch(here, items[0]!.id, ada.headers, { cover: true });
    s = await read(here, ada.headers);
    expect(s.cover_url).toContain("hardycoffee.example/hero.jpg");
    const card = await call("GET", `/collections/${here}/og.png`, { headers: ada.headers });
    expect(card.status).toBe(302);
    expect(card.headers.get("location")).toContain("hardycoffee.example/hero.jpg");

    // There, and the thing itself: unchanged.
    const t = await read(there, ada.headers);
    expect(t.items[0]).toMatchObject({ image: null, link: null });
    expect(t.previews[0]!.preview_url).toContain("place.example/own.jpg");
    expect((await getEntity(env, entityId))!.preview_src).toBe(shared);

    // Null goes back to the thing's picture.
    const reset = await patch(here, items[0]!.id, ada.headers, { link: null });
    expect(reset.json).toMatchObject({ image: null, link: null, image_hash: null });
    s = await read(here, ada.headers);
    expect(s.previews[0]!.preview_url).toContain("place.example/own.jpg");
    expect(s.cover_url).toContain("place.example/own.jpg");
  });

  it("takes a link no source recognized, and refuses links it can't use", async () => {
    const { ada, ids, items } = await placeInTwo("loose");
    const id = ids[0]!;
    const item = items[0]!.id;
    const loose = await patch(id, item, ada.headers, { link: "https://blog.example/hardy" });
    expect(loose.status).toBe(200);
    expect(loose.json.image).toContain("blog.example/hardy.jpg");
    // Not the thing's link, no picture, a dead picture, and both kinds of picture at once.
    expect((await patch(id, item, ada.headers, { link: "https://elsewhere.example/" })).status).toBe(400);
    expect((await patch(id, item, ada.headers, { link: "https://www.yelp.com/biz/hardy-coffee" })).status).toBe(400);
    expect((await patch(id, item, ada.headers, { link: "https://dead.example/" })).status).toBe(400);
    expect((await patch(id, item, ada.headers, { link: "https://hardycoffee.example/", image: "https://example.com/mine.jpg" })).status).toBe(400);
    // The refusals left the choice as it was.
    expect((await read(id, ada.headers)).items[0]!.link).toBe("https://blog.example/hardy");
  });

  it("falls back to the thing's picture when the link goes, and keeps the choice when the link is upgraded", async () => {
    const { ada, ids, items, entityId } = await placeInTwo("fallback");
    const id = ids[0]!;
    await patch(id, items[0]!.id, ada.headers, { link: "https://en.wikipedia.org/wiki/Hardy" });
    await env.DB.prepare("DELETE FROM entity_anchor WHERE entity_id = ? AND url = ?").bind(entityId, "https://en.wikipedia.org/wiki/Hardy").run();
    let s = await read(id, ada.headers);
    expect(s.items[0]).toMatchObject({ image: null, link: null });
    expect(s.previews[0]!.preview_url).toContain("place.example/own.jpg");

    // A loose Yelp link that a source recognizes becomes the canonical one; the choice follows it.
    const loose = "https://yelp.com/biz/hardy-roasters?osq=coffee";
    const now = new Date().toISOString();
    await env.DB.prepare("INSERT INTO entity_anchor (entity_id, url, kind, position, site_name, image_src, fetched_at, created_at, canonical) VALUES (?, ?, 'web', 9, 'yelp.com', ?, ?, ?, 0)").bind(entityId, loose, SITE, now, now).run();
    await patch(id, items[0]!.id, ada.headers, { link: loose });
    const upgraded = await upgradeAnchor(env, (await getEntity(env, entityId))!, { url: loose, canonical: 0 });
    expect(upgraded).toBe("https://www.yelp.com/biz/hardy-roasters");
    // The upgrade clears the link's picture until it is read again; give it the source's.
    await env.DB.prepare("UPDATE entity_anchor SET image_src = ? WHERE entity_id = ? AND url = ?").bind(SITE, entityId, upgraded).run();
    s = await read(id, ada.headers);
    expect(s.items[0]!.link).toBe(upgraded);
    expect(s.items[0]!.image).toContain("hardycoffee.example/hero.jpg");
  });

  it("needs admin, and an own picture by address replaces the chosen link", async () => {
    const { ada, ids, items } = await placeInTwo("admin");
    const id = ids[0]!;
    const bo = await makePerson("editor");
    await call("POST", `/collections/${id}/grants`, { headers: ada.headers, body: { principal_kind: "person", principal_id: bo.handle, role: "edit" } });
    expect((await patch(id, items[0]!.id, bo.headers, { link: "https://hardycoffee.example/" })).status).toBe(403);

    await patch(id, items[0]!.id, ada.headers, { link: "https://hardycoffee.example/" });
    const own = await patch(id, items[0]!.id, bo.headers, { image: "https://example.com/mine.jpg" });
    expect(own.status).toBe(200);
    expect(own.json).toMatchObject({ link: null, image_hash: null });
    expect(own.json.image).toContain("example.com/mine.jpg");
  });

  it("hashes a chosen picture that was never hashed, once", async () => {
    const { entityId } = await placeInTwo("hasher");
    const asked: string[] = [];
    const jpeg = Uint8Array.from(atob(IMAGES.jpeg), (c) => c.charCodeAt(0));
    const fetcher: typeof fetch = async (input) => {
      const url = String(input instanceof Request ? input.url : input);
      asked.push(url);
      return url === WIKI ? new Response(jpeg, { headers: { "content-type": "image/jpeg" } }) : new Response("no", { status: 404 });
    };
    const pending: Promise<unknown>[] = [];
    const ctx = { waitUntil: (p: Promise<unknown>) => void pending.push(p) };
    const on = { ...env, PREVIEW_FETCH: "1" };
    expect(await chooseLink(on, ctx, entityId, "https://en.wikipedia.org/wiki/Hardy", fetcher)).toBe("https://en.wikipedia.org/wiki/Hardy");
    await Promise.all(pending);
    const hash = await env.DB.prepare("SELECT image_hash FROM entity_anchor WHERE entity_id = ? AND url = ?").bind(entityId, "https://en.wikipedia.org/wiki/Hardy").first<{ image_hash: string | null }>();
    expect(hash?.image_hash).toBeTruthy();
    // Chosen again: already hashed, so nothing is fetched.
    await chooseLink(on, ctx, entityId, "https://en.wikipedia.org/wiki/Hardy", fetcher);
    expect(asked).toEqual([WIKI]);
  });
});
