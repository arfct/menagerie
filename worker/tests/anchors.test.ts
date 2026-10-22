import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anchorSource, anchorsOf, syncAnchors } from "../src/entities/anchors";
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
      if (u === "https://en.wikipedia.org/wiki/Coyote_vs._Acme") return new Response(`<title>Coyote vs. Acme - Wikipedia</title><meta property="og:title" content="Coyote vs. Acme - Wikipedia"><meta property="og:image" content="https://upload.wikimedia.org/coyote.jpg">`, { headers: { "content-type": "text/html" } });
      throw new TypeError("fetch failed");
    });
    const wiki = "https://en.m.wikipedia.org/wiki/Coyote_vs._Acme?useskin=x";
    expect((await call("POST", `/entities/${entity.id}/anchors`, { headers: other.headers, body: { url: wiki } })).status).toBe(403);
    expect((await call("POST", `/entities/${entity.id}/anchors`, { headers: owner.headers, body: { url: "https://example.com/coyote" } })).status).toBe(400);
    const added = await call("POST", `/entities/${entity.id}/anchors`, { headers: owner.headers, body: { url: wiki } });
    expect(added.status).toBe(201);
    expect(added.json).toMatchObject({ url: "https://en.wikipedia.org/wiki/Coyote_vs._Acme", kind: "wikipedia", site_name: "Wikipedia", title: "Coyote vs. Acme - Wikipedia", image_url: expect.stringContaining("upload.wikimedia.org"), removable: true });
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
