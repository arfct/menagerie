import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anchorSource, anchorsOf, ratingOf, serializeAnchor, syncAnchors, type AnchorRow } from "../src/entities/anchors";
import { googleComposite } from "../src/images/collage";
import { getEntity, putEntity } from "../src/entities/store";
import { LD_JSON } from "../src/entities/types";
import { resolveHint } from "../src/resolvers";
import { kgResolver } from "../src/resolvers/kg";
import { call, makePerson, type Json } from "./helpers";

// Plan 50: the links that define a thing and supply its data. A Knowledge
// Graph link becomes a thing of the type the caller expects; a thing keeps
// its links with what their previews said; someone who holds a thing can
// anchor it to a known source and take off what they added.

const FETCHER = "https://fetcher.test/fetch";
const relayed = { ...env, OG_FETCHER_URL: FETCHER, OG_FETCHER_TOKEN: "t0ken" };
const KG = "/g/11lldwwgwt";
const KG_URL = `https://www.google.com/search?kgmid=${KG}`;
const SHORT = "https://share.google/jVQmRVtwbfKhBnZMr";
const POSTER = "https://dimg-pa.googleapis.com/ic/poster.png?sig=x";

/** Google's preview page for the film, as the fetcher reads it with Apple's link-preview request. */
const kgHtml = (title = "Coyote vs. Acme") =>
  `<meta content="website" property="og:type"><meta content="www.google.com" property="og:site_name"><meta content="${title}" property="og:title">` +
  `<meta content="Wile E. Coyote teams up with a personal injury attorney to sue ACME." property="og:description">` +
  `<meta content="https://dimg-pa.googleapis.com/ic/square.png?sig=y" property="og:image"><meta content="${POSTER}" name="twitter:image">`;

/** share.google's two redirects, then the fetcher for Google's pages; anything else refused. */
function world(opts: { kgTitle?: string } = {}, log: string[] = []): typeof fetch {
  return async (input, init) => {
    const url = String(input);
    log.push(url);
    if (url === SHORT) return new Response(null, { status: 302, headers: { location: "https://www.google.com/share.google?q=jVQmRVtwbfKhBnZMr" } });
    if (url === "https://www.google.com/share.google?q=jVQmRVtwbfKhBnZMr") return new Response(null, { status: 301, headers: { location: `https://www.google.com/search?kgmid=${KG}&hl=en-US&q=Coyote+vs.+Acme&shem=x&kgs=68c97b4fdc3bbca2` } });
    if (url === FETCHER) {
      const asked = JSON.parse(String(init?.body)) as { url: string };
      log.push(`relay:${asked.url}`);
      if (asked.url.startsWith("https://www.google.com/search?kgmid=")) return Response.json({ final_url: asked.url.replace("/search", "/knowledgegraphshares"), status: 200, content_type: "text/html", html: kgHtml(opts.kgTitle) });
      return Response.json({ error: "fetch" }, { status: 422 });
    }
    throw new TypeError(`fetch failed: ${url}`);
  };
}

/** A film of its own: each gets distinct bytes, so no two tests' films merge by content. */
let films = 0;
const film = (name: string, aliases: string[]) =>
  putEntity(env, { mediaType: LD_JSON, subtype: "Movie", bytes: new TextEncoder().encode(JSON.stringify({ "@context": "https://schema.org", "@type": "Movie", name, identifier: `test-${++films}` })), title: name, aliases, ownerId: "someone" });

// Nothing here reaches the network: background syncs after an add read through this world too.
beforeEach(() => vi.stubGlobal("fetch", world()));
afterEach(() => vi.unstubAllGlobals());

describe("anchor sources", () => {
  it("keeps each known source in its canonical form, with the identifier it names", () => {
    // Only the URL, by the id alone, as Google's own og:url names it; never a kg: identifier.
    expect(anchorSource(`https://www.google.com/search?q=Coyote+vs.+Acme&kgmid=${KG}&shem=x&utm_source=y`)).toEqual({ kind: "google-kg", url: KG_URL, site: "Google" });
    expect(anchorSource("https://maps.google.com/?cid=123456")).toMatchObject({ kind: "google-maps", url: "https://maps.google.com/?cid=123456" });
    expect(anchorSource("https://m.yelp.com/biz/tartine-bakery-san-francisco?osq=bread")).toMatchObject({ kind: "yelp", url: "https://www.yelp.com/biz/tartine-bakery-san-francisco" });
    expect(anchorSource("https://en.m.wikipedia.org/wiki/Coyote_vs._Acme#Plot")).toMatchObject({ kind: "wikipedia", url: "https://en.wikipedia.org/wiki/Coyote_vs._Acme" });
    expect(anchorSource("https://www.imdb.com/title/tt11145118/?ref_=x")).toEqual({ kind: "imdb", url: "https://www.imdb.com/title/tt11145118/", site: "IMDb", alias: "imdb:tt11145118" });
    expect(anchorSource("https://openlibrary.org/works/OL45804W/Fantastic_Mr_Fox")).toMatchObject({ kind: "openlibrary", alias: "olwork:OL45804W" });
    expect(anchorSource("https://www.tripadvisor.co.uk/Restaurant_Review-g60713-d360367-Reviews-or10-Tartine_Bakery-San_Francisco_California.html?m=1")).toEqual({ kind: "tripadvisor", url: "https://www.tripadvisor.com/Restaurant_Review-g60713-d360367-Reviews-Tartine_Bakery-San_Francisco_California.html", site: "Tripadvisor" });
    expect(anchorSource("https://m.tripadvisor.com/Hotel_Review-g60713-d81343-Reviews.html")).toMatchObject({ kind: "tripadvisor", url: "https://www.tripadvisor.com/Hotel_Review-g60713-d81343-Reviews.html" });
    expect(anchorSource("https://www.tripadvisor.com/Tourism-g60713-San_Francisco_California-Vacations.html")).toBeNull();
    expect(anchorSource("https://www.opentable.com/r/State-Bird-Provisions-San-Francisco?corrid=x&p=2")).toEqual({ kind: "opentable", url: "https://www.opentable.com/r/state-bird-provisions-san-francisco", site: "OpenTable" });
    expect(anchorSource("https://opentable.co.uk/restaurant/profile/1779/reserve")).toMatchObject({ kind: "opentable", url: "https://www.opentable.co.uk/restaurant/profile/1779" });
    expect(anchorSource("https://www.opentable.com/s?term=bakery")).toBeNull();
    expect(anchorSource("https://example.com/coyote")).toBeNull();
    expect(anchorSource("https://www.google.com/search?q=coyote")).toBeNull();
  });
});

describe("Knowledge Graph links", () => {
  it("become a thing of the type the caller expects, from Google's preview, known by Google's URL alone", async () => {
    const log: string[] = [];
    const [c] = await resolveHint(relayed, null, { type: LD_JSON, hint: { url: SHORT, expect: { subtype: "Movie" } } }, { fetcher: world({}, log) });
    expect(c).toMatchObject({ subtype: "Movie", title: "Coyote vs. Acme", aliases: [KG_URL], page: { url: KG_URL, site_name: "Google" } });
    expect(c!.entity_input!.image).toBe(POSTER);
    expect(JSON.parse(c!.entity_input!.body)).toMatchObject({ "@type": "Movie", name: "Coyote vs. Acme", sameAs: KG_URL, image: POSTER });
    // Google's page goes through the fetcher, never the Worker's own fetch.
    expect(log).toContain(`relay:${KG_URL}`);
  });

  it("steps aside without a type, for a place, and for a preview of something else", async () => {
    expect(kgResolver.accepts(LD_JSON, null, { url: SHORT })).toBe(false);
    expect(kgResolver.accepts(LD_JSON, null, { url: SHORT, expect: { subtype: "Place" } })).toBe(false);
    expect(kgResolver.accepts(LD_JSON, null, { url: "https://maps.app.goo.gl/abc", expect: { subtype: "Movie" } })).toBe(false);
    expect(kgResolver.accepts(LD_JSON, "Book", { url: KG_URL })).toBe(true);
    // A wrong id shows another thing's preview, and a link Google can't place shows its search page: neither is the film.
    // Each with an id of its own, so neither reads the film's preview from the page cache.
    for (const [i, title] of ["Collier de Perles ivoire", "🔎 Coyote vs. Acme - Google Search", "Google Search"].entries()) {
      const out = await kgResolver.resolve({ env: relayed, viewer: null, fetcher: world({ kgTitle: title }), snapshot: async () => null, wanted: "Movie" }, { url: `https://www.google.com/search?kgmid=/g/11other${i}&q=Coyote+vs.+Acme` });
      expect(out).toEqual([]);
    }
  });

  it("the same link resolved again is the stored thing, by its URL", async () => {
    const kgmid = "/g/11againfilm";
    const p = await makePerson("resolver");
    const list = (await call("POST", "/collections", { headers: p.headers, body: { title: "Films" } })).json;
    const { entity } = await film("Coyote vs. Acme", [`https://www.google.com/search?kgmid=${kgmid}`]);
    await call("POST", `/collections/${list.id}/items`, { headers: p.headers, body: { items: [{ entity_id: entity.id }] } });
    const res = await call("POST", "/entities/resolve", { headers: p.headers, env: relayed as typeof env, body: { type: LD_JSON, hint: { url: `https://www.google.com/search?q=Coyote+vs.+Acme&kgmid=${kgmid}`, expect: { subtype: "Movie" } } } });
    expect((res.json.candidates as Json[])[0]).toMatchObject({ entity_id: entity.id });
  });
});

describe("a thing's anchors", () => {
  it("are kept from its data, read through the fetcher, shown on its page, and its picture is the first one's", async () => {
    const kgmid = "/g/11anchorfilm";
    const url = `https://www.google.com/search?kgmid=${kgmid}`;
    const { entity } = await film("Coyote vs. Acme", [url]);
    await syncAnchors(relayed, (await getEntity(env, entity.id))!, [url], world());
    const [kept] = await anchorsOf(env, entity.id);
    expect(kept).toMatchObject({ url, kind: "google-kg", site_name: "Google", title: "Coyote vs. Acme", image_src: POSTER, added_by: null });
    expect(await getEntity(env, entity.id)).toMatchObject({ preview_src: POSTER, preview_origin: "page" });
    const shown = await call("GET", `/entities/${entity.id}`);
    expect((shown.json.anchors as Json[])[0]).toMatchObject({ url, kind: "google-kg", domain: "google.com", site_name: "Google", title: "Coyote vs. Acme", description: "Wile E. Coyote teams up with a personal injury attorney to sue ACME.", removable: false });
  });

  it("can be added by someone who holds the thing, from a known source only, and taken off by them", async () => {
    const owner = await makePerson("anchorer");
    const other = await makePerson("bystander");
    const list = (await call("POST", "/collections", { headers: owner.headers, body: { title: "Films", visibility: "public" } })).json;
    const { entity } = await film("Coyote vs. Acme", ["https://www.google.com/search?kgmid=/g/11holdsfilm"]);
    await call("POST", `/collections/${list.id}/items`, { headers: owner.headers, body: { items: [{ entity_id: entity.id }] } });
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const u = String(input);
      // Wikipedia is read from its REST summary (plans/55), which gives the lead's first lines too.
      if (u === "https://en.wikipedia.org/api/rest_v1/page/summary/Coyote_vs._Acme") return Response.json({ title: "Coyote vs. Acme", extract: "Coyote vs. Acme is an American live-action animated comedy film.", thumbnail: { source: "https://upload.wikimedia.org/coyote.jpg", width: 320, height: 474 } });
      throw new TypeError("fetch failed");
    });
    const wiki = "https://en.m.wikipedia.org/wiki/Coyote_vs._Acme?useskin=x";
    expect((await call("POST", `/entities/${entity.id}/anchors`, { headers: other.headers, body: { url: wiki } })).status).toBe(403);
    expect((await call("POST", `/entities/${entity.id}/anchors`, { headers: owner.headers, body: { url: "https://example.com/coyote" } })).status).toBe(400);
    const added = await call("POST", `/entities/${entity.id}/anchors`, { headers: owner.headers, body: { url: wiki } });
    expect(added.status).toBe(201);
    expect(added.json).toMatchObject({ url: "https://en.wikipedia.org/wiki/Coyote_vs._Acme", kind: "wikipedia", site_name: "Wikipedia", title: "Coyote vs. Acme", description: "Coyote vs. Acme is an American live-action animated comedy film.", image_url: expect.stringContaining("upload.wikimedia.org"), removable: true });
    // The same link can't anchor a second thing.
    const { entity: second } = await film("Another film", ["https://www.google.com/search?kgmid=/g/11secondfilm"]);
    await call("POST", `/collections/${list.id}/items`, { headers: owner.headers, body: { items: [{ entity_id: second.id }] } });
    const clash = await call("POST", `/entities/${second.id}/anchors`, { headers: owner.headers, body: { url: wiki } });
    expect(clash.status).toBe(409);
    expect(clash.json.entity_id).toBe(entity.id);
    // Seen by someone else, it isn't theirs to take off; its adder can.
    expect(((await call("GET", `/entities/${entity.id}`, { headers: other.headers })).json.anchors as Json[]).find((a) => a.kind === "wikipedia")).toMatchObject({ removable: false });
    const path = `/entities/${entity.id}/anchors?url=${encodeURIComponent("https://en.wikipedia.org/wiki/Coyote_vs._Acme")}`;
    expect((await call("DELETE", path, { headers: other.headers })).status).toBe(404);
    expect((await call("DELETE", path, { headers: owner.headers })).status).toBe(204);
    expect(((await call("GET", `/entities/${entity.id}`)).json.anchors as Json[]).some((a) => a.kind === "wikipedia")).toBe(false);
  });

  it("an IMDb link adds its id to a film's identifiers, and not to a thing whose type doesn't take it", async () => {
    const owner = await makePerson("imdbadder");
    const list = (await call("POST", "/collections", { headers: owner.headers, body: { title: "Films" } })).json;
    const { entity } = await film("Coyote vs. Acme", ["https://www.google.com/search?kgmid=/g/11imdbfilm"]);
    await call("POST", `/collections/${list.id}/items`, { headers: owner.headers, body: { items: [{ entity_id: entity.id }] } });
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });
    expect((await call("POST", `/entities/${entity.id}/anchors`, { headers: owner.headers, body: { url: "https://www.imdb.com/title/tt11145118/" } })).status).toBe(201);
    expect((await call("GET", `/entities/${entity.id}`)).json.aliases).toContain("imdb:tt11145118");
  });
});

/** A Google composite's URL, built the way Google builds one: a protobuf of its tiles, layout, height, width, and background, base64url in the path. */
function compositeUrl(cells: string[], layout: number, height: number, width: number): string {
  const bytes: number[] = [];
  const varint = (n: number) => {
    while (n >= 0x80) {
      bytes.push((n & 0x7f) | 0x80);
      n = Math.floor(n / 128);
    }
    bytes.push(n);
  };
  const str = (field: number, v: string) => {
    const b = new TextEncoder().encode(v);
    varint(field * 8 + 2);
    varint(b.length);
    bytes.push(...b);
  };
  for (const c of cells) str(1, c);
  varint(2 * 8);
  varint(layout);
  varint(4 * 8);
  varint(height);
  varint(5 * 8);
  varint(width);
  str(6, "#FFFFFF");
  const b64 = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_");
  return `https://dimg-pa.googleapis.com/ic/${b64}.png?sig=x`;
}

describe("pictures that are matrices of pictures", () => {
  const tiles = [1, 2, 3, 4].map((n) => `https://encrypted-tbn0.gstatic.com/images?q=tbn:cell${n}`);

  it("reads a Google composite's tiles, size, and 2x2 matrix from its URL alone", () => {
    expect(googleComposite(compositeUrl(tiles, 4, 300, 300))).toEqual({ cells: tiles, layout: 4, width: 300, height: 300, grid: { rows: 2, cols: 2 } });
    // Six tiles at 615 by 321, as the link preview for Facebook's crawler has it: a composite, its first four in the matrix.
    const wide = googleComposite(compositeUrl([...tiles, ...tiles.slice(0, 2)], 4, 321, 615));
    expect(wide).toMatchObject({ width: 615, height: 321, grid: { rows: 2, cols: 2 } });
    expect(wide!.cells).toHaveLength(6);
    // Fewer than four tiles make no matrix; any other image isn't a composite.
    expect(googleComposite(compositeUrl(tiles.slice(0, 2), 4, 300, 300))!.grid).toBeNull();
    expect(googleComposite("https://upload.wikimedia.org/coyote.jpg")).toBeNull();
    expect(googleComposite("https://dimg-pa.googleapis.com/ic/not-a-payload!.png")).toBeNull();
  });

  it("shows an anchor's picture at the composite's true shape, over the page's own width tags", () => {
    const row = { entity_id: "e", url: KG_URL, kind: "google-kg", position: 0, site_name: "Google", title: "Coyote vs. Acme", description: null, rating: null, rating_count: null, fetched_at: null, added_by: null, created_at: "", image_src: compositeUrl(tiles, 4, 300, 300), image_width: 183, image_height: 275 } satisfies AnchorRow;
    expect(serializeAnchor(row, null)).toMatchObject({ image_width: 300, image_height: 300, image_grid: { rows: 2, cols: 2 } });
    expect(serializeAnchor({ ...row, image_src: "https://upload.wikimedia.org/coyote.jpg" }, null)).toMatchObject({ image_width: 183, image_height: 275, image_grid: null });
  });

  it("names the site's icon by its host, without www", () => {
    const row = { entity_id: "e", url: KG_URL, kind: "web", position: 0, site_name: null, title: null, description: null, rating: null, rating_count: null, fetched_at: null, added_by: null, created_at: "", image_src: null, image_width: null, image_height: null } satisfies AnchorRow;
    expect(serializeAnchor({ ...row, url: "https://www.yelp.com/biz/tartine" }, null).favicon_url).toBe("https://www.google.com/s2/favicons?domain=yelp.com&sz=64");
    expect(serializeAnchor({ ...row, url: "https://en.wikipedia.org/wiki/Coyote" }, null).favicon_url).toBe("https://www.google.com/s2/favicons?domain=en.wikipedia.org&sz=64");
  });
});

describe("a source's rating", () => {
  it("is read from the page's JSON-LD, as Yelp states it", () => {
    expect(ratingOf([{ "@type": "Restaurant", name: "Tartine", aggregateRating: { "@type": "AggregateRating", ratingValue: "4.4", reviewCount: 8123 } }])).toEqual({ rating: 4.4, rating_count: 8123 });
    expect(ratingOf([{ "@graph": [{ "@type": "LocalBusiness", aggregateRating: { ratingValue: 4.25, ratingCount: "12" } }] }])).toEqual({ rating: 4.3, rating_count: 12 });
    expect(ratingOf([{ "@type": "WebPage" }])).toEqual({ rating: null, rating_count: null });
  });

  it("a Yelp link added to a place reads through the fetcher when Yelp walls off the Worker, with its rating", async () => {
    const owner = await makePerson("yelper");
    const list = (await call("POST", "/collections", { headers: owner.headers, body: { title: "Bakeries" } })).json;
    const place = await putEntity(env, { mediaType: LD_JSON, subtype: "Place", bytes: new TextEncoder().encode(JSON.stringify({ "@context": "https://schema.org", "@type": "Place", name: "Tartine Bakery", address: "600 Guerrero St" })), title: "Tartine Bakery", aliases: [], ownerId: "someone" });
    await call("POST", `/collections/${list.id}/items`, { headers: owner.headers, body: { items: [{ entity_id: place.entity.id }] } });
    const yelp = "https://www.yelp.com/biz/tartine-bakery-san-francisco";
    const html = `<meta property="og:title" content="Tartine Bakery - San Francisco"><meta property="og:image" content="https://s3-media0.fl.yelpcdn.com/bphoto/tartine/o.jpg"><meta property="og:image:width" content="1000"><meta property="og:image:height" content="750"><script type="application/ld+json">{"@type":"Bakery","aggregateRating":{"ratingValue":4.4,"reviewCount":8123}}</script>`;
    const log: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = String(input);
      log.push(u);
      if (u === yelp) return new Response("Forbidden", { status: 403 });
      if (u === FETCHER) {
        const asked = JSON.parse(String(init?.body)) as { url: string };
        return asked.url === yelp ? Response.json({ final_url: yelp, status: 200, content_type: "text/html", html }) : Response.json({ error: "fetch" }, { status: 422 });
      }
      throw new TypeError("fetch failed");
    });
    const added = await call("POST", `/entities/${place.entity.id}/anchors`, { headers: owner.headers, env: relayed as typeof env, body: { url: "https://m.yelp.com/biz/tartine-bakery-san-francisco?osq=bakery" } });
    expect(added.status).toBe(201);
    expect(added.json).toMatchObject({ url: yelp, kind: "yelp", site_name: "Yelp", title: "Tartine Bakery - San Francisco", rating: 4.4, rating_count: 8123, image_width: 1000, image_height: 750, image_grid: null });
    expect(log).toContain(FETCHER);
  });

  it.each([
    ["Tripadvisor", "https://www.tripadvisor.co.uk/Restaurant_Review-g60713-d360367-Reviews-Tartine_Bakery-San_Francisco_California.html", "https://www.tripadvisor.com/Restaurant_Review-g60713-d360367-Reviews-Tartine_Bakery-San_Francisco_California.html", "tripadvisor", 4.5, 2210],
    ["OpenTable", "https://www.opentable.com/r/Tartine-Manufactory-San-Francisco?corrid=x", "https://www.opentable.com/r/tartine-manufactory-san-francisco", "opentable", 4.6, 1874],
  ])("a %s link added to a place is kept in its canonical form and read through the fetcher, with its rating", async (site, given, canonical, kind, rating, count) => {
    const owner = await makePerson(`${kind}-fan`);
    const list = (await call("POST", "/collections", { headers: owner.headers, body: { title: "Dinners" } })).json;
    const place = await putEntity(env, { mediaType: LD_JSON, subtype: "Place", bytes: new TextEncoder().encode(JSON.stringify({ "@context": "https://schema.org", "@type": "Place", name: `Tartine via ${site}`, address: "595 Alabama St" })), title: `Tartine via ${site}`, aliases: [], ownerId: "someone" });
    await call("POST", `/collections/${list.id}/items`, { headers: owner.headers, body: { items: [{ entity_id: place.entity.id }] } });
    const html = `<meta property="og:title" content="Tartine on ${site}"><meta property="og:image" content="https://media.example/${kind}.jpg"><script type="application/ld+json">{"@type":"Restaurant","aggregateRating":{"ratingValue":${rating},"reviewCount":${count}}}</script>`;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = String(input);
      if (u === canonical) return new Response("Forbidden", { status: 403 });
      if (u === FETCHER) {
        const asked = JSON.parse(String(init?.body)) as { url: string };
        return asked.url === canonical ? Response.json({ final_url: canonical, status: 200, content_type: "text/html", html }) : Response.json({ error: "fetch" }, { status: 422 });
      }
      throw new TypeError("fetch failed");
    });
    const added = await call("POST", `/entities/${place.entity.id}/anchors`, { headers: owner.headers, env: relayed as typeof env, body: { url: given } });
    expect(added.status).toBe(201);
    expect(added.json).toMatchObject({ url: canonical, kind, site_name: site, title: `Tartine on ${site}`, rating, rating_count: count });
  });
});
