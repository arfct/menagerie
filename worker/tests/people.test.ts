import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findByAlias, getAliases, putEntity } from "../src/entities/store";
import { LD_JSON } from "../src/entities/types";
import { resolveHint } from "../src/resolvers";
import { parseWikidataRef, parseWikipediaUrl } from "../src/wikidata/things";
import { WIKIMEDIA_UA } from "../src/wikidata/client";
import { call, makePerson, type Json } from "./helpers";
import ropeCast from "./fixtures/cast/rope.wikitext?raw";
import ropeFilm from "./fixtures/cast/rope-film.json";
import ropePeople from "./fixtures/cast/rope-people.json";

// Plan 58, steps 1 to 3: a Person is a public figure, one shared record per
// Wikidata or IMDb id; Wikidata and Wikipedia links make things of the
// catalog type their item is; credits reads Rope from Wikidata and its
// article. Every Wikimedia request is answered here from fixtures read from
// Wikidata and Wikipedia; nothing reaches the network.

type Entities = Record<string, Record<string, unknown>>;
const ITEMS: Entities = { ...(ropeFilm as { entities: Entities }).entities, ...(ropePeople as { entities: Entities }).entities };
/** Which catalog classes each item reaches by P31/P279*, as the query service answers. */
const CLASSES: Record<string, string[]> = { Q109564: ["Q11424"], ...Object.fromEntries(Object.keys((ropePeople as { entities: Entities }).entities).map((q) => [q, ["Q5"]])) };

/** Wikidata's and Wikipedia's APIs over the fixtures; anything else refused. Logs each URL and its User-Agent. */
function wikimedia(log: { url: string; ua: string | null }[] = []): typeof fetch {
  return async (input, init) => {
    const url = new URL(String(input));
    log.push({ url: url.toString(), ua: new Headers(init?.headers).get("user-agent") });
    const p = url.searchParams;
    if (url.hostname === "www.wikidata.org" && p.get("action") === "wbgetentities" && p.get("ids")) {
      return Response.json({ entities: Object.fromEntries(p.get("ids")!.split("|").map((id) => [id, ITEMS[id] ?? { id, missing: "" }])) });
    }
    if (url.hostname === "www.wikidata.org" && p.get("action") === "wbgetentities" && p.get("sites") === "enwiki") {
      const titles = p.get("titles")!.split("|");
      const found = Object.values(ITEMS).filter((e) => titles.includes((e.sitelinks as Record<string, { title: string }> | undefined)?.enwiki?.title ?? ""));
      return Response.json({ entities: Object.fromEntries(found.length ? found.map((e) => [e.id, e]) : [["-1", { missing: "" }]]) });
    }
    if (url.hostname === "www.wikidata.org" && p.get("list") === "search") {
      return Response.json({ query: { search: p.get("srsearch") === "haswbstatement:P345=tt0040746" ? [{ title: "Q109564" }] : [] } });
    }
    if (url.hostname === "www.wikidata.org" && p.get("action") === "wbsearchentities") {
      return Response.json({ search: [{ id: "Q109564", label: "Rope", description: "1948 film by Alfred Hitchcock" }, { id: "Q102462", label: "James Stewart", description: "American actor (1908–1997)" }] });
    }
    if (url.hostname === "query.wikidata.org") {
      const query = new URLSearchParams(String(init?.body)).get("query") ?? "";
      const items = [...query.matchAll(/wd:(Q\d+)/g)].map((m) => m[1]!);
      const bindings = items.flatMap((i) => (CLASSES[i] ?? []).filter((c) => query.includes(`wd:${c} `) || query.includes(`wd:${c} }`)).map((c) => ({ item: { value: `http://www.wikidata.org/entity/${i}` }, class: { value: `http://www.wikidata.org/entity/${c}` } })));
      return Response.json({ results: { bindings } });
    }
    if (url.hostname === "en.wikipedia.org" && p.get("page") === "Rope (film)") {
      if (p.get("prop") === "sections") return Response.json({ parse: { sections: [{ line: "Plot", index: "1" }, { line: "Cast", index: "2" }, { line: "Production", index: "3" }] } });
      if (p.get("prop") === "wikitext" && p.get("section") === "2") return Response.json({ parse: { wikitext: { "*": ropeCast } } });
    }
    throw new TypeError(`fetch failed: ${url}`);
  };
}

let films = 0;
const rope = () =>
  putEntity(env, { mediaType: LD_JSON, subtype: "Movie", bytes: new TextEncoder().encode(JSON.stringify({ "@context": "https://schema.org", "@type": "Movie", name: "Rope", identifier: `rope-${++films}` })), title: "Rope", aliases: [`imdb:tt0040746`], ownerId: "someone" });

beforeEach(() => vi.stubGlobal("fetch", wikimedia()));
afterEach(() => vi.unstubAllGlobals());

describe("public people (plans/58, decision 1)", () => {
  it("refuses a Person without a Wikidata or IMDb id, pointing at Contact", async () => {
    const a = await makePerson("pp");
    const res = await call("POST", "/entities", { headers: a.headers, body: { media_type: LD_JSON, subtype: "Person", body: JSON.stringify({ "@type": "Person", name: "My aunt" }) } });
    expect(res.status).toBe(400);
    expect(res.text).toMatch(/Contact/);
  });

  it("keeps one shared record per id, whoever saves it, and leaves profiles alone", async () => {
    const a = await makePerson("pp");
    const b = await makePerson("pp");
    const one = await call("POST", "/entities", { headers: a.headers, body: { media_type: LD_JSON, subtype: "Person", body: JSON.stringify({ "@type": "Person", name: "Farley Granger", sameAs: "wikidata:Q240076" }) } });
    const two = await call("POST", "/entities", { headers: b.headers, body: { media_type: LD_JSON, subtype: "Person", body: JSON.stringify({ "@type": "Person", name: "Farley Granger (actor)" }), aliases: ["imdb:nm0335124", "wikidata:Q240076"] } });
    expect(one.status).toBeLessThan(300);
    expect((two.json.entity as Json | undefined)?.id ?? two.json.id).toBe((one.json.entity as Json | undefined)?.id ?? one.json.id);
    const [row] = await findByAlias(env, "wikidata:Q240076", [""]);
    expect(row).toMatchObject({ subtype: "Person", scope: "" });
    // A profile is a Person scoped to its user (ensureProfile), never matched to a public figure.
    const profile = await env.DB.prepare("SELECT scope FROM entity WHERE id = ?").bind(a.id).first<{ scope: string }>();
    if (profile) expect(profile.scope).toBe(a.id);
  });
});

describe("Wikidata identity (plans/58, decision 3)", () => {
  it("reads Wikidata ids and Wikipedia links", () => {
    expect(parseWikidataRef("wikidata:Q109564")).toBe("Q109564");
    expect(parseWikidataRef("https://www.wikidata.org/wiki/Q109564")).toBe("Q109564");
    expect(parseWikidataRef("https://m.wikidata.org/wiki/Special:EntityPage/Q1")).toBeNull();
    expect(parseWikipediaUrl("https://en.wikipedia.org/wiki/Rope_(film)")).toEqual({ site: "enwiki", title: "Rope (film)" });
    expect(parseWikipediaUrl("https://en.m.wikipedia.org/wiki/Star_Wars:_Episode_IV")).toEqual({ site: "enwiki", title: "Star Wars: Episode IV" });
    expect(parseWikipediaUrl("https://en.wikipedia.org/wiki/Special:Random")).toBeNull();
  });

  it("makes a pasted Wikipedia link a film, with its Wikidata and IMDb ids", async () => {
    const [c] = await resolveHint(env, null, { type: LD_JSON, hint: { url: "https://en.wikipedia.org/wiki/Rope_(film)" } });
    expect(c).toMatchObject({ subtype: "Movie", title: "Rope", aliases: ["wikidata:Q109564", "imdb:tt0040746"] });
    const body = JSON.parse(c!.entity_input!.body) as Json;
    expect(body).toMatchObject({ "@type": "Movie", name: "Rope", datePublished: "1948", director: { "@type": "Person", name: "Alfred Hitchcock", sameAs: "wikidata:Q7374" } });
    expect((body.actor as Json[])[0]).toEqual({ "@type": "Person", name: "James Stewart", sameAs: "wikidata:Q102462" });
  });

  it("makes a wikidata: id of a person a public Person with a Commons portrait", async () => {
    const [c] = await resolveHint(env, null, { type: LD_JSON, hint: { uri: "wikidata:Q102462" } });
    expect(c).toMatchObject({ subtype: "Person", title: "James Stewart" });
    expect(c!.aliases).toContain("wikidata:Q102462");
    const body = JSON.parse(c!.entity_input!.body) as Json;
    expect(body.birthDate).toBe("1908-05-20");
    expect(String(body.image)).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/Special:FilePath\//);
    expect(c!.aliases).toContain(`imdb:${String(((ITEMS.Q102462!.claims as Json).P345 as { mainsnak: { datavalue: { value: string } } }[])[0]!.mainsnak.datavalue.value)}`);
  });

  it("makes an IMDb title id of a film not yet stored a film, through Wikidata", async () => {
    const [c] = await resolveHint(env, null, { type: LD_JSON, hint: { uri: "imdb:tt0040746" } });
    expect(c).toMatchObject({ subtype: "Movie", title: "Rope", aliases: ["wikidata:Q109564", "imdb:tt0040746"] });
  });

  it("names a person whose only Wikidata name is the all-languages one (mul), not by its id", async () => {
    const stewart = ITEMS.Q102462 as { labels: Record<string, { language: string; value: string }> };
    const saved = stewart.labels;
    stewart.labels = { mul: { language: "mul", value: "James Stewart" } };
    try {
      const [c] = await resolveHint(env, null, { type: LD_JSON, hint: { uri: "wikidata:Q102462" } });
      expect(c).toMatchObject({ subtype: "Person", title: "James Stewart" });
    } finally {
      stewart.labels = saved;
    }
  });

  it("points a link at the film already stored under its IMDb id, which gains the Wikidata alias on save", async () => {
    const stored = await rope();
    const [c] = await resolveHint(env, null, { type: LD_JSON, hint: { uri: "wikidata:Q109564" } });
    expect(c!.entity_id).toBe(stored.entity.id);
    const again = await putEntity(env, { mediaType: LD_JSON, subtype: "Movie", bytes: new TextEncoder().encode(JSON.stringify({ "@type": "Movie", name: "Rope", x: films })), aliases: ["wikidata:Q109564", "imdb:tt0040746"], ownerId: "other" });
    expect(again.entity.id).toBe(stored.entity.id);
    expect(await getAliases(env, stored.entity.id)).toContain("wikidata:Q109564");
  });
});

describe("credits (plans/58, decision 4)", () => {
  it("answers Rope's ten cast members in credit order, the cameo last and uncredited", async () => {
    const log: { url: string; ua: string | null }[] = [];
    vi.stubGlobal("fetch", wikimedia(log));
    const a = await makePerson("cr");
    const film = await rope();
    const res = await call("GET", `/entities/${film.entity.id}/credits`, { headers: a.headers });
    expect(res.status).toBe(200);
    const credits = res.json as unknown as { role: string; characterName?: string; person: { name: string; sameAs: string | null; image?: string | null }; uncredited?: boolean; order: number; source: string }[];
    const cast = credits.filter((c) => c.role === "actor");
    expect(cast.map((c) => [c.characterName ?? "", c.person.name])).toEqual([
      ["Rupert Cadell", "James Stewart"],
      ["Brandon Shaw", "John Dall"],
      ["Phillip Morgan", "Farley Granger"],
      ["Mr. Henry Kentley", "Cedric Hardwicke"],
      ["Mrs. Anita Atwater", "Constance Collier"],
      ["Kenneth Lawrence", "Douglas Dick"],
      ["Mrs. Wilson", "Edith Evanson"],
      ["David Kentley", "Dick Hogan"],
      ["Janet Walker", "Joan Chandler"],
      ["", "Alfred Hitchcock"],
    ]);
    expect(cast.map((c) => c.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(cast.filter((c) => c.uncredited).map((c) => c.person.name)).toEqual(["Alfred Hitchcock"]);
    expect(cast[0]).toMatchObject({ person: { sameAs: "wikidata:Q102462" }, source: "https://en.wikipedia.org/wiki/Rope_(film)#Cast" });
    expect(cast[9]!.source).toBe("https://www.wikidata.org/wiki/Q109564#P161");
    expect(credits.filter((c) => c.role !== "actor").map((c) => [c.role, c.person.name, c.order])).toEqual([
      ["director", "Alfred Hitchcock", 1],
      ["composer", "David Buttolph", 1],
    ]);
    // Each person is a shared Person now; the film gained its Wikidata alias.
    const [stewart] = await findByAlias(env, "wikidata:Q102462", [""]);
    expect(stewart).toMatchObject({ subtype: "Person", scope: "" });
    expect(await getAliases(env, film.entity.id)).toContain("wikidata:Q109564");
    // Wikimedia is told who is asking.
    expect(log.length).toBeGreaterThan(0);
    expect(log.every((l) => l.ua === WIKIMEDIA_UA)).toBe(true);

    // Cached per work: a second read, even of another row for the same film, asks nothing.
    const quiet: { url: string; ua: string | null }[] = [];
    vi.stubGlobal("fetch", wikimedia(quiet));
    const again = await call("GET", `/entities/${film.entity.id}/credits`, { headers: a.headers });
    expect(again.json).toEqual(res.json);
    expect(quiet).toEqual([]);
  });

  it("answers nothing for a work with no Wikidata item", async () => {
    const a = await makePerson("cr");
    const made = await putEntity(env, { mediaType: LD_JSON, subtype: "Movie", bytes: new TextEncoder().encode(JSON.stringify({ "@type": "Movie", name: "Home video" })), ownerId: a.id });
    const res = await call("GET", `/entities/${made.entity.id}/credits`, { headers: a.headers });
    expect(res.status).toBe(200);
    expect(res.json).toEqual([]);
  });
});

describe("lookup (plans/58, decision 6)", () => {
  it("finds people by name, kept to the class", async () => {
    const { headers } = await makePerson("looker");
    const res = await call("GET", "/lookup?class=Person&q=James%20Stewart", { headers });
    expect(res.status).toBe(200);
    expect(res.json.q).toBe("James Stewart");
    const results = res.json.results as Json[];
    expect(results.map((r) => r.sameAs)).toEqual(["wikidata:Q102462"]);
    expect(results[0]).toMatchObject({ name: "James Stewart" });
    expect(String(results[0]!.image)).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/Special:FilePath\//);
    expect((await call("GET", "/lookup?class=Movie&q=Rope", { headers })).json.results).toMatchObject([{ sameAs: "wikidata:Q109564" }]);
    expect((await call("GET", "/lookup?class=Recipe&q=Rope", { headers })).status).toBe(400);
  });
});
