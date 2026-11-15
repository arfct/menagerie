import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findByAlias, putEntity } from "../src/entities/store";
import { LD_JSON } from "../src/entities/types";
import { resolveHint } from "../src/resolvers";
import { enwikiImages } from "../src/wikidata/client";
import { call, makePerson, type Json } from "./helpers";
import ropeDreamCast from "../../renderers/tests/fixtures/rope-dream-cast.json";
import ropePeople from "./fixtures/cast/rope-people.json";

// Plan 58: a portrait for every public Person (Wikidata P18, else English
// Wikipedia's free lead image), the Wikipedia article as the Person's
// canonical page, and the missing pictures of a Dream Cast's people filled on
// save. Wikimedia is answered here; nothing reaches the network.

type Item = Record<string, unknown>;
const fixture = (ropePeople as { entities: Record<string, Item> }).entities;
const p18 = (file: string) => ({ P18: [{ mainsnak: { snaktype: "value", datavalue: { type: "string", value: file } } }] });
const enc = (s: string) => new TextEncoder().encode(s);
const enwiki = (title: string) => ({ enwiki: { site: "enwiki", title } });
const commons = (file: string) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}`;

interface Log {
  wikidata: URL[];
  pageimages: URL[];
}

/** Items for every id: a P18 for Q7374 and Q102462 (fixture), an article for all but Q874 (no picture anywhere), and the free image `<Title>.jpg` for each article. */
function wikimedia(log: Log = { wikidata: [], pageimages: [] }, extra: Record<string, Item> = {}): typeof fetch {
  const item = (id: string): Item =>
    extra[id] ?? (id === "Q874" ? { id, labels: { en: { value: "No Picture" } } } : id === "Q7374" || id === "Q102462" ? fixture[id]! : { id, labels: { en: { value: `Person ${id}` } }, claims: {}, sitelinks: enwiki(`Person ${id}`) });
  return async (input, init) => {
    const url = new URL(String(input));
    const p = url.searchParams;
    if (url.hostname === "www.wikidata.org" && p.get("action") === "wbgetentities" && p.get("ids")) {
      log.wikidata.push(url);
      return Response.json({ entities: Object.fromEntries(p.get("ids")!.split("|").map((id) => [id, item(id)])) });
    }
    if (url.hostname === "www.wikidata.org" && p.get("action") === "wbgetentities" && p.get("sites") === "enwiki") {
      const titles = p.get("titles")!.split("|");
      const found = Object.values(fixture).filter((e) => titles.includes((e.sitelinks as Record<string, { title: string }>).enwiki?.title ?? ""));
      return Response.json({ entities: Object.fromEntries(found.length ? found.map((e) => [e.id, e]) : [["-1", { missing: "" }]]) });
    }
    if (url.hostname === "query.wikidata.org") {
      // Every item asked about is a human (Q5) or, for Q600x, a film (Q11424).
      const query = new URLSearchParams(String(init?.body)).get("query") ?? "";
      const bindings = [...query.matchAll(/VALUES \?item \{([^}]*)\}/g)][0]![1]!.match(/Q\d+/g)!.map((i) => ({ item: { value: `http://www.wikidata.org/entity/${i}` }, class: { value: `http://www.wikidata.org/entity/${i.startsWith("Q600") ? "Q11424" : "Q5"}` } }));
      return Response.json({ results: { bindings } });
    }
    if (url.hostname === "en.wikipedia.org" && p.get("prop") === "pageimages") {
      log.pageimages.push(url);
      const pages: Record<string, unknown> = {};
      const redirects: { from: string; to: string }[] = [];
      for (const t of p.get("titles")!.split("|")) {
        // "Old Name" redirects to "Person …": the answer is keyed by the final title.
        const title = t.startsWith("Old ") ? t.slice(4) : t;
        if (t !== title) redirects.push({ from: t, to: title });
        if (title === "Person Q874") continue;
        const file = `${title.replace(/ /g, "_")}.jpg`;
        pages[String(pages_id(title))] = { title, pageimage: file, original: { source: `https://upload.wikimedia.org/${file}` } };
      }
      return Response.json({ query: { ...(redirects.length ? { redirects } : {}), pages } });
    }
    throw new TypeError(`fetch failed: ${url}`);
  };
}
let ids = 0;
const known = new Map<string, number>();
const pages_id = (t: string) => known.get(t) ?? (known.set(t, ++ids), ids);

beforeEach(() => vi.stubGlobal("fetch", wikimedia()));
afterEach(() => vi.unstubAllGlobals());

const castOf = (body: Json) => (body.roles as { originalActor: Json; actor?: Json }[]);
/** The fixture with every person's portrait taken off, as a hand-written Dream Cast has them; the film keeps its poster. */
const clone = () => {
  const body = JSON.parse(JSON.stringify(ropeDreamCast)) as Json;
  for (const r of castOf(body)) {
    delete r.originalActor.image;
    if (r.actor) delete r.actor.image;
  }
  return body;
};
const hitchcock = commons(((fixture.Q7374!.claims as Json).P18 as { mainsnak: { datavalue: { value: string } } }[])[0]!.mainsnak.datavalue.value.replace(/ /g, "_"));

describe("a portrait for every public Person (plan 58)", () => {
  it("asks Wikipedia for free lead images only, fifty titles to a request, naming the product", async () => {
    const urls: URL[] = [];
    const uas: (string | null)[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      urls.push(new URL(String(input)));
      uas.push(new Headers(init?.headers).get("user-agent"));
      return Response.json({ query: { pages: {} } });
    };
    await enwikiImages(null, fetcher, Array.from({ length: 120 }, (_, i) => `Title ${i}`));
    expect(urls).toHaveLength(3);
    for (const u of urls) {
      expect(u.hostname).toBe("en.wikipedia.org");
      expect(u.searchParams.get("pilicense")).toBe("free");
      expect(u.searchParams.get("prop")).toBe("pageimages");
      expect(u.searchParams.get("piprop")).toBe("original|name");
      expect(u.searchParams.get("redirects")).toBe("1");
    }
    expect(urls[0]!.searchParams.get("titles")!.split("|")).toHaveLength(50);
    expect(urls[2]!.searchParams.get("titles")!.split("|")).toHaveLength(20);
    expect(uas.every((u) => u?.startsWith("Menagerie/"))).toBe(true);
  });

  it("follows redirects and normalised titles, and keeps a month in the cache", async () => {
    const log: Log = { wikidata: [], pageimages: [] };
    const fetcher = wikimedia(log);
    const got = await enwikiImages(env, fetcher, ["Old Person Q5", "Person Q6"]);
    expect([...got]).toEqual([["Old Person Q5", commons("Person_Q5.jpg")], ["Person Q6", commons("Person_Q6.jpg")]]);
    await enwikiImages(env, fetcher, ["Old Person Q5", "Person Q6"]);
    expect(log.pageimages).toHaveLength(1);
  });

  it("takes P18 first, the free Wikipedia lead image second, and no image when neither exists", async () => {
    const extra = {
      Q5001: { id: "Q5001", labels: { en: { value: "Josh O'Connor" } }, claims: {}, sitelinks: enwiki("Josh O'Connor") },
      Q5002: { id: "Q5002", labels: { en: { value: "Nobody" } }, claims: {} },
      Q6001: { id: "Q6001", labels: { en: { value: "Some Film" } }, claims: {}, sitelinks: enwiki("Some Film") },
      Q6002: { id: "Q6002", labels: { en: { value: "Posterless" } }, claims: { ...p18("Still.jpg"), P3383: [{ mainsnak: { snaktype: "value", datavalue: { type: "string", value: "Poster.jpg" } } }] }, sitelinks: enwiki("Posterless") },
    };
    vi.stubGlobal("fetch", wikimedia(undefined, extra));
    const image = async (uri: string) => {
      const [c] = await resolveHint(env, null, { type: LD_JSON, hint: { uri } });
      return c ? (JSON.parse(c.entity_input!.body) as Json).image : "no candidate";
    };
    expect(String(await image("wikidata:Q102462"))).toBe(commons("Annex_-_Stewart,_James_(Call_Northside_777)_01.jpg"));
    expect(await image("wikidata:Q5001")).toBe(commons("Josh_O'Connor.jpg"));
    expect(await image("wikidata:Q5002")).toBeUndefined();
    // A film's picture is its poster: never its article's free image or its P18, which are stills (Rope's is James Stewart).
    expect(await image("wikidata:Q6001")).toBeUndefined();
    expect(await image("wikidata:Q6002")).toBe(commons("Poster.jpg"));
  });

  it("gives lookup results the same fallback", async () => {
    vi.stubGlobal(
      "fetch",
      (() => {
        const base = wikimedia(undefined, { Q5001: { id: "Q5001", labels: { en: { value: "Josh O'Connor" } }, claims: {}, sitelinks: enwiki("Josh O'Connor") } });
        return async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = new URL(String(input));
          if (url.searchParams.get("action") === "wbsearchentities") return Response.json({ search: [{ id: "Q5001", label: "Josh O'Connor" }, { id: "Q102462", label: "James Stewart" }] });
          return base(input, init);
        };
      })(),
    );
    const res = await call("GET", "/lookup?class=Person&q=Josh", { headers: (await makePerson("looker")).headers });
    const results = res.json.results as Json[];
    expect(results.map((r) => [r.sameAs, r.image])).toEqual([
      ["wikidata:Q5001", commons("Josh_O'Connor.jpg")],
      ["wikidata:Q102462", commons("Annex_-_Stewart,_James_(Call_Northside_777)_01.jpg")],
    ]);
  });
});

describe("a Person's canonical page is its Wikipedia article (plan 58, decision 8)", () => {
  it("finds the stored Person from its Wikipedia link, and shows the article as its page", async () => {
    const stored = await putEntity(env, { mediaType: LD_JSON, subtype: "Person", bytes: enc(JSON.stringify({ "@context": "https://schema.org", "@type": "Person", name: "James Stewart", sameAs: "wikidata:Q102462", url: "https://en.wikipedia.org/wiki/James_Stewart" })), aliases: ["wikidata:Q102462"], ownerId: "someone" });
    for (const link of ["https://en.wikipedia.org/wiki/James_Stewart", "https://en.m.wikipedia.org/wiki/James_Stewart"]) {
      const [c] = await resolveHint(env, null, { type: LD_JSON, hint: { url: link } });
      expect(c).toMatchObject({ entity_id: stored.entity.id, subtype: "Person", page: { url: "https://en.wikipedia.org/wiki/James_Stewart", domain: "en.wikipedia.org", site_name: "Wikipedia" } });
    }
    expect((await findByAlias(env, "wikidata:Q102462", [""])).filter((r) => r.subtype === "Person")).toHaveLength(1);

    const a = await makePerson("pg");
    const res = await call("GET", `/entities/${stored.entity.id}`, { headers: a.headers });
    expect(res.json.page).toMatchObject({ url: "https://en.wikipedia.org/wiki/James_Stewart", domain: "en.wikipedia.org", site_name: "Wikipedia" });
  });
});

describe("a saved Dream Cast gets the pictures it lacks (plan 58, decision 7, write-time)", () => {
  const save = (body: unknown, fetcher?: typeof fetch) => putEntity(env, { mediaType: LD_JSON, subtype: "DreamCast", bytes: enc(JSON.stringify(body)), title: "Rope, recast", ownerId: "someone", ...(fetcher ? { fetcher } : {}) });
  const bodyOf = (row: { body: string | null }) => JSON.parse(row.body!) as Json;

  it("fills all 10 original and 9 recast portraits in one Wikidata read and one Wikipedia read", async () => {
    const log: Log = { wikidata: [], pageimages: [] };
    vi.stubGlobal("fetch", wikimedia(log));
    const roles = castOf(clone());
    expect(roles.filter((r) => !(r.originalActor as Json).image)).toHaveLength(10);
    expect(roles.filter((r) => r.actor && !(r.actor as Json).image)).toHaveLength(9);
    const stored = await save(clone());
    const out = castOf(bodyOf(stored.entity));
    expect(out.map((r) => typeof (r.originalActor as Json).image)).toEqual(Array(10).fill("string"));
    expect(out.filter((r) => r.actor).map((r) => typeof (r.actor as Json).image)).toEqual(Array(9).fill("string"));
    // P18 where Wikidata has one, the free article image otherwise.
    expect((out[9]!.originalActor as Json).image).toBe(hitchcock);
    expect((out[0]!.originalActor as Json).image).toBe(commons("Annex_-_Stewart,_James_(Call_Northside_777)_01.jpg"));
    expect((out[0]!.actor as Json).image).toBe(commons("Person_Q352180.jpg"));
    expect(log.wikidata).toHaveLength(1);
    expect(log.pageimages).toHaveLength(1);
    expect(log.pageimages[0]!.searchParams.get("pilicense")).toBe("free");
    // The work already had its poster and keeps it.
    expect((bodyOf(stored.entity).about as Json).image).toBe("https://commons.wikimedia.org/wiki/Special:FilePath/Rope_Film_Poster.jpg");
  });

  it("takes a stored film's poster from its preview's source when its body has none", async () => {
    const film = await putEntity(env, { mediaType: LD_JSON, subtype: "Movie", bytes: enc(JSON.stringify({ "@type": "Movie", name: "Rope" })), aliases: ["imdb:tt0000417"], ownerId: "someone" });
    const poster = "https://image.tmdb.org/t/p/original/rope.jpg";
    await env.DB.prepare("UPDATE entity SET preview_src = ? WHERE id = ?").bind(poster, film.entity.id).run();
    vi.stubGlobal("fetch", wikimedia());
    const body = clone();
    delete (body.about as Json).image;
    (body.about as Json).sameAs = "imdb:tt0000417";
    expect((bodyOf((await save(body)).entity).about as Json).image).toBe(poster);
  });

  it("reads the poster from a pasted page link, or takes the link when it is an image, before any record's picture", async () => {
    const wm = wikimedia();
    const page = "https://www.imdb.com/title/tt0040746/";
    const og = "https://m.media-amazon.com/images/M/rope-poster.jpg";
    const direct = "https://example.org/posters/rope.jpg";
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = String(input instanceof Request ? input.url : input);
      if (u === page) return new Response(`<html><head><meta property="og:image" content="${og}"><title>Rope</title></head></html>`, { headers: { "content-type": "text/html" } });
      if (u === direct) return new Response(new Uint8Array([0xff, 0xd8]), { headers: { "content-type": "image/jpeg" } });
      return wm(input, init);
    });
    const body = clone();
    delete (body.about as Json).image;
    (body.about as Json).url = page;
    const fromPage = bodyOf((await save(body)).entity).about as Json;
    expect(fromPage.image).toBe(og);
    expect(fromPage.url).toBe(page);
    const image = clone();
    delete (image.about as Json).image;
    (image.about as Json).url = direct;
    expect((bodyOf((await save({ ...image, name: "Rope, recast twice" })).entity).about as Json).image).toBe(direct);
    // A work typed by name, with no id, still takes its poster from the link.
    const named = clone();
    named.about = { "@type": "Movie", name: "Rope", url: page };
    expect((bodyOf((await save({ ...named, name: "Rope by name" })).entity).about as Json).image).toBe(og);
  });

  it("keeps an image the body has, and the shared Person's picture is used without a read", async () => {
    const body = clone();
    castOf(body)[0]!.originalActor.image = "https://example.com/mine.jpg";
    await putEntity(env, { mediaType: LD_JSON, subtype: "Person", bytes: enc(JSON.stringify({ "@type": "Person", name: "Bradley Whitford", sameAs: "wikidata:Q352180", image: "https://commons.wikimedia.org/wiki/Special:FilePath/Shared.jpg" })), aliases: ["wikidata:Q352180"], ownerId: "someone" });
    const log: Log = { wikidata: [], pageimages: [] };
    vi.stubGlobal("fetch", wikimedia(log));
    const out = castOf(bodyOf((await save(body)).entity));
    expect((out[0]!.originalActor as Json).image).toBe("https://example.com/mine.jpg");
    expect((out[0]!.actor as Json).image).toBe("https://commons.wikimedia.org/wiki/Special:FilePath/Shared.jpg");
    expect(log.wikidata[0]!.searchParams.get("ids")).not.toContain("Q352180");
  });

  it("fills a work's missing poster, and leaves the body as given when Wikimedia fails", async () => {
    const body = clone();
    delete (body.about as Json).image;
    const stored = await save(body);
    expect((bodyOf(stored.entity).about as Json).image).toBeUndefined();
    // imdb:tt0040746 is searched on Wikidata; this fake has no such item, so nothing is added there.
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("offline");
    });
    const plain = clone();
    const failed = bodyOf((await save({ ...plain, name: "Rope, recast again" })).entity);
    expect(castOf(failed).every((r) => !(r.originalActor as Json).image)).toBe(true);
    expect(failed.name).toBe("Rope, recast again");
  });
});
