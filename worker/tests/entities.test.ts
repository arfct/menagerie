import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { canonicalJson, findByAlias, getEntity, normalizeAlias, putEntity, readBytes } from "../src/entities/store";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

const enc = (s: string) => new TextEncoder().encode(s);

describe("entity store", () => {
  it("stores identical bytes once, across people, in global mode", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const place = { "@type": "Place", name: "Sey Coffee", geo: { latitude: 40.705, longitude: -73.933 } };
    const first = await putEntity(env, { mediaType: LD_JSON, subtype: "Place", bytes: enc(JSON.stringify(place)), title: "Sey Coffee", ownerId: a.id, aliases: ["google-place:ChIJsey"] });
    // Same JSON, different key order and whitespace.
    const reordered = JSON.stringify({ geo: { longitude: -73.933, latitude: 40.705 }, name: "Sey Coffee", "@type": "Place" }, null, 2);
    const second = await putEntity(env, { mediaType: LD_JSON, subtype: "Place", bytes: enc(reordered), ownerId: b.id });
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.entity.id).toBe(first.entity.id);
    const count = await env.DB.prepare("SELECT count(*) AS n FROM entity WHERE content_hash = ?").bind(first.entity.content_hash).first<{ n: number }>();
    expect(count?.n).toBe(1);
  });

  it("keeps personal-mode bytes separate per owner", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const vcard = enc("BEGIN:VCARD\nFN:Someone\nEND:VCARD\n");
    const x = await putEntity(env, { mediaType: "text/vcard", bytes: vcard, ownerId: a.id });
    const y = await putEntity(env, { mediaType: "text/vcard", bytes: vcard, ownerId: b.id });
    const z = await putEntity(env, { mediaType: "text/vcard", bytes: vcard, ownerId: a.id });
    expect(x.entity.id).not.toBe(y.entity.id);
    expect(z.entity.id).toBe(x.entity.id);
  });

  it("moves bytes to R2 above the threshold and reads them back the same way", async () => {
    const a = await makePerson("ada");
    const small = await putEntity(env, { mediaType: "text/plain", bytes: enc("short"), ownerId: a.id });
    expect(small.entity.body).toBe("short");
    expect(small.entity.r2_key).toBeNull();

    const big = "x".repeat(Number(env.BODY_THRESHOLD_BYTES) + 1);
    const large = await putEntity(env, { mediaType: "text/plain", bytes: enc(big), ownerId: a.id });
    expect(large.entity.body).toBeNull();
    expect(large.entity.r2_key).toBe(`bytes/${large.entity.id}`);
    expect(new TextDecoder().decode((await readBytes(env, large.entity))!)).toBe(big);
    expect(new TextDecoder().decode((await readBytes(env, small.entity))!)).toBe("short");
    expect((await env.BYTES.head(large.entity.r2_key!))?.size).toBe(big.length);
  });

  it("keeps small binary bytes exact by storing them in R2, not the text column", async () => {
    const a = await makePerson("ada");
    // A PNG signature and a few bytes that are not valid UTF-8.
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0xfe, 0x80]);
    const r = await call("POST", "/entities", { headers: a.headers, body: { media_type: "image/png", bytes_base64: btoa(String.fromCharCode(...png)), title: "tiny" } });
    expect(r.status).toBe(201);
    const row = (await getEntity(env, r.json.id as string))!;
    expect(row.body).toBeNull();
    expect(row.r2_key).not.toBeNull();
    expect([...(await readBytes(env, row))!]).toEqual([...png]);
  });

  it("resolves an alias and reports one that names another entity", async () => {
    const a = await makePerson("ada");
    const one = await putEntity(env, { mediaType: LD_JSON, subtype: "Place", bytes: enc('{"name":"One"}'), ownerId: a.id, aliases: ["google-place:AAA", "https://example.com/one?utm_source=x#frag"] });
    // The same place id names the same place, whatever the bytes say (plans/18): the second save is the first record. A shared record's aliases are its first writer's and the server's (#228), so the other alias is reported, not added.
    const two = await putEntity(env, { mediaType: LD_JSON, subtype: "Place", bytes: enc('{"name":"Two"}'), ownerId: a.id, aliases: ["google-place:AAA", "osm:node/1"] });
    expect(two.created).toBe(false);
    expect(two.entity.id).toBe(one.entity.id);
    expect(two.aliasConflicts).toEqual([]);
    expect(two.aliasesNotAdded).toEqual(["osm:node/1"]);
    expect((await findByAlias(env, "GOOGLE-PLACE:AAA", [""])).map((r) => r.id)).toEqual([one.entity.id]);
    expect((await findByAlias(env, "https://EXAMPLE.com/one", [""])).map((r) => r.id)).toEqual([one.entity.id]);
    expect(await findByAlias(env, "osm:node/1", [""])).toEqual([]);
  });

  it("canonicalizes JSON and normalizes URLs", () => {
    expect(canonicalJson({ b: [1, { d: 2, c: 3 }], a: "x" })).toBe('{"a":"x","b":[1,{"c":3,"d":2}]}');
    expect(normalizeAlias("https://Shop.example/item/?ref=abc&b=2&a=1#x")).toBe("https://shop.example/item/?a=1&b=2");
    expect(normalizeAlias("https://shop.example/item/")).toBe("https://shop.example/item");
    expect(normalizeAlias("ISBN: 978-0")).toBe("isbn:978-0");
    expect(normalizeAlias("not a uri")).toBeNull();
  });
});

describe("/api/entities", () => {
  it("requires a token with write:collections to create", async () => {
    const reader = await makePerson("reader", "read");
    const body = { media_type: "text/plain", body: "hello" };
    expect((await call("POST", "/entities", { body })).status).toBe(401);
    expect((await call("POST", "/entities", { body, headers: reader.headers })).status).toBe(403);
  });

  it("creates once, then answers 200 for the same bytes", async () => {
    const a = await makePerson("ada");
    const body = { media_type: LD_JSON, subtype: "Recipe", body: '{"@type":"Recipe","name":"Toast"}', title: "Toast", aliases: ["https://example.com/toast"] };
    const first = await call("POST", "/entities", { body, headers: a.headers });
    expect(first.status).toBe(201);
    expect(first.json.aliases).toEqual(["https://example.com/toast"]);
    expect(first.json.body).toBe('{"@type":"Recipe","name":"Toast"}');
    const second = await call("POST", "/entities", { body, headers: a.headers });
    expect(second.status).toBe(200);
    expect(second.json.id).toBe(first.json.id);
  });

  it("rejects both or neither of body and bytes_base64, and non-JSON for JSON types", async () => {
    const a = await makePerson("ada");
    expect((await call("POST", "/entities", { body: { media_type: "text/plain" }, headers: a.headers })).status).toBe(400);
    expect((await call("POST", "/entities", { body: { media_type: "text/plain", body: "a", bytes_base64: "YQ==" }, headers: a.headers })).status).toBe(400);
    expect((await call("POST", "/entities", { body: { media_type: LD_JSON, body: "{" }, headers: a.headers })).status).toBe(400);
  });

  it("serves bytes as an attachment with nosniff, only to those who may see them", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const created = await call("POST", "/entities", { body: { media_type: "text/html", body: "<b>hi</b>" }, headers: a.headers });
    const id = created.json.id as string;
    const mine = await call("GET", `/entities/${id}/bytes`, { headers: a.headers });
    expect(mine.status).toBe(200);
    expect(mine.text).toBe("<b>hi</b>");
    expect(mine.headers.get("content-disposition")).toMatch(/^attachment/);
    expect(mine.headers.get("x-content-type-options")).toBe("nosniff");
    expect(mine.headers.get("content-type")).toBe("text/html; charset=utf-8");
    // An HTML upload is not a public record; another person and a logged-out visitor get 404.
    expect((await call("GET", `/entities/${id}/bytes`, { headers: b.headers })).status).toBe(404);
    expect((await call("GET", `/entities/${id}`)).status).toBe(404);
  });

  it("lets anyone read a public record such as a place", async () => {
    const a = await makePerson("ada");
    const created = await call("POST", "/entities", { body: { media_type: LD_JSON, subtype: "Place", body: '{"name":"Sey"}', title: "Sey Coffee" }, headers: a.headers });
    const anon = await call("GET", `/entities/${created.json.id}`);
    expect(anon.status).toBe(200);
    expect(anon.json.title).toBe("Sey Coffee");
  });

  it("searches by title prefix and alias within what the viewer may see", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    await call("POST", "/entities", { body: { media_type: LD_JSON, subtype: "Place", body: '{"n":"search"}', title: "Devoción Coffee", aliases: ["google-place:DEVO"] }, headers: a.headers });
    await call("POST", "/entities", { body: { media_type: "text/plain", body: "secret config", title: "Devoción notes" }, headers: a.headers });
    const asBob = await call("GET", "/entities/search?q=devoci", { headers: b.headers });
    expect((asBob.json.items as Json[]).map((i) => i.title)).toEqual(["Devoción Coffee"]);
    const asAda = await call("GET", "/entities/search?q=devoci", { headers: a.headers });
    expect((asAda.json.items as Json[]).map((i) => i.title).sort()).toEqual(["Devoción Coffee", "Devoción notes"]);
    const byAlias = await call("GET", "/entities/search?q=google-place:DEVO", { headers: b.headers });
    expect((byAlias.json.items as Json[]).map((i) => i.title)).toEqual(["Devoción Coffee"]);
  });

  it("resolves by alias, url, bytes, and text", async () => {
    const a = await makePerson("ada");
    const created = await call("POST", "/entities", { body: { media_type: LD_JSON, subtype: "Place", body: '{"name":"Variety"}', title: "Variety Coffee", aliases: ["google-place:VARIETY", "https://maps.example/variety"] }, headers: a.headers });
    const id = created.json.id;
    const byUri = await call("POST", "/entities/resolve", { headers: a.headers, body: { type: LD_JSON, hint: { uri: "google-place:VARIETY" } } });
    expect((byUri.json.candidates as Json[])[0]).toMatchObject({ entity_id: id, confidence: 1 });
    const byUrl = await call("POST", "/entities/resolve", { headers: a.headers, body: { type: LD_JSON, hint: { url: "https://maps.example/variety?utm_source=chat" } } });
    expect((byUrl.json.candidates as Json[])[0]).toMatchObject({ entity_id: id });
    const byBody = await call("POST", "/entities/resolve", { headers: a.headers, body: { type: LD_JSON, hint: { body: '{ "name" : "Variety" }' } } });
    expect((byBody.json.candidates as Json[])[0]).toMatchObject({ entity_id: id, confidence: 1 });
    const byText = await call("POST", "/entities/resolve", { headers: a.headers, body: { type: LD_JSON, hint: { text: "variety coffee" } } });
    expect((byText.json.candidates as Json[])[0]).toMatchObject({ entity_id: id, confidence: 0.9 });
    const none = await call("POST", "/entities/resolve", { headers: a.headers, body: { type: LD_JSON, hint: { text: "nothing here" } } });
    expect(none.json.candidates).toEqual([]);
  });

  it("stores a stray entity read as 404, not 403, for an unknown id", async () => {
    expect((await call("GET", "/entities/01J8Z3A9K7QWERTYASDFGH1234")).status).toBe(404);
    expect((await getEntity(env, "nope"))).toBeNull();
  });
});
