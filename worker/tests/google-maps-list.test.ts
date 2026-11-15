import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import tools from "@menagerie/spec/tools.json";
import { fetchMapsList, getlistUrl, isListLink, listIdOf, MAX_PLACES, parseGetlist, placeHint } from "../src/imports/google-list";
import { parseGoogleUrl } from "../src/resolvers/google";
import eastVillage from "./fixtures/google-maps-list/east-village-trending.getlist.txt?raw";
import missing from "./fixtures/google-maps-list/missing.getlist.txt?raw";
import { call, makePerson, type Json } from "./helpers";

// Issue #107: a Google Maps shared list, from its link, into a collection.
// Google's answers are recorded (fixtures/google-maps-list/README.md); no
// test reaches the network.

const EV_ID = "tiPxjJQ8RBGwKODo4SpMYQ";
/** The short links and where Google sent them, recorded 2026-11-15. */
const EV_SHORT = "https://maps.app.goo.gl/Had5wHRNPtCDD75w7?g_st=ic";
const EV_LONG = "https://www.google.com/maps/placelists/list/tiPxjJQ8RBGwKODo4SpMYQ?g_ep=CAISEjI1LjExLjMuNzM1NDg4OTYwMBgAIJjQAypjLDk0MjI0ODI1LDk0MjI3MjQ3LDk0MjI3MjQ4LDk0MjMxMTg4LDQ3MDcxNzA0LDQ3MDY5NTA4LDk0MjE4NjQxLDk0MjAzMDE5LDQ3MDg0MzA0LDk0MjA4NDU4LDk0MjA4NDQ3QgJVUw%3D%3D&g_st=ic";
const LISBON_SHORT = "https://maps.app.goo.gl/H9scEpCxwiEaoufJ8";
const LISBON_LONG = "https://www.google.com/maps/@/data=!3m1!4b1!4m3!11m2!2sCj_ZhLlUT_SZDX3_iYeOQIVTK8PoJQ!3e3?entry=tts&g_ep=EgoyMDI2MDQwOC4wKgBIAVAD&skid=7b8e548a-8a1d-4180-99ed-115784b7b1e6";
/** A place's share link, which is not a list. */
const PLACE_SHORT = "https://maps.app.goo.gl/TMdWtF6Rg1BwnHx27?g_st=ic";
const PLACE_LONG = "https://maps.google.com/?q=Shukette,+230+9th+Ave,+New+York,+NY+10001&ftid=0x89c259a8a3d9a6b9:0xa91f343a1ae86384&entry=gps";

const TABLE_MERCATO_CID = "11946239357420743620";
const OWNER_ACCOUNT = "113161963293203906031";

const redirects: Record<string, string> = { [EV_SHORT]: EV_LONG, [LISBON_SHORT]: LISBON_LONG, [PLACE_SHORT]: PLACE_LONG };

interface Google {
  log: string[];
  fetch: typeof fetch;
}

/**
 * Google as recorded: the short links' redirects, getlist's answer for the
 * East Village list (and the missing answer for any other id), and a Places
 * text search that finds each list place by its name, at its own customer id.
 */
function google(opts: { getlist?: (url: string) => Response; places?: (query: string) => Record<string, unknown>[] } = {}): Google {
  const log: string[] = [];
  const list = parseGetlist(eastVillage)!;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    log.push(url);
    if (redirects[url]) return new Response(null, { status: 302, headers: { location: redirects[url] } });
    if (url.startsWith("https://www.google.com/maps/preview/entitylist/getlist")) {
      if (opts.getlist) return opts.getlist(url);
      return new Response(url.includes(`!1s${EV_ID}!`) ? eastVillage : missing, { headers: { "content-type": "application/json; charset=UTF-8" } });
    }
    if (url.endsWith("/places:searchText")) {
      const query = (JSON.parse(String(init?.body ?? "{}")) as { textQuery: string }).textQuery;
      const found = opts.places
        ? opts.places(query)
        : list.places.filter((p) => query.startsWith(p.name.replace(/,\s*/g, " "))).map((p) => ({ id: `ChIJ${p.cid}`, displayName: { text: p.name }, formattedAddress: `${p.name} St, New York, NY 10003`, location: { latitude: p.lat, longitude: p.lng }, primaryType: "restaurant", googleMapsUri: `https://maps.google.com/?cid=${p.cid}` }));
      return Response.json({ places: found });
    }
    if (/(^|\.)google\.com\/maps|maps\.google\.com/.test(url)) throw new Error(`the Worker must never load a Maps page: ${url}`);
    return new Response("", { status: 404 });
  }) as typeof fetch;
  return { log, fetch: fetcher };
}

const withKey = { ...env, GOOGLE_PLACES_API_KEY: "test-key" };

describe("reading a Google Maps list", () => {
  it("reads every place of a recorded list in order, with its note, point, and customer id, and nothing of its owner", () => {
    const list = parseGetlist(eastVillage)!;
    expect(list).toMatchObject({ id: EV_ID, title: "East Village: Trending", count: 13 });
    expect(list.places).toHaveLength(13);
    expect(list.places.map((p) => p.name).slice(0, 3)).toEqual(["TABLE Mercato", "Good Time Country Buffet", "June Baby"]);
    expect(list.places[0]).toMatchObject({ name: "TABLE Mercato", lat: 40.7292519, lng: -73.986034, cid: TABLE_MERCATO_CID });
    expect(list.places[0]!.note).toMatch(/^Open until SOLD OUT/);
    // The second half of the feature id, a signed int64, is the unsigned customer id.
    expect(list.places[2]!.cid).toBe("3693948525331561306");
    // The owner's name, photo, and account id are never read.
    expect(JSON.stringify(list)).not.toContain(OWNER_ACCOUNT);
    expect(JSON.stringify(list)).not.toContain("googleusercontent");
  });

  it("reads a private or missing list, or anything else, as no list", () => {
    expect(parseGetlist(missing)).toBeNull();
    expect(parseGetlist("<html>")).toBeNull();
    expect(parseGetlist(")]}'\n[]")).toBeNull();
  });

  it("finds the list id in every form a list link takes, and in no other link", () => {
    expect(listIdOf(EV_LONG)).toBe(EV_ID);
    expect(listIdOf(LISBON_LONG)).toBe("Cj_ZhLlUT_SZDX3_iYeOQIVTK8PoJQ");
    expect(listIdOf("https://www.google.com/maps/@46.889424,0.1194148,6z/data=!4m3!11m2!2s1KbZtik1IdXyNhwfXEb3P9vaZvzU!3e3")).toBe("1KbZtik1IdXyNhwfXEb3P9vaZvzU");
    expect(listIdOf("https://www.google.com/maps/@/data=!3m1!4b1!4m2!11m1!2sKRz1oIXXTBe4pV-P1hXHQw")).toBe("KRz1oIXXTBe4pV-P1hXHQw");
    expect(listIdOf(`https://maps.app.goo.gl/?link=${encodeURIComponent(EV_LONG)}`)).toBe(EV_ID);
    expect(listIdOf(PLACE_LONG)).toBeNull();
    expect(listIdOf("https://www.google.com/maps/place/Sey+Coffee/data=!4m2!3m1!1s0x89c25bd6e6d1c4e3:0x7f2b6a1d2c3e4f50")).toBeNull();
    expect(listIdOf(`https://evil.example/maps/placelists/list/${EV_ID}`)).toBeNull();
    expect(isListLink(EV_SHORT)).toBe(true);
    expect(isListLink("https://example.com/")).toBe(false);
  });

  it("hints each place by its customer id, name, address, and point, as any Maps link would", () => {
    const hint = placeHint({ name: "Rutina Café", note: "", address: "Av.Gral Rivera 2958, 11300 Montevideo", lat: -34.9, lng: -56.15, cid: "1624074391358144287" });
    expect(hint).toMatchObject({ text: "Rutina Café", address: "Av.Gral Rivera 2958, 11300 Montevideo", near: { lat: -34.9, lng: -56.15 } });
    expect(parseGoogleUrl(hint.url!)).toMatchObject({ name: "Rutina Café", address: "Av.Gral Rivera 2958, 11300 Montevideo", cid: "1624074391358144287", lat: -34.9, lng: -56.15 });
  });

  it("follows a short link's redirects to the list and asks Google once, never loading the Maps page", async () => {
    const g = google();
    const got = await fetchMapsList(env, EV_SHORT, g.fetch);
    expect(got).toMatchObject({ list: { id: EV_ID, title: "East Village: Trending" }, truncated: false });
    expect(g.log).toEqual([EV_SHORT, getlistUrl(EV_ID)]);
  });

  it("says which way a link failed: not a list, no public list, or no answer", async () => {
    expect(await fetchMapsList(env, PLACE_SHORT, google().fetch)).toEqual({ error: "not_a_list" });
    expect(await fetchMapsList(env, "https://example.com/list", google().fetch)).toEqual({ error: "not_a_list" });
    expect(await fetchMapsList(env, LISBON_SHORT, google().fetch)).toEqual({ error: "not_found" });
    expect(await fetchMapsList(env, EV_SHORT, google({ getlist: () => new Response("", { status: 429 }) }).fetch)).toEqual({ error: "unreachable" });
  });

  it("asks the page fetcher when Google refuses the Worker", async () => {
    const relayEnv = { ...env, OG_FETCHER_URL: "https://fetcher.example/fetch", OG_FETCHER_TOKEN: "t" };
    const g = google({ getlist: () => new Response("", { status: 429 }) });
    const viaRelay = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === relayEnv.OG_FETCHER_URL) return Response.json({ final_url: getlistUrl(EV_ID), status: 200, content_type: "application/json", text: eastVillage });
      return g.fetch(input, init);
    }) as typeof fetch;
    const got = await fetchMapsList(relayEnv, EV_SHORT, viaRelay);
    expect(got).toMatchObject({ list: { id: EV_ID }, truncated: false });
  });

  it(`reads at most ${MAX_PLACES} places and says the list had more`, async () => {
    const data = JSON.parse(eastVillage.slice(eastVillage.indexOf("\n") + 1)) as unknown[][];
    const root = data[0] as unknown[];
    const rows = root[8] as unknown[];
    root[8] = Array.from({ length: 130 }, (_, i) => rows[i % rows.length]);
    root[12] = 130;
    const big = `)]}'\n${JSON.stringify(data)}`;
    const got = await fetchMapsList(env, EV_SHORT, google({ getlist: () => new Response(big) }).fetch);
    expect(got).toMatchObject({ list: { count: 130 }, truncated: true });
    expect("list" in got && got.list.places).toHaveLength(MAX_PLACES);
  });
});

describe("POST /imports/google-maps-list", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("makes a collection of the list's places in its order, with its notes and the list as their source", async () => {
    const ada = await makePerson("lister");
    vi.stubGlobal("fetch", google().fetch);
    const r = await call("POST", "/imports/google-maps-list", { headers: ada.headers, body: { url: EV_SHORT }, env: withKey });
    expect(r.status).toBe(200);
    expect(r.json.list).toEqual({ title: "East Village: Trending", description: "Places gaining attention in the Maps community this week. Best for discovering the latest hot spot.", count: 13, read: 13, truncated: false, url: `https://www.google.com/maps/placelists/list/${EV_ID}` });
    const results = r.json.results as Json[];
    expect(results.map((x) => x.status)).toEqual(Array(13).fill("added"));
    const col = await call("GET", `/collections/${r.json.collection_id}`, { headers: ada.headers });
    expect(col.json.title).toBe("East Village: Trending");
    const items = col.json.items as Json[];
    expect(items.map((i) => (i.entity as Json).title)).toEqual(results.map((x) => x.name));
    expect(items[0]!.note).toMatch(/^Open until SOLD OUT/);
    expect(items[0]!.source).toMatchObject({ name: "East Village: Trending", url: `https://www.google.com/maps/placelists/list/${EV_ID}` });
    expect((items[0]!.entity as Json).aliases).toContain(`https://maps.google.com/?cid=${TABLE_MERCATO_CID}`);
    // Nothing of the list's owner is stored.
    expect(JSON.stringify(col.json)).not.toContain(OWNER_ACCOUNT);
  });

  it("lists the places that did not resolve, with their candidates, and adds the rest", async () => {
    const ada = await makePerson("lister");
    // Two branches of June Baby, neither at the list's customer id: a choice, never a guess (plans/32).
    const branches = [1, 2].map((n) => ({ id: `ChIJjune${n}`, displayName: { text: "June Baby" }, formattedAddress: `${n} Main St, New York, NY 1000${n}`, googleMapsUri: `https://maps.google.com/?cid=99${n}` }));
    const base = google();
    const g = google({ places: (q) => (q.startsWith("June Baby") ? branches : []) });
    vi.stubGlobal("fetch", (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/places:searchText") && !String(init?.body).includes("June Baby")) return base.fetch(input, init);
      return g.fetch(input, init);
    }) as typeof fetch);
    const r = await call("POST", "/imports/google-maps-list", { headers: ada.headers, body: { url: EV_SHORT, title: "EV" }, env: withKey });
    expect(r.status).toBe(200);
    const results = r.json.results as Json[];
    const june = results.find((x) => x.name === "June Baby")!;
    expect(june.status).toBe("unresolved");
    expect((june.candidates as Json[]).map((c) => c.subtitle)).toEqual(["1 Main St, New York, NY 10001", "2 Main St, New York, NY 10002"]);
    expect(results.filter((x) => x.status === "added")).toHaveLength(12);
    const col = await call("GET", `/collections/${r.json.collection_id}`, { headers: ada.headers });
    expect(col.json.title).toBe("EV");
    expect(col.json.items).toHaveLength(12);
  });

  it("without the Places API, stores each place from the list's own customer id", async () => {
    const ada = await makePerson("lister");
    const g = google();
    vi.stubGlobal("fetch", g.fetch);
    const r = await call("POST", "/imports/google-maps-list", { headers: ada.headers, body: { url: EV_LONG } });
    expect(r.status).toBe(200);
    expect((r.json.results as Json[]).map((x) => x.status)).toEqual(Array(13).fill("added"));
    expect(g.log.filter((u) => u.includes("places.googleapis.com"))).toEqual([]);
  });

  it("adds into a collection the caller can edit, and a second import reports what is already there", async () => {
    const ada = await makePerson("lister");
    const bo = await makePerson("other");
    vi.stubGlobal("fetch", google().fetch);
    const first = await call("POST", "/imports/google-maps-list", { headers: ada.headers, body: { url: EV_SHORT }, env: withKey });
    const id = first.json.collection_id as string;
    const again = await call("POST", "/imports/google-maps-list", { headers: ada.headers, body: { url: EV_SHORT, collection_id: id }, env: withKey });
    expect(again.json.collection_id).toBe(id);
    expect((again.json.results as Json[]).map((x) => x.status)).toEqual(Array(13).fill("already"));
    // Someone who can't see the collection is told it isn't there, before Google is asked.
    const g = google();
    vi.stubGlobal("fetch", g.fetch);
    const refused = await call("POST", "/imports/google-maps-list", { headers: bo.headers, body: { url: EV_SHORT, collection_id: id }, env: withKey });
    expect(refused.status).toBe(404);
    expect(g.log).toEqual([]);
  });

  it("answers a link that is not a list, a list that is not public, and a signed-out caller", async () => {
    const ada = await makePerson("lister");
    vi.stubGlobal("fetch", google().fetch);
    expect((await call("POST", "/imports/google-maps-list", { headers: ada.headers, body: { url: PLACE_SHORT } })).status).toBe(400);
    const gone = await call("POST", "/imports/google-maps-list", { headers: ada.headers, body: { url: LISBON_SHORT } });
    expect(gone.status).toBe(404);
    expect(gone.json.message).toMatch(/Takeout/);
    expect((await call("POST", "/imports/google-maps-list", { body: { url: EV_SHORT } })).status).toBe(401);
  });

  it("is an MCP tool", () => {
    const tool = (tools as { name: string; scope: string }[]).find((t) => t.name === "import_google_maps_list");
    expect(tool).toMatchObject({ scope: "write:collections" });
  });
});
