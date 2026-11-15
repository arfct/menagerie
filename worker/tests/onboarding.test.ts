import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { operations } from "../src/api/spec";
import { previewPaste, looksLikeAddress } from "../src/resolvers/preview";
import migration from "../migrations/0032_seen_lines.sql?raw";
import { call, makePerson } from "./helpers";

// Phase 4 onboarding (plans/62, items 4.1 and 4.2): the signed-out paste
// preview (#126), the one-time lines (#127) and the Save from anywhere card
// (#128), recorded by POST /me/seen, and migration 0032's rule for people
// who were already here.

const address = () => ({ "cf-connecting-ip": `192.0.2.${Math.floor(Math.random() * 250) + 1}` });
const count = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number }>())!.n;

describe("the signed-out paste preview", () => {
  it("is marked public in the spec, so the scope test expects it to answer signed out", () => {
    const op = operations.find((o) => o.operationId === "previewEntity");
    expect(op?.public).toBe(true);
    // The full resolve stays signed in.
    expect(operations.find((o) => o.operationId === "resolveEntity")?.public).toBe(false);
  });

  it("turns an address, colors, and text into typed things, signed out, and stores nothing", async () => {
    const before = await count("SELECT count(*) AS n FROM entity");
    const headers = address();
    const place = await call("POST", "/entities/preview", { headers, body: { text: "1 Ferry Building, San Francisco, CA 94111" } });
    expect(place.status).toBe(200);
    const [p] = place.json.candidates as { media_type: string; subtype?: string; title: string; entity_id?: string; entity_input: { body: string } }[];
    expect(p).toMatchObject({ media_type: "application/ld+json", subtype: "Place", title: "1 Ferry Building, San Francisco, CA 94111" });
    expect(p!.entity_id).toBeUndefined();
    expect(JSON.parse(p!.entity_input.body)).toMatchObject({ "@type": "Place", address: "1 Ferry Building, San Francisco, CA 94111" });

    const palette = await call("POST", "/entities/preview", { headers, body: { text: "#1f5a3f #eceee4 #23241f" } });
    expect((palette.json.candidates as { media_type: string; subtype?: string }[])[0]).toMatchObject({ media_type: "application/ld+json", subtype: "Palette" });

    const text = await call("POST", "/entities/preview", { headers, body: { text: "Try the cardamom bun" } });
    expect((text.json.candidates as { media_type: string; title: string }[])[0]).toMatchObject({ media_type: "text/markdown", title: "Try the cardamom bun" });

    expect(await count("SELECT count(*) AS n FROM entity")).toBe(before);
  });

  it("never answers with a stored thing, even one whose link was pasted", async () => {
    const owner = await makePerson("preview-owner");
    const url = "https://www.google.com/maps/place/Tartine+Bakery/@37.7614,-122.4241,17z";
    const made = await call("POST", "/entities", { headers: owner.headers, body: { media_type: "application/ld+json", subtype: "Place", body: JSON.stringify({ "@context": "https://schema.org", "@type": "Place", name: "Tartine Bakery" }), aliases: [url] } });
    expect(made.status).toBe(201);
    const res = await call("POST", "/entities/preview", { headers: address(), body: { text: url } });
    const [c] = res.json.candidates as { entity_id?: string; subtype?: string; title: string }[];
    expect(c!.entity_id).toBeUndefined();
    expect(c).toMatchObject({ subtype: "Place", title: "Tartine Bakery" });
  });

  it("is limited per address, apart from other addresses and from signed-in callers", async () => {
    const small = { ...env, RATE_LIMIT_SCALE: "0.2" } as unknown as typeof env; // 10 a minute becomes 2
    const headers = address();
    const statuses: number[] = [];
    for (let i = 0; i < 3; i++) statuses.push((await call("POST", "/entities/preview", { headers, body: { text: "a note" }, env: small })).status);
    expect(statuses).toEqual([200, 200, 429]);
    expect((await call("POST", "/entities/preview", { headers: { "cf-connecting-ip": "198.51.100.200" }, body: { text: "a note" }, env: small })).status).toBe(200);
    const person = await makePerson("preview-signed-in");
    expect((await call("POST", "/entities/preview", { headers: { ...headers, ...person.headers }, body: { text: "a note" }, env: small })).status).toBe(200);
  });

  it("makes no Places call and fetches only the pasted page, with no cache written", async () => {
    const withKey = { ...env, GOOGLE_PLACES_API_KEY: "test-key" } as unknown as typeof env;
    const asked: string[] = [];
    const recipe = `<html><head><title>Toast</title><script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "Recipe", name: "Cardamom toast", recipeIngredient: ["1 slice bread", "butter", "cardamom"], recipeInstructions: ["Toast the bread.", "Butter it and dust with cardamom."] })}</script></head><body></body></html>`;
    const fetcher: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      asked.push(url);
      return new Response(recipe, { headers: { "content-type": "text/html" } });
    };
    const cacheBefore = (await env.BYTES.list({ prefix: "cache/" })).objects.length;

    const maps = await previewPaste(withKey, "https://www.google.com/maps/place/Sey+Coffee/@40.7052,-73.9339,17z", fetcher);
    expect(maps[0]).toMatchObject({ subtype: "Place", title: "Sey Coffee" });
    expect(JSON.parse(maps[0]!.entity_input!.body!)).toMatchObject({ geo: { latitude: 40.7052, longitude: -73.9339 } });
    const street = await previewPaste(withKey, "500 Valencia St, San Francisco", fetcher);
    expect(street[0]).toMatchObject({ subtype: "Place" });
    expect(asked).toEqual([]);

    const page = await previewPaste(withKey, "https://recipes.example/cardamom-toast", fetcher);
    expect(page[0]).toMatchObject({ media_type: "application/ld+json", subtype: "Recipe", title: "Cardamom toast" });
    expect(asked.every((u) => u.startsWith("https://recipes.example/"))).toBe(true);
    expect(asked.some((u) => u.includes("googleapis.com"))).toBe(false);
    expect((await env.BYTES.list({ prefix: "cache/" })).objects.length).toBe(cacheBefore);
  });

  it("reads an address by its words and leaves other text alone", () => {
    expect(looksLikeAddress("1 Ferry Building, San Francisco, CA 94111")).toBe(true);
    expect(looksLikeAddress("500 Valencia St")).toBe(true);
    expect(looksLikeAddress("10 things to cook this week")).toBe(false);
    expect(looksLikeAddress("Tartine Bakery")).toBe(false);
  });
});

describe("one-time lines and the Save from anywhere card", () => {
  it("records each line once, for the signed-in person only", async () => {
    const a = await makePerson("seen-a");
    expect((await call("GET", "/me", { headers: a.headers })).json.seen).toEqual([]);
    const first = await call("POST", "/me/seen", { headers: a.headers, body: { line: "first_save" } });
    expect(first.status).toBe(200);
    expect(first.json.seen).toEqual(["first_save"]);
    await call("POST", "/me/seen", { headers: a.headers, body: { line: "first_save" } });
    await call("POST", "/me/seen", { headers: a.headers, body: { line: "save_anywhere" } });
    expect((await call("GET", "/me", { headers: a.headers })).json.seen).toEqual(["first_save", "save_anywhere"]);
    expect((await call("POST", "/me/seen", { headers: a.headers, body: { line: "tour" } })).status).toBe(400);
    expect((await call("POST", "/me/seen", { body: { line: "first_save" } })).status).toBe(401);
    // Another person's list is their own.
    const b = await makePerson("seen-b");
    expect((await call("GET", "/me", { headers: b.headers })).json.seen).toEqual([]);
  });

  it("migration 0032 marks the moments people already passed, and nothing else", async () => {
    const saver = await makePerson("mig-saver");
    const saved = await call("GET", "/me/saved?limit=0", { headers: saver.headers });
    const add = await call("POST", `/collections/${saved.json.id as string}/items`, { headers: saver.headers, body: { items: [{ entity: { media_type: "text/markdown", body: "a note", title: "a note" } }] } });
    expect(add.status).toBeLessThan(300);
    const maker = await makePerson("mig-maker");
    expect((await call("POST", "/collections", { headers: maker.headers, body: { title: "Coffee" } })).status).toBe(201);
    const asked = await makePerson("mig-asked");
    expect((await call("POST", `/people/${asked.handle}/friend`, { headers: maker.headers })).status).toBeLessThan(300);
    const fresh = await makePerson("mig-fresh");
    const ids = [saver.id, maker.id, asked.id, fresh.id];
    await env.DB.prepare(`UPDATE person SET seen = '["save_anywhere"]' WHERE id IN (?, ?, ?, ?)`).bind(...ids).run();

    // The migration's UPDATE, run again over these rows.
    const update = migration.slice(migration.indexOf("UPDATE person")).trim();
    await env.DB.prepare(update).run();

    const seen = async (id: string) => JSON.parse((await env.DB.prepare("SELECT seen FROM person WHERE id = ?").bind(id).first<{ seen: string }>())!.seen) as string[];
    expect(await seen(saver.id)).toEqual(["first_save"]);
    expect(await seen(maker.id)).toEqual(["first_collection"]);
    expect(await seen(asked.id)).toEqual(["first_friend_request"]);
    expect(await seen(fresh.id)).toEqual([]);
  });
});
