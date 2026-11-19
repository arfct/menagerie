import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { anchorsOf, pictureBehind, pictureFromLinks, readAnchor, serializeAnchor, syncAnchors } from "../src/entities/anchors";
import { backfillAnchors } from "../src/entities/backfill";
import { rememberMapsPreview } from "../src/entities/page";
import { getEntity, putEntity } from "../src/entities/store";
import { LD_JSON } from "../src/entities/types";
import { IMAGES } from "./fixtures/images";

// Plan 64: a thing with links takes the picture of its primary link with
// one that loads, never left blank while a link has a picture, and that
// link keeps the picture's blurred thumbnail for its card.

const on = { ...env, PREVIEW_FETCH: "1" };
const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const jpeg = () => new Response(bytes(IMAGES.jpeg), { headers: { "content-type": "image/jpeg" } });
const avif = () => new Response(bytes(IMAGES.avif), { headers: { "content-type": "image/avif" } });

const DEAD = "https://s3-media0.fl.yelpcdn.com/bphoto/dead/o.jpg";
const LIVE = "https://hardycoffee.example/hero.jpg";
const ODD = "https://odd.example/hero.avif";
// Google sizes its photos in the URL; the card width asks for `=w640-k-no`.
const MAPS_PHOTO = "https://lh3.googleusercontent.com/p/maps-photo=w640";

/** Serves the given pictures and records what was asked; anything else is a 404. */
function serving(routes: Record<string, () => Response>, asked: string[] = []): typeof fetch {
  return async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    asked.push(url);
    return routes[url]?.() ?? new Response("not found", { status: 404 });
  };
}

let n = 0;
async function place(extra: Record<string, unknown> = {}, aliases: string[] = []) {
  const id = `pictures-${++n}`;
  const body = JSON.stringify({ "@context": "https://schema.org", "@type": "Place", name: `Place ${n}`, identifier: id, ...extra });
  const { entity } = await putEntity(env, { mediaType: LD_JSON, subtype: "Place", bytes: new TextEncoder().encode(body), title: `Place ${n}`, aliases, ownerId: "someone" });
  return entity;
}

/** Keeps anchors as a sync would have read them: kind, picture, position order. */
async function links(entityId: string, rows: { url: string; kind?: string; image?: string | null; canonical?: number }[]) {
  const now = new Date().toISOString();
  for (const [i, r] of rows.entries()) {
    await env.DB.prepare("INSERT INTO entity_anchor (entity_id, url, kind, position, site_name, image_src, fetched_at, created_at, canonical) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(entityId, r.url, r.kind ?? "web", i, "Site", r.image ?? null, now, now, r.canonical ?? 1)
      .run();
  }
}

describe("a thing's picture from its links", () => {
  it("passes over a link with no picture and one whose picture is dead, and takes the next", async () => {
    const e = await place();
    await links(e.id, [
      { url: "https://www.yelp.com/biz/none" },
      { url: "https://www.yelp.com/biz/dead", kind: "yelp", image: DEAD },
      { url: "https://hardycoffee.example/", image: LIVE },
    ]);
    const asked: string[] = [];
    await pictureFromLinks(on, e, await anchorsOf(env, e.id), serving({ [LIVE]: jpeg }, asked));

    const row = (await getEntity(env, e.id))!;
    expect(row).toMatchObject({ preview_src: LIVE, preview_origin: "page", preview_width: 40, preview_height: 30 });
    expect(row.preview_hash).toBeTruthy();
    const kept = await anchorsOf(env, e.id);
    expect(kept.map((a) => a.image_hash)).toEqual([null, "", row.preview_hash]);
    // The picture is fetched once: its hash goes to the link and the thing together.
    expect(asked.filter((u) => u === LIVE)).toHaveLength(1);
    // The card shows the hash; a dead mark is not one.
    expect(serializeAnchor(kept[2]!, null).image_hash).toBe(row.preview_hash);
    expect(serializeAnchor(kept[1]!, null).image_hash).toBeNull();
    // Done: nothing left to try.
    expect(pictureBehind(row, kept)).toBe(false);
  });

  it("keeps the blurred thumbnail on the primary link even when the thing's own data names its picture", async () => {
    const own = "https://hardycoffee.example/own.jpg";
    const e = await place({ image: own });
    await on.DB.prepare("UPDATE entity SET preview_src = ?, preview_origin = 'data' WHERE id = ?").bind(own, e.id).run();
    await links(e.id, [{ url: "https://hardycoffee.example/", image: LIVE }]);
    await pictureFromLinks(on, e, await anchorsOf(env, e.id), serving({ [LIVE]: jpeg }));
    expect((await getEntity(env, e.id))!.preview_src).toBe(own);
    expect((await anchorsOf(env, e.id))[0]!.image_hash).toBeTruthy();
  });

  it("takes a picture that won't hash only when no later link's will", async () => {
    const a = await place();
    await links(a.id, [
      { url: "https://odd.example/", image: ODD },
      { url: "https://hardycoffee.example/", image: LIVE },
    ]);
    await pictureFromLinks(on, a, await anchorsOf(env, a.id), serving({ [ODD]: avif, [LIVE]: jpeg }));
    expect((await getEntity(env, a.id))!.preview_src).toBe(LIVE);

    const b = await place();
    await links(b.id, [{ url: "https://odd.example/", image: ODD }]);
    await pictureFromLinks(on, b, await anchorsOf(env, b.id), serving({ [ODD]: avif }));
    expect((await getEntity(env, b.id))!).toMatchObject({ preview_src: ODD, preview_hash: null });
    const kept = (await anchorsOf(env, b.id))[0]!;
    expect(kept.image_hash).toBe("~");
    expect(serializeAnchor(kept, null).image_hash).toBeNull();
  });

  it("leaves out links no source recognized", async () => {
    const e = await place();
    await links(e.id, [{ url: "https://loose.example/", image: LIVE, canonical: 0 }]);
    await pictureFromLinks(on, e, await anchorsOf(env, e.id), serving({ [LIVE]: jpeg }));
    expect((await getEntity(env, e.id))!.preview_src).toBeNull();
  });

  it("tries a dead picture again when its link is read again", async () => {
    const e = await place();
    const url = "https://www.wikipedia.example/";
    await links(e.id, [{ url, image: DEAD }]);
    await pictureFromLinks(on, e, await anchorsOf(env, e.id), serving({}));
    expect((await anchorsOf(env, e.id))[0]!.image_hash).toBe("");
    const html = `<html><head><title>Hardy</title><meta property="og:image" content="${DEAD}"></head></html>`;
    await readAnchor(on, e.id, { kind: "web", url, site: "Site" }, serving({ [url]: () => new Response(html, { headers: { "content-type": "text/html" } }) }), { refresh: true });
    expect((await anchorsOf(env, e.id))[0]!.image_hash).toBeNull();
  });
});

describe("a place whose Maps page is named only by an alias", () => {
  it("takes the Maps photo when its links are synced", async () => {
    const cid = "1234567890123456789";
    await rememberMapsPreview(env, cid, { name: "Katy's Place", image: MAPS_PHOTO });
    const e = await place({}, [`https://maps.google.com/?cid=${cid}`]);
    await syncAnchors(on, e, [`https://maps.google.com/?cid=${cid}`], serving({ [`${MAPS_PHOTO}-k-no`]: jpeg }));
    const row = (await getEntity(env, e.id))!;
    expect(row).toMatchObject({ page_url: `https://maps.google.com/?cid=${cid}`, preview_src: MAPS_PHOTO, preview_origin: "page" });
    expect(row.preview_hash).toBeTruthy();
    expect((await anchorsOf(env, e.id))[0]).toMatchObject({ kind: "google-maps", image_src: MAPS_PHOTO, image_hash: row.preview_hash });
  });
});

describe("the backfill", () => {
  it("finds a blank thing whose links have pictures, and fills it", async () => {
    const e = await place();
    await links(e.id, [{ url: "https://hardycoffee.example/", image: LIVE }]);
    const dry = await backfillAnchors(env, { dry: true, limit: 25 });
    expect(dry.behind).toContain(e.id);
    let cursor: string | null | undefined = undefined;
    do {
      const r = await backfillAnchors(on, { cursor, limit: 25, fetcher: serving({ [LIVE]: jpeg }) });
      cursor = r.cursor;
    } while (cursor);
    expect((await getEntity(env, e.id))!.preview_src).toBe(LIVE);
    expect((await backfillAnchors(env, { dry: true, limit: 25 })).behind).not.toContain(e.id);
  });
});
