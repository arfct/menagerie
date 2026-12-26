import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { normalizePalette } from "../src/resolvers/colors";
import { parseMapsUrl, placeToLd } from "../src/resolvers/places";
import { asinFromUrl, productCandidateFromHtml, productCandidateFromUrl } from "../src/resolvers/products";
import { cleanRecipe, ingredientsHash, normalizeIngredients, recipeCandidateFromHtml } from "../src/resolvers/recipes";
import { resolveHint, sniffSubtype } from "../src/resolvers";
import { canonicalUrl } from "../src/resolvers/types";
import { COLORS_MEDIA_TYPE, LD_JSON } from "../src/entities/types";
import { checkBody } from "@menagerie/spec/catalog/schema";
import { call, makePerson, type Json } from "./helpers";

// Step 9's exit test per type: messy input yields candidates with
// confidence, and two people adding the same thing produce one row.

const PLACE = { id: "ChIJsey123", displayName: { text: "Sey Coffee" }, formattedAddress: "18 Grattan St, Brooklyn, NY 11206", location: { latitude: 40.7052, longitude: -73.9339 }, primaryType: "coffee_shop", types: ["coffee_shop", "cafe", "point_of_interest"], googleMapsUri: "https://maps.google.com/?cid=1", websiteUri: "https://www.seycoffee.com/?utm_source=maps" };

function placesFetcher(log: string[] = []): typeof fetch {
  return async (input, init) => {
    const url = String(input);
    log.push(url);
    if (url.endsWith("/places:searchText")) {
      const body = JSON.parse(String(init?.body)) as { textQuery: string };
      const places = /sey/i.test(body.textQuery) ? [PLACE, { ...PLACE, id: "ChIJother", displayName: { text: "Sey Coffee Roastery" } }] : [];
      return new Response(JSON.stringify({ places }), { headers: { "content-type": "application/json" } });
    }
    if (url.includes("/places/ChIJsey123")) return new Response(JSON.stringify(PLACE), { headers: { "content-type": "application/json" } });
    return new Response("{}", { status: 404 });
  };
}

const withKey = { ...env, GOOGLE_PLACES_API_KEY: "test-key" };

describe("places", () => {
  it("parses Google and Apple Maps URLs", () => {
    expect(parseMapsUrl("https://www.google.com/maps/place/Sey+Coffee/@40.7052,-73.9339,17z/data=!4m6!3m5!1s0x89c25bd6e6d1c4e3:0x7f2b6a1d2c3e4f50!8m2")).toMatchObject({ name: "Sey Coffee", lat: 40.7052, lng: -73.9339, cid: String(BigInt("0x7f2b6a1d2c3e4f50")) });
    expect(parseMapsUrl("https://www.google.com/maps/search/?api=1&query=Sey+Coffee&query_place_id=ChIJsey123")).toMatchObject({ name: "Sey Coffee", placeId: "ChIJsey123" });
    expect(parseMapsUrl("https://maps.apple.com/?q=Sey%20Coffee&ll=40.7052,-73.9339")).toMatchObject({ name: "Sey Coffee", lat: 40.7052 });
    expect(parseMapsUrl("https://example.com/not-a-map")).toBeNull();
  });

  it("builds JSON-LD with the Place ID as identifier and alias", () => {
    const ld = placeToLd(PLACE);
    expect(ld).toMatchObject({ "@type": "Place", name: "Sey Coffee", identifier: "google-place:ChIJsey123", geo: { latitude: 40.7052 }, additionalType: "coffee_shop" });
    expect((ld.keywords as string[])).toEqual(["coffee_shop", "cafe"]);
  });

  it("resolves a Maps URL through Places search with coordinates as bias, ranking the exact name first", async () => {
    const a = await makePerson("resolver");
    const log: string[] = [];
    const cands = await resolveHint(withKey, { personId: a.id, clientId: "session", via: null, scopes: ["read"], tokenId: null }, { type: LD_JSON, hint: { url: "https://www.google.com/maps/place/Sey+Coffee/@40.7052,-73.9339,17z" } }, { fetcher: placesFetcher(log) });
    expect(log[0]).toMatch(/searchText/);
    expect(cands[0]).toMatchObject({ title: "Sey Coffee", subtype: "Place", confidence: 0.95 });
    // The Maps page by customer id is an alias too (plans/38).
    expect(cands[0]!.aliases).toEqual(["google-place:ChIJsey123", "https://www.seycoffee.com/", "https://maps.google.com/?cid=1"]);
    expect(cands[1]!.confidence).toBeLessThan(cands[0]!.confidence);
  });

  it("resolves a Place ID URI by details and returns nothing without a key", async () => {
    const byId = await resolveHint(withKey, null, { type: LD_JSON, hint: { uri: "google-place:ChIJsey123" } }, { fetcher: placesFetcher() });
    expect(byId[0]).toMatchObject({ title: "Sey Coffee", confidence: 1 });
    expect(await resolveHint(env, null, { type: LD_JSON, hint: { text: "Sey Coffee" }, subtype: "Place" }, { fetcher: placesFetcher() })).toEqual([]);
  });

  it("two people adding the same place from different inputs share one entity", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const viewer = (id: string) => ({ personId: id, clientId: "session" as const, via: null, scopes: ["read"] as ["read"], tokenId: null });
    const first = await resolveHint(withKey, viewer(a.id), { type: LD_JSON, hint: { text: "Sey Coffee" }, subtype: "Place" }, { fetcher: placesFetcher() });
    const stored = await call("POST", "/entities", { headers: a.headers, body: first[0]!.entity_input });
    expect(stored.status).toBe(201);
    // Bob pastes a Maps URL; the resolver's hit matches the stored alias and carries the entity id.
    const second = await resolveHint(withKey, viewer(b.id), { type: LD_JSON, hint: { url: "https://www.google.com/maps/place/Sey+Coffee/@40.7052,-73.9339,17z" } }, { fetcher: placesFetcher() });
    expect(second[0]).toMatchObject({ entity_id: stored.json.id, confidence: 0.95 });
    expect(second[0]!.entity_input).toBeUndefined();
  });
});

describe("recipes", () => {
  const PAGE = (extra = "") => `<!doctype html><html><head><title>Toast | Site</title><link rel="canonical" href="https://recipes.example/toast/"><meta property="og:url" content="https://recipes.example/toast?utm_source=x">
    <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage"},{"@type":"Recipe","name":"<b>Perfect</b> Toast","recipeIngredient":["2 slices bread","1 tbsp butter (softened)"],"recipeInstructions":[{"@type":"HowToStep","text":"Toast the <em>bread</em>."},{"@type":"HowToSection","itemListElement":[{"@type":"HowToStep","text":"Butter it."}]}],"review":[{"x":1}],"aggregateRating":{"ratingValue":5}${extra}}]}</script></head><body></body></html>`;

  it("extracts and cleans the JSON-LD recipe, with canonical URL and ingredient hash aliases", async () => {
    const c = (await recipeCandidateFromHtml(PAGE(), "https://recipes.example/toast?utm_source=x"))!;
    expect(c).toMatchObject({ subtype: "Recipe", title: "Perfect Toast", confidence: 0.95 });
    const body = JSON.parse(c.entity_input!.body) as Record<string, unknown>;
    expect(body.recipeInstructions).toEqual(["Toast the bread.", "Butter it."]);
    expect(body.review).toBeUndefined();
    expect(body.url).toBe("https://recipes.example/toast");
    expect(c.aliases![0]).toBe("https://recipes.example/toast");
    expect(c.aliases![1]).toMatch(/^ingredients:[0-9a-f]{32}$/);
  });

  it("keeps the names of a recipe's sections, and cleaning twice changes nothing", () => {
    const section = (name: string, ...steps: unknown[]) => ({ "@type": "HowToSection", name, itemListElement: steps });
    const once = cleanRecipe({ recipeInstructions: ["Preheat.", section("<b>Batter</b>", { "@type": "HowToStep", text: "Whisk the <em>eggs</em>." }, "Rest."), section("", { text: "Fry." }), section("Empty"), { "@type": "HowToStep", name: "Serve." }] }, "https://e.example/");
    expect(once.recipeInstructions).toEqual(["Preheat.", section("Batter", "Whisk the eggs.", "Rest."), "Fry.", "Serve."]);
    expect(cleanRecipe(once, "https://e.example/")).toEqual(once);
  });

  it("hashes ingredients the same across quantities and hosts", async () => {
    expect(normalizeIngredients(["2 slices bread", "1 tbsp butter (softened)"])).toEqual(["bread", "butter"]);
    expect(normalizeIngredients(["Butter, 1 stick", "4 slices of Bread"])).toEqual(["bread", "butter"]);
    const a = await ingredientsHash({ recipeIngredient: ["2 slices bread", "1 tbsp butter"] });
    const b = await ingredientsHash({ recipeIngredient: ["4 slices Bread", "butter, 1 stick"] });
    expect(a).toBe(b);
    expect(await ingredientsHash({})).toBeNull();
  });

  it("resolves a recipe URL through a fetched page and a pasted body", async () => {
    const fetcher: typeof fetch = async () => new Response(PAGE(), { headers: { "content-type": "text/html" } });
    const cands = await resolveHint(env, null, { type: LD_JSON, hint: { url: "https://recipes.example/toast" } }, { fetcher });
    expect(cands[0]).toMatchObject({ subtype: "Recipe", title: "Perfect Toast" });
    const pasted = await resolveHint(env, null, { type: LD_JSON, hint: { body: '{"@type":"Recipe","name":"Paste","recipeIngredient":["1 egg"]}' } }, { fetcher });
    expect(pasted[0]).toMatchObject({ subtype: "Recipe", title: "Paste" });
    expect(sniffSubtype(LD_JSON, null, { body: '{"@type":"Recipe"}' })).toBe("Recipe");
  });
});

describe("products", () => {
  it("reads ASINs, GTINs, OpenGraph, and JSON-LD Product", () => {
    expect(asinFromUrl("https://www.amazon.com/Some-Thing/dp/B08N5WRWNW/ref=sr_1_1?keywords=x")).toBe("B08N5WRWNW");
    expect(asinFromUrl("https://shop.example/dp/notanasin")).toBeNull();
    const html = `<html><head><title>T</title><meta property="og:title" content="Creator Micro"><meta property="og:image" content="https://img.example/m.png"><meta property="product:price:amount" content="199"><meta property="product:price:currency" content="USD"><meta property="product:gtin" content="0012345678905"><link rel="canonical" href="https://shop.example/creator-micro?ref=abc"></head></html>`;
    const c = productCandidateFromHtml(html, "https://shop.example/creator-micro?utm_source=x");
    expect(c).toMatchObject({ subtype: "Product", title: "Creator Micro", confidence: 0.8 });
    expect(c.aliases).toEqual(["gtin:0012345678905", "https://shop.example/creator-micro"]);
    const body = JSON.parse(c.entity_input!.body) as Record<string, unknown>;
    expect(body.offers).toEqual({ "@type": "Offer", price: "199", priceCurrency: "USD" });
    const fallback = productCandidateFromUrl("https://www.amazon.com/dp/B08N5WRWNW?tag=x");
    expect(fallback).toMatchObject({ confidence: 0.3, title: "Amazon B08N5WRWNW" });
    expect(fallback.aliases![0]).toBe("asin:B08N5WRWNW");
  });

  it("falls back to a URL candidate when the site refuses the fetch", async () => {
    const fetcher: typeof fetch = async () => new Response("blocked", { status: 403 });
    const cands = await resolveHint(env, null, { type: LD_JSON, subtype: "Product", hint: { url: "https://shop.example/thing" } }, { fetcher });
    expect(cands[0]).toMatchObject({ subtype: "Product", confidence: 0.3 });
  });

  it("canonicalizes URLs", () => {
    expect(canonicalUrl("https://Shop.example/a/?utm_source=x&b=1&a=2#frag")).toBe("https://shop.example/a/?a=2&b=1");
    expect(canonicalUrl("https://shop.example/a/")).toBe("https://shop.example/a");
    expect(canonicalUrl("ftp://x")).toBeNull();
  });
});

describe("colors", () => {
  it("normalizes pasted palettes and hashes them identically", async () => {
    expect(normalizePalette("FF0000, 00ff00 ,#0000FF")).toBe("#ff0000\n#00ff00\n#0000ff\n");
    expect(normalizePalette('["#fff", {"hex": "#000", "name": "Ink"}]')).toBe("#fff\n#000\tInk\n");
    expect(normalizePalette("oklch( 70%  0.1 30 )  Warm\n// comment\nnot a color\n")).toBe("oklch(70% 0.1 30)\tWarm\n");
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const one = await call("POST", "/entities", { headers: a.headers, body: { media_type: COLORS_MEDIA_TYPE, body: "#FF0000\n#00FF00\n", title: "RG" } });
    const two = await call("POST", "/entities", { headers: b.headers, body: { media_type: COLORS_MEDIA_TYPE, body: "ff0000, 00ff00" } });
    expect(two.status).toBe(200);
    expect(two.json.id).toBe(one.json.id);
    const resolved = await call("POST", "/entities/resolve", { headers: a.headers, body: { type: COLORS_MEDIA_TYPE, hint: { body: "#ff0000\n#00ff00" } } });
    expect((resolved.json.candidates as Json[])[0]).toMatchObject({ entity_id: one.json.id, confidence: 1 });
    // Pasted colors resolve to a JSON-LD Palette (plans/43), asked for by either name.
    const fresh = await call("POST", "/entities/resolve", { headers: a.headers, body: { type: COLORS_MEDIA_TYPE, hint: { text: "123456 abcdef" } } });
    const candidate = (fresh.json.candidates as Json[])[0]!;
    expect(candidate).toMatchObject({ media_type: LD_JSON, subtype: "Palette", confidence: 0.9, title: "Two colors" });
    const input = candidate.entity_input as { body: string };
    expect(JSON.parse(input.body)).toEqual({ "@context": "https://types.artifact.com/context.jsonld", "@type": "Palette", name: "Two colors", colors: [{ "@type": "Color", colorValue: "#123456" }, { "@type": "Color", colorValue: "#abcdef" }] });
    expect(checkBody("Palette", JSON.parse(input.body))).toEqual([]);
    const byClass = await call("POST", "/entities/resolve", { headers: a.headers, body: { type: LD_JSON, subtype: "Palette", hint: { text: "123456 abcdef" } } });
    expect((byClass.json.candidates as Json[])[0]).toMatchObject({ subtype: "Palette", title: "Two colors" });
  });
});

describe("add_items with resolver candidates", () => {
  it("stores a confident candidate and returns candidates when ambiguous", async () => {
    const a = await makePerson("adder");
    const c = (await call("POST", "/collections", { headers: a.headers, body: { title: "Palettes" } })).json;
    const r = await call("POST", `/collections/${c.id}/items`, { headers: a.headers, body: { items: [{ resolve: { type: COLORS_MEDIA_TYPE, hint: { body: "#111111\n#222222" } } }, { resolve: { type: LD_JSON, hint: { body: '{"@type":"Recipe","name":"Auto","recipeIngredient":["1 egg"]}' } } }] } });
    expect(r.status).toBe(200);
    expect((r.json.added as Json[]).map((i) => (i.entity as Json).title)).toEqual(["Two colors", "Auto"]);
    expect(r.json.unresolved).toEqual([]);
  });
});

describe("shared bytes stay visible to everyone who stored them", () => {
  it("adds a re-stored entity to the second person's Saved", async () => {
    const a = await makePerson("first");
    const b = await makePerson("second");
    // A shared record (a font's file is one thing, plans/42); what a person writes is theirs alone (plans/62, 1.7).
    const font = btoa("wOF2 shared font bytes");
    const one = await call("POST", "/entities", { headers: a.headers, body: { media_type: "font/woff2", bytes_base64: font, title: "font" } });
    const two = await call("POST", "/entities", { headers: b.headers, body: { media_type: "font/woff2", bytes_base64: font } });
    expect(two.json.id).toBe(one.json.id);
    expect((await call("GET", `/entities/${one.json.id}`, { headers: b.headers })).status).toBe(200);
    expect((await call("GET", `/entities/${one.json.id}/bytes`, { headers: b.headers })).status).toBe(200);
    const saved = await call("GET", "/me/saved", { headers: b.headers });
    expect((saved.json.items as Json[]).map((i) => (i.entity as Json).id)).toContain(one.json.id);
  });

  it("keeps two people's identical text apart", async () => {
    const a = await makePerson("first");
    const b = await makePerson("second");
    const one = await call("POST", "/entities", { headers: a.headers, body: { media_type: "text/plain", body: "shared dotfile", title: "dotfile" } });
    const two = await call("POST", "/entities", { headers: b.headers, body: { media_type: "text/plain", body: "shared dotfile" } });
    expect([one.status, two.status]).toEqual([201, 201]);
    expect(two.json.id).not.toBe(one.json.id);
    expect((await call("GET", `/entities/${one.json.id}`, { headers: b.headers })).status).toBe(404);
  });
});
