import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { adminApp } from "../src/admin/routes";
import { anchorSource, anchorsOf } from "../src/entities/anchors";
import { backfillAnchors } from "../src/entities/backfill";
import { matchLink, readSources, resetSources, SEED_SOURCES, sourceProblems, type LinkSource } from "../src/entities/link-sources";
import { putEntity } from "../src/entities/store";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Plan 56: the sites whose links an anchor keeps in canonical form are rows
// in link_source, not code. Any web link can be added; one no source
// recognizes is kept marked, shown to everyone, and upgraded when a source
// added later recognizes it, with no deploy between.

const TOKEN = "t".repeat(40);
const admin = (method: string, path: string, body?: unknown) =>
  adminApp().request(`http://localhost/admin${path}`, { method, headers: { authorization: `Bearer ${TOKEN}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }, { ...env, ADMIN_TOKEN: TOKEN });

afterEach(() => {
  vi.unstubAllGlobals();
  resetSources();
});

let n = 0;
const film = (name: string) =>
  putEntity(env, { mediaType: LD_JSON, subtype: "Movie", bytes: new TextEncoder().encode(JSON.stringify({ "@context": "https://schema.org", "@type": "Movie", name, identifier: `film-${++n}` })), title: name, aliases: [], ownerId: "someone" }).then((r) => r.entity);
const place = (name: string) =>
  putEntity(env, { mediaType: LD_JSON, subtype: "Place", bytes: new TextEncoder().encode(JSON.stringify({ "@context": "https://schema.org", "@type": "Place", name, address: `${++n} Valencia St` })), title: name, aliases: [], ownerId: "someone" }).then((r) => r.entity);

async function holder(base: string, entityId: string) {
  const owner = await makePerson(base);
  const list = (await call("POST", "/collections", { headers: owner.headers, body: { title: "Things", visibility: "public" } })).json;
  await call("POST", `/collections/${list.id}/items`, { headers: owner.headers, body: { items: [{ entity_id: entityId }] } });
  return owner;
}

const LETTERBOXD: Omit<LinkSource, "kind"> = {
  site: "Letterboxd",
  rules: [{ host: "^(?:www\\.)?letterboxd\\.com$", path: "^/film/(?<slug>[a-z0-9-]+)", url: "https://letterboxd.com/film/{slug}/" }],
  types: ["Movie"],
  read: {},
  rating_scale: 5,
  about_rank: 45,
  position: 70,
  wikidata_property: null,
  title_pattern: null,
};

describe("link sources", () => {
  it("are seeded into the table as the code's copy has them, each one valid", async () => {
    expect(await readSources(env)).toEqual(SEED_SOURCES);
    for (const s of SEED_SOURCES) expect(sourceProblems(s)).toEqual([]);
  });

  it("keep Tripadvisor and OpenTable links in a canonical form", () => {
    expect(anchorSource("https://www.tripadvisor.co.uk/Restaurant_Review-g60713-d360367-Reviews-or10-Tartine_Bakery-San_Francisco_California.html?m=1")).toEqual({ kind: "tripadvisor", url: "https://www.tripadvisor.com/Restaurant_Review-g60713-d360367-Reviews-Tartine_Bakery-San_Francisco_California.html", site: "Tripadvisor" });
    expect(anchorSource("https://m.tripadvisor.com/Hotel_Review-g60713-d81343-Reviews.html")).toMatchObject({ kind: "tripadvisor", url: "https://www.tripadvisor.com/Hotel_Review-g60713-d81343-Reviews.html" });
    expect(anchorSource("https://www.tripadvisor.com/Tourism-g60713-San_Francisco_California-Vacations.html")).toBeNull();
    expect(anchorSource("https://www.opentable.com/r/State-Bird-Provisions-San-Francisco?corrid=x&p=2")).toEqual({ kind: "opentable", url: "https://www.opentable.com/r/state-bird-provisions-san-francisco", site: "OpenTable" });
    expect(anchorSource("https://opentable.co.uk/restaurant/profile/1779/reserve")).toMatchObject({ kind: "opentable", url: "https://www.opentable.co.uk/restaurant/profile/1779" });
    expect(anchorSource("https://www.opentable.com/s?term=bakery")).toBeNull();
    expect(anchorSource("https://www.opentable.com/Passionfish-Pacific-Grove?corrid=x")).toEqual({ kind: "opentable", url: "https://www.opentable.com/passionfish-pacific-grove", site: "OpenTable" });
    expect(anchorSource("https://opentable.com/old-fishermans-grotto/")).toMatchObject({ kind: "opentable", url: "https://www.opentable.com/old-fishermans-grotto" });
    expect(anchorSource("https://www.opentable.com/gift-cards")).toBeNull();
    expect(anchorSource("https://www.opentable.com/san-francisco-restaurants")).toBeNull();
    expect(anchorSource("https://www.opentable.com/about")).toBeNull();
  });

  it("count only for the types a source may anchor", () => {
    const yelp = "https://www.yelp.com/biz/tartine-bakery-san-francisco";
    expect(matchLink(yelp, "Place")?.source.kind).toBe("yelp");
    expect(matchLink(yelp, "Movie")).toBeNull();
    expect(matchLink("https://en.wikipedia.org/wiki/Tartine", "Movie")?.source.kind).toBe("wikipedia");
  });

  it("are refused by the admin route when a pattern could run away or a template names a group no pattern captures", async () => {
    const bad = await admin("PUT", "/link-sources/bad", { ...LETTERBOXD, rules: [{ host: "^(a+)+$", url: "https://x.example/{slug}" }] });
    expect(bad.status).toBe(400);
    const { problems } = (await bad.json()) as { problems: string[] };
    expect(problems).toEqual(expect.arrayContaining([expect.stringContaining("repeats a group that repeats"), expect.stringContaining("{slug}")]));
    expect((await admin("PUT", "/link-sources/web", LETTERBOXD)).status).toBe(400);
    expect((await admin("PUT", "/link-sources/odd", { ...LETTERBOXD, rules: [{ extract: "no-such-function", url: "https://x.example/" }] })).status).toBe(400);
    expect((await admin("PUT", "/link-sources/odd", { ...LETTERBOXD, read: { reader: "no-such-reader" } })).status).toBe(400);
  });

  it("let any web link be added; one no source knows is marked for everyone, and is upgraded once a source is added, without a deploy", async () => {
    const thing = await film("Coyote vs. Acme");
    const owner = await holder("upgrader", thing.id);
    const other = await makePerson("onlooker");
    const page = `<meta property="og:title" content="Coyote vs. Acme (2026)"><meta property="og:description" content="Wile E. Coyote sues the Acme Corporation for its faulty products, at length.">`;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const u = String(input instanceof Request ? input.url : input);
      if (u.startsWith("https://letterboxd.com/film/coyote-vs-acme")) return new Response(page, { headers: { "content-type": "text/html" } });
      throw new TypeError(`fetch failed: ${u}`);
    });

    const added = await call("POST", `/entities/${thing.id}/anchors`, { headers: owner.headers, body: { url: "https://letterboxd.com/film/coyote-vs-acme/reviews/?ref=x" } });
    expect(added.status).toBe(201);
    expect(added.json).toMatchObject({ kind: "web", canonical: false, url: "https://letterboxd.com/film/coyote-vs-acme/reviews/?ref=x" });
    const seen = ((await call("GET", `/entities/${thing.id}/anchors`, { headers: other.headers })).json.anchors as Json[]).find((a) => a.kind === "web");
    expect(seen).toMatchObject({ canonical: false, removable: false });

    // An operator adds the site; nothing is deployed.
    const put = await admin("PUT", "/link-sources/letterboxd", LETTERBOXD);
    expect(put.status).toBe(200);
    expect((await (await admin("GET", "/link-sources")).json()) as { sources: LinkSource[] }).toMatchObject({ sources: expect.arrayContaining([expect.objectContaining({ kind: "letterboxd" })]) });

    // The backfill finds the thing and upgrades its link.
    const dry = await backfillAnchors(env, { dry: true });
    expect(dry.behind).toContain(thing.id);
    await backfillAnchors(env, { limit: 25 });
    const kept = await anchorsOf(env, thing.id);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ url: "https://letterboxd.com/film/coyote-vs-acme/", kind: "letterboxd", canonical: 1, site_name: "Letterboxd", title: "Coyote vs. Acme (2026)", added_by: expect.any(String) });
    const after = ((await call("GET", `/entities/${thing.id}/anchors`, { headers: other.headers })).json.anchors as Json[])[0];
    expect(after).toMatchObject({ kind: "letterboxd", canonical: true, about_rank: 45, rating_scale: 5 });

    // Taken off again, the next link from the site is canonical from the start.
    expect((await admin("DELETE", "/link-sources/letterboxd")).status).toBe(204);
    expect(anchorSource("https://letterboxd.com/film/another/")).toBeNull();
  });

  it("upgrade a share link at once when its page redirects to a known source", async () => {
    const thing = await place("Tartine Bakery");
    const owner = await holder("sharer", thing.id);
    const yelp = "https://www.yelp.com/biz/tartine-bakery-san-francisco";
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const u = String(input instanceof Request ? input.url : input);
      if (u === "https://yelp.to/abc123") return new Response(null, { status: 301, headers: { location: `${yelp}?utm_source=share` } });
      if (u.startsWith(yelp)) return new Response(`<meta property="og:title" content="Tartine Bakery - San Francisco"><script type="application/ld+json">{"@type":"Bakery","aggregateRating":{"ratingValue":4.4,"reviewCount":8123}}</script>`, { headers: { "content-type": "text/html" } });
      throw new TypeError(`fetch failed: ${u}`);
    });
    const added = await call("POST", `/entities/${thing.id}/anchors`, { headers: owner.headers, body: { url: "https://yelp.to/abc123" } });
    expect(added.status).toBe(201);
    expect(added.json).toMatchObject({ url: yelp, kind: "yelp", canonical: true, rating: 4.4 });
    expect((await anchorsOf(env, thing.id)).map((a) => a.url)).toEqual([yelp]);
  });
});
