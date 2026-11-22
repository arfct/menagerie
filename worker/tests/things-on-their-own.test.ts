import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { entityHead } from "../app/lib/meta";
import type { Entity } from "../app/lib/types";
import { holdsEntity } from "../src/entities/anchors";
import { LD_JSON } from "../src/entities/types";
import { resolveHint } from "../src/resolvers";
import type { LinkReport } from "../src/resolvers/types";
import thatsDancing from "./fixtures/things/thats-dancing.json";
import { call, makePerson, type Json } from "./helpers";
import { ITEMS as ROPE_ITEMS } from "./wikimedia";

// Plan 68's exit test: a thing made from the links someone has for it, and
// shared by its own address with no collection. The owner's four links to
// That's Dancing! (1985), recorded on 2026-11-21, join through Wikidata; a
// place's links join on its Google place id and its title; a person's join
// through Wikidata too. Nothing here reaches the network.

const SHORT = "https://share.google/EO7g2ZMaxvlCFdeBz";
const IMDB = "https://www.imdb.com/title/tt0090152/";
const RT = "https://www.rottentomatoes.com/m/thats_dancing";
const TCM = "https://www.tcm.com/watchtcm/titles/2069";
const KG_URL = "https://www.google.com/search?kgmid=/m/04jkjs";
/** Another film: That's Entertainment! (1974), its Rotten Tomatoes page and item. */
const OTHER_RT = "https://www.rottentomatoes.com/m/thats_entertainment";
const OTHER_Q = "Q1219474";
/** TCM's film database form of the same film: a fifth link, from a known source. */
const TCM_DB = "https://www.tcm.com/tcmdb/title/2069/thats-dancing";

type Entities = Record<string, Record<string, unknown>>;
const fx = thatsDancing as unknown as { items: Entities; redirects: Record<string, string>; pages: Record<string, string> };
const ITEMS: Entities = {
  ...ROPE_ITEMS,
  ...fx.items,
  [OTHER_Q]: { id: OTHER_Q, type: "item", labels: { en: { language: "en", value: "That's Entertainment!" } }, claims: { P31: [{ mainsnak: { snaktype: "value", property: "P31", datavalue: { value: { "entity-type": "item", "numeric-id": 11424, id: "Q11424" }, type: "wikibase-entityid" } }, rank: "normal" }] }, sitelinks: {} },
};
/** The statement searches Wikidata answers, as recorded (and, for Rope's people, as their fixtures state). */
const STATEMENTS: Record<string, string> = {
  "P646=/m/04jkjs": "Q7710886",
  "P345=tt0090152": "Q7710886",
  "P1258=m/thats_dancing": "Q7710886",
  "P2631=2069": "Q7710886",
  "P1258=m/thats_entertainment": OTHER_Q,
  "P345=nm0000071": "Q102462",
};
const SITELINKS: Record<string, string> = { "That's Dancing!": "Q7710886", "James Stewart": "Q102462" };

// A place: its Maps link names customer id 123456, which the Places API gives as ChIJtartine.
const MAPS = "https://www.google.com/maps/place/Tartine+Bakery/@37.7614,-122.4241,17z?cid=123456";
const YELP = "https://www.yelp.com/biz/tartine-bakery-san-francisco";
const YELP_OTHER = "https://www.yelp.com/biz/mud-bay-san-francisco";
const TARTINE = { id: "ChIJtartine", displayName: { text: "Tartine Bakery" }, formattedAddress: "600 Guerrero St, San Francisco, CA 94110, USA", location: { latitude: 37.7614, longitude: -122.4241 }, googleMapsUri: "https://maps.google.com/?cid=123456", primaryType: "bakery" };
const yelpPage = (name: string) =>
  `<html><head><title>${name} - San Francisco, CA - Yelp</title><meta property="og:title" content="${name} - San Francisco, CA - Yelp">` +
  `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "LocalBusiness", name, address: { streetAddress: "600 Guerrero St", addressLocality: "San Francisco", addressRegion: "CA" } })}</script></head></html>`;
const PAGES: Record<string, string> = { ...fx.pages, [YELP]: yelpPage("Tartine Bakery"), [YELP_OTHER]: yelpPage("Mud Bay") };

/** The recorded world: Wikidata over the fixtures, share.google's redirects, the pages, and the Places API. Anything else refused. */
function world(log: string[] = []): typeof fetch {
  return async (input) => {
    const url = new URL(String(input));
    log.push(url.toString());
    const p = url.searchParams;
    const redirect = fx.redirects[url.toString()];
    if (redirect) return new Response(null, { status: 302, headers: { location: redirect } });
    if (url.hostname === "www.wikidata.org" && p.get("action") === "wbgetentities" && p.get("ids")) {
      return Response.json({ entities: Object.fromEntries(p.get("ids")!.split("|").map((id) => [id, ITEMS[id] ?? { id, missing: "" }])) });
    }
    if (url.hostname === "www.wikidata.org" && p.get("action") === "wbgetentities" && p.get("sites") === "enwiki") {
      const q = SITELINKS[p.get("titles") ?? ""];
      return Response.json({ entities: q ? { [q]: { id: q, type: "item" } } : { "-1": { missing: "" } } });
    }
    if (url.hostname === "www.wikidata.org" && p.get("list") === "search") {
      const q = STATEMENTS[(p.get("srsearch") ?? "").replace(/^haswbstatement:/, "")];
      return Response.json({ query: { search: q ? [{ title: q }] : [] } });
    }
    if (url.hostname === "query.wikidata.org") return Response.json({ results: { bindings: [] } });
    if (url.hostname === "places.googleapis.com" && url.pathname.endsWith("/places:searchText")) return Response.json({ places: [TARTINE] });
    if (url.hostname === "places.googleapis.com" && url.pathname.includes("/places/")) return Response.json(TARTINE);
    const page = PAGES[url.toString()];
    if (page) return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
    throw new TypeError(`fetch failed: ${url}`);
  };
}

/** No fetcher relay and no Places key, unless a test asks for one. */
const bare = { ...env, OG_FETCHER_URL: undefined, OG_FETCHER_TOKEN: undefined } as unknown as typeof env;
const withPlaces = { ...bare, GOOGLE_PLACES_API_KEY: "test-key" } as unknown as typeof env;

beforeEach(() => vi.stubGlobal("fetch", world()));
afterEach(() => vi.unstubAllGlobals());

const states = (anchors: LinkReport[] | undefined) => Object.fromEntries((anchors ?? []).map((a) => [a.url, a.state]));

describe("a film from four links (the owner's test)", () => {
  it("resolves them as one Movie from Wikidata, each link joined with no title compared", async () => {
    const log: string[] = [];
    const [c, ...rest] = await resolveHint(bare, null, { type: LD_JSON, hint: { urls: [SHORT, IMDB, RT, TCM] } }, { fetcher: world(log) });
    expect(rest).toEqual([]);
    expect(c).toMatchObject({ subtype: "Movie", title: "That's Dancing!", name: "That's Dancing!" });
    expect(c!.aliases).toEqual(expect.arrayContaining(["wikidata:Q7710886", "imdb:tt0090152"]));
    expect(c!.anchors).toEqual([
      { url: KG_URL, state: "joined", item: "wikidata:Q7710886", site: "Google", title: null },
      { url: IMDB, state: "joined", item: "wikidata:Q7710886", site: "IMDb", title: null },
      { url: RT, state: "joined", item: "wikidata:Q7710886", site: "Rotten Tomatoes", title: null },
      { url: TCM, state: "joined", item: "wikidata:Q7710886", site: "TCM", title: null },
    ]);
    // No page was read for a title: Wikidata made every join.
    expect(log.filter((u) => u.startsWith("https://www.rottentomatoes.com") || u.startsWith("https://www.tcm.com") || u.startsWith("https://www.imdb.com"))).toEqual([]);
  });

  it("a single IMDb or share.google link resolves through Wikidata to the film, not a place", async () => {
    const [byImdb] = await resolveHint(bare, null, { type: LD_JSON, hint: { url: IMDB } });
    expect(byImdb).toMatchObject({ subtype: "Movie", title: "That's Dancing!" });
    expect(byImdb!.aliases).toContain("imdb:tt0090152");
    const [byShare] = await resolveHint(bare, null, { type: LD_JSON, hint: { url: SHORT } });
    expect(byShare).toMatchObject({ subtype: "Movie", title: "That's Dancing!" });
  });

  it("is made with its four links, stands alone in the maker's Saved, and is shared signed out", async () => {
    const ty = await makePerson("ty");
    const [c] = await resolveHint(bare, null, { type: LD_JSON, hint: { urls: [SHORT, IMDB, RT, TCM] } });
    const keep = c!.anchors!.filter((a) => a.state === "joined" || a.state === "unrecognized").map((a) => a.url);
    const made = await call("POST", "/entities", { headers: ty.headers, body: { ...c!.entity_input, anchors: keep }, env: bare });
    expect(made.status).toBe(201);
    const id = made.json.id as string;
    expect(made.json.subtype).toBe("Movie");
    expect(made.json.aliases).toEqual(expect.arrayContaining(["wikidata:Q7710886", "imdb:tt0090152"]));
    expect((made.json.links as LinkReport[]).map((l) => l.state)).toEqual(["joined", "joined", "joined", "joined"]);
    // Decision 10: it lands in the maker's Saved.
    expect(await holdsEntity(env, ty.id, id)).toBe(true);

    // Signed out, the thing answers at its own address with its four links first, all canonical
    // (then any its own data names, such as its Wikipedia article, plans/50).
    const out = await call("GET", `/entities/${id}`, { env: bare });
    expect(out.status).toBe(200);
    const anchors = out.json.anchors as { url: string; kind: string; canonical: boolean }[];
    expect(anchors.slice(0, 4).map((a) => [a.kind, a.url, a.canonical])).toEqual([
      ["google-kg", KG_URL, true],
      ["imdb", IMDB, true],
      ["rottentomatoes", RT, true],
      ["tcm", TCM, true],
    ]);
    // Its preview tags: the film's name, a link's picture, never indexed, its own address.
    const links = await call("GET", `/entities/${id}/anchors`, { env: bare });
    const head = entityHead({ ...(out.json as unknown as Entity), anchors: links.json.anchors as Entity["anchors"] }, true, `https://menagerie.fyi/e/${id}`);
    const tag = (k: string) => head.meta.find((m) => (m as Json).property === k || (m as Json).name === k) as Json | undefined;
    expect(tag("og:title")?.content).toBe("That's Dancing!");
    expect(String(tag("og:image")?.content)).toMatch(/^https:\/\/(resizing\.flixster\.com|static\.tcm\.com)\//);
    expect(tag("robots")?.content).toBe("noindex");
    expect(tag("og:url")?.content).toBe(`https://menagerie.fyi/e/${id}`);

    // A second person, who holds it nowhere, adds a fifth link a source recognizes; the aliases stay as they were.
    const ada = await makePerson("ada");
    const before = [...(out.json.aliases as string[])].sort();
    const fifth = await call("POST", `/entities/${id}/anchors`, { headers: ada.headers, body: { url: TCM_DB }, env: bare });
    expect(fifth.status).toBe(201);
    const after = await call("GET", `/entities/${id}`, { env: bare });
    expect([...(after.json.aliases as string[])].sort()).toEqual(before);
    expect((after.json.anchors as { url: string }[]).map((a) => a.url)).toContain(TCM_DB);
    // A link no source recognizes needs a mark, a collection, or ownership (decision 6).
    expect((await call("POST", `/entities/${id}/anchors`, { headers: ada.headers, body: { url: "https://example.com/thats-dancing" }, env: bare })).status).toBe(403);
    // A link to another film is refused.
    expect((await call("POST", `/entities/${id}/anchors`, { headers: ada.headers, body: { url: OTHER_RT }, env: bare })).status).toBe(409);
  });

  it("calls a link to another film among five a conflict, and doesn't add it", async () => {
    const [c] = await resolveHint(bare, null, { type: LD_JSON, hint: { urls: [SHORT, IMDB, RT, TCM, OTHER_RT] } });
    expect(states(c!.anchors)[OTHER_RT]).toBe("conflict");
    expect(c!.anchors!.find((a) => a.url === OTHER_RT)!.item).toBe(`wikidata:${OTHER_Q}`);
    // The film is stored by now (the test above), so the candidate is that record, found under its ids.
    expect(c!.entity_id).toBeTruthy();
    expect(Object.values(states(c!.anchors)).filter((st) => st === "joined")).toHaveLength(4);
    const ty = await makePerson("ty");
    expect((await call("POST", `/entities/${c!.entity_id!}/anchors`, { headers: ty.headers, body: { url: OTHER_RT }, env: bare })).status).toBe(409);
    const got = await call("GET", `/entities/${c!.entity_id!}`, { env: bare });
    expect((got.json.anchors as { url: string }[]).map((a) => a.url)).not.toContain(OTHER_RT);

  });
});

describe("a place from a Maps link and a Yelp page", () => {
  it("joins the Yelp page on the place id when its title names the place, and not when it names another", async () => {
    const [c] = await resolveHint(withPlaces, null, { type: LD_JSON, hint: { urls: [MAPS, YELP, YELP_OTHER] } });
    expect(c).toMatchObject({ subtype: "Place", title: "Tartine Bakery" });
    expect(c!.aliases).toContain("google-place:ChIJtartine");
    const s = states(c!.anchors);
    expect(s[YELP]).toBe("joined");
    expect(s[YELP_OTHER]).toBe("title_mismatch");
    expect(c!.anchors!.find((a) => a.url === YELP)!.title).toBe("Tartine Bakery");

    const ty = await makePerson("ty");
    const made = await call("POST", "/entities", { headers: ty.headers, body: { ...c!.entity_input, anchors: [MAPS, YELP, YELP_OTHER] }, env: withPlaces });
    expect(made.status).toBeLessThan(300);
    expect(states(made.json.links as LinkReport[])[YELP_OTHER]).toBe("title_mismatch");
    const got = await call("GET", `/entities/${made.json.id as string}`, { env: withPlaces });
    const urls = (got.json.anchors as { url: string }[]).map((a) => a.url);
    expect(urls).toContain(YELP);
    expect(urls).not.toContain(YELP_OTHER);
    // The join by title is recorded on the link.
    const row = await env.DB.prepare("SELECT title_checked FROM entity_anchor WHERE entity_id = ? AND url = ?").bind(made.json.id, YELP).first<{ title_checked: number | null }>();
    expect(row?.title_checked).toBe(1);
  });
});

describe("a person from two links", () => {
  it("follows from an IMDb name page and a Wikipedia article, joined through Wikidata", async () => {
    const [c] = await resolveHint(bare, null, { type: LD_JSON, hint: { urls: ["https://www.imdb.com/name/nm0000071/", "https://en.wikipedia.org/wiki/James_Stewart"] } });
    expect(c).toMatchObject({ subtype: "Person", title: "James Stewart" });
    expect(c!.aliases).toContain("wikidata:Q102462");
    expect(c!.anchors!.map((a) => [a.state, a.item])).toEqual([
      ["joined", "wikidata:Q102462"],
      ["joined", "wikidata:Q102462"],
    ]);
  });
});
