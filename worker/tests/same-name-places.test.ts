import { env } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addressMatches, candidateFromPlace, rankPlaces, SAME_NAME_CONFIDENCE, type GooglePlace } from "../src/resolvers/places";
import { AUTO_ADD_CONFIDENCE } from "../src/collections/routes";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Plan 32: two branches of one place share a name. A name alone never
// stores one of them unasked; an address, a neighborhood, or a point
// close to one branch settles it; a stored branch is no more the answer
// than an unstored one.

const GRAHAM: GooglePlace = { id: "ChIJgraham", displayName: { text: "Win Son" }, formattedAddress: "159 Graham Ave, Brooklyn, NY 11206, USA", location: { latitude: 40.7079, longitude: -73.9436 }, primaryType: "restaurant" };
const MONTROSE: GooglePlace = { id: "ChIJmontrose", displayName: { text: "Win Son" }, formattedAddress: "164 Montrose Ave, Brooklyn, NY 11206, USA", location: { latitude: 40.7073, longitude: -73.9428 }, primaryType: "restaurant" };
const SUNSET: GooglePlace = { id: "ChIJsunset", displayName: { text: "Win Son" }, formattedAddress: "5523 8th Ave, Brooklyn, NY 11220, USA", location: { latitude: 40.6334, longitude: -74.0045 }, primaryType: "restaurant" };
const BAKERY: GooglePlace = { id: "ChIJbakery", displayName: { text: "Win Son Bakery" }, formattedAddress: "164 Graham Ave, Brooklyn, NY 11206, USA", location: { latitude: 40.708, longitude: -73.9434 }, primaryType: "bakery" };

const withKey = { ...env, GOOGLE_PLACES_API_KEY: "test-key" };

/** Stands in for the Places API: every text search answers with the given hits, and the queries are kept. */
function stubPlaces(hits: GooglePlace[], queries: string[] = []) {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (!url.endsWith("/places:searchText")) return new Response("{}", { status: 404 });
    queries.push((JSON.parse(String(init?.body)) as { textQuery: string }).textQuery);
    return new Response(JSON.stringify({ places: hits }), { headers: { "content-type": "application/json" } });
  });
  return queries;
}

afterEach(() => vi.unstubAllGlobals());

describe("ranking hits that share a name", () => {
  it("marks each branch and keeps all of them below the auto-add line", () => {
    const cands = rankPlaces([GRAHAM, SUNSET, BAKERY], "Win Son", {});
    expect(cands.map((c) => c.same_name)).toEqual([2, 2, undefined]);
    for (const c of cands.slice(0, 2)) expect(c.confidence).toBeLessThanOrEqual(SAME_NAME_CONFIDENCE);
    expect(cands[0]!.confidence).toBeLessThan(AUTO_ADD_CONFIDENCE);
    // A name with one hit is as confident as before.
    const lone = rankPlaces([GRAHAM, BAKERY], "Win Son", {})[0]!;
    expect(lone.confidence).toBe(0.95);
    expect(lone.same_name).toBeUndefined();
  });

  it("an address singles out the branch it matches, wherever the search ranked it", () => {
    const cands = rankPlaces([GRAHAM, SUNSET], "Win Son", { address: "5523 8th Avenue, Brooklyn" });
    expect(cands[1]).toMatchObject({ title: "Win Son", subtitle: SUNSET.formattedAddress, confidence: 0.95, same_name: 2 });
    expect(cands[0]!.confidence).toBeLessThanOrEqual(SAME_NAME_CONFIDENCE);
    // A borough both branches share settles nothing.
    for (const c of rankPlaces([GRAHAM, SUNSET], "Win Son", { address: "Brooklyn, NY" })) expect(c.confidence).toBeLessThanOrEqual(SAME_NAME_CONFIDENCE);
  });

  it("a point settles it only when one branch is clearly the nearest", () => {
    const far = rankPlaces([GRAHAM, SUNSET], "Win Son", { near: { lat: 40.634, lng: -74.004 } });
    expect(far[1]).toMatchObject({ subtitle: SUNSET.formattedAddress, confidence: 0.95 });
    expect(far[0]!.confidence).toBeLessThanOrEqual(SAME_NAME_CONFIDENCE);
    // Two branches a block apart: a point between them is a bias, not a choice.
    for (const c of rankPlaces([GRAHAM, MONTROSE], "Win Son", { near: { lat: 40.7076, lng: -73.9432 } })) expect(c.confidence).toBeLessThanOrEqual(SAME_NAME_CONFIDENCE);
  });

  it("matches an address by street number and a word of the street", () => {
    expect(addressMatches("159 Graham Ave", GRAHAM.formattedAddress!)).toBe(true);
    expect(addressMatches("159 Graham Avenue, Brooklyn NY", GRAHAM.formattedAddress!)).toBe(true);
    expect(addressMatches("164 Graham Ave", GRAHAM.formattedAddress!)).toBe(false);
    expect(addressMatches("Brooklyn, NY", GRAHAM.formattedAddress!)).toBe(true);
    expect(addressMatches("Williamsburg", GRAHAM.formattedAddress!)).toBe(false);
    expect(addressMatches("", GRAHAM.formattedAddress!)).toBe(false);
  });
});

describe("add_items with two same-name places", () => {
  async function collection() {
    const a = await makePerson("importer");
    const c = (await call("POST", "/collections", { headers: a.headers, body: { title: "Taiwanese" } })).json;
    return { a, c };
  }

  it("adds neither from the name alone and offers both as choices", async () => {
    stubPlaces([GRAHAM, SUNSET, BAKERY]);
    const { a, c } = await collection();
    const r = await call("POST", `/collections/${c.id}/items`, { headers: a.headers, env: withKey, body: { items: [{ resolve: { type: LD_JSON, subtype: "Place", hint: { text: "Win Son" } } }] } });
    expect(r.status).toBe(200);
    expect(r.json.added).toEqual([]);
    expect(r.json.results).toEqual([{ index: 0, status: "unresolved" }]);
    const choices = (r.json.unresolved as { candidates: Json[] }[])[0]!.candidates;
    expect(choices.filter((x) => x.same_name === 2).map((x) => x.subtitle)).toEqual([GRAHAM.formattedAddress, SUNSET.formattedAddress]);
    for (const x of choices) expect(x.confidence as number).toBeLessThan(AUTO_ADD_CONFIDENCE);
  });

  it("resolves each row to its own branch given its address, searching with it", async () => {
    const queries = stubPlaces([GRAHAM, SUNSET]);
    const { a, c } = await collection();
    const r = await call("POST", `/collections/${c.id}/items`, {
      headers: a.headers,
      env: withKey,
      body: { items: [{ resolve: { type: LD_JSON, hint: { text: "Win Son", address: "5523 8th Ave, Brooklyn, NY 11220" } }, note: "Sunset Park" }, { resolve: { type: LD_JSON, hint: { text: "Win Son", address: "159 Graham Ave, Brooklyn, NY 11206" } }, note: "Williamsburg" }] },
    });
    expect(r.status).toBe(200);
    expect(queries).toEqual(["Win Son, 5523 8th Ave, Brooklyn, NY 11220", "Win Son, 159 Graham Ave, Brooklyn, NY 11206"]);
    expect((r.json.results as Json[]).map((x) => x.status)).toEqual(["added", "added"]);
    const added = r.json.added as Json[];
    expect(added.map((i) => i.note)).toEqual(["Sunset Park", "Williamsburg"]);
    expect(added.map((i) => ((i.entity as Json).aliases as string[])[0])).toEqual(["google-place:ChIJsunset", "google-place:ChIJgraham"]);
  });

  it("a neighborhood goes into the search; the branch it finds alone is stored", async () => {
    const queries = stubPlaces([SUNSET, BAKERY]);
    const { a, c } = await collection();
    const r = await call("POST", `/collections/${c.id}/items`, { headers: a.headers, env: withKey, body: { items: [{ resolve: { type: LD_JSON, hint: { text: "Win Son", neighborhood: "Sunset Park" } } }] } });
    expect(queries).toEqual(["Win Son, Sunset Park"]);
    expect((r.json.results as Json[])[0]).toMatchObject({ status: "added" });
    expect(((r.json.added as Json[])[0]!.entity as Json).title).toBe("Win Son");
  });

  it("a branch someone already stored is still a choice, not the answer", async () => {
    stubPlaces([GRAHAM, SUNSET]);
    const { a, c } = await collection();
    // One branch is on record, under its Place ID.
    expect([200, 201]).toContain((await call("POST", "/entities", { headers: a.headers, body: candidateFromPlace(GRAHAM, 1).entity_input })).status);
    const r = await call("POST", `/collections/${c.id}/items`, { headers: a.headers, env: withKey, body: { items: [{ resolve: { type: LD_JSON, subtype: "Place", hint: { text: "Win Son" } } }] } });
    expect(r.json.results).toEqual([{ index: 0, status: "unresolved" }]);
    const choices = (r.json.unresolved as { candidates: Json[] }[])[0]!.candidates;
    expect(choices.map((x) => x.same_name)).toEqual([2, 2]);
    expect(choices.some((x) => typeof x.entity_id === "string")).toBe(true);
  });

  it("resolve_entity carries same_name to the caller", async () => {
    stubPlaces([GRAHAM, SUNSET]);
    const r = await call("POST", "/entities/resolve", { headers: (await makePerson("resolver")).headers, env: withKey, body: { type: LD_JSON, hint: { text: "Win Son", neighborhood: "Brooklyn" } } });
    expect(r.status).toBe(200);
    expect((r.json.candidates as Json[]).map((x) => x.same_name)).toEqual([2, 2]);
  });
});
