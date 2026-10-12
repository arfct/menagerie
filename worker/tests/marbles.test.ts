import { describe, expect, it } from "vitest";
import { colorName, marbleName, marbleParams, parseMarble, MARBLE_MEDIA_TYPE } from "@menagerie/renderers/marble";
import { call, makePerson, type Json } from "./helpers";

// Marbles (plans/12): a record of a color and a seed, checked and put in
// normal form on the way in, named by color and style, with a cover the
// owner's browser draws.

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];
const b64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes));

describe("marble records", () => {
  it("normalizes colors and fills in the version", () => {
    const r = parseMarble({ color: "#ABC", seed: 7, second: "FF0000" });
    expect(r).toEqual({ spec: { color: "#aabbcc", seed: 7, second: "#ff0000", v: 1 } });
  });

  it("says what is wrong with a record that isn't a marble", () => {
    expect(parseMarble({ seed: 7 })).toEqual({ error: expect.stringContaining("color") });
    expect(parseMarble({ color: "#2563eb", seed: 1.5 })).toEqual({ error: expect.stringContaining("seed") });
    expect(parseMarble({ color: "#2563eb", seed: 7, style: "onionskin" })).toEqual({ error: expect.stringContaining("style") });
    expect(parseMarble({ color: "#2563eb", seed: 7, size: 3 })).toEqual({ error: expect.stringContaining("Unknown fields: size") });
  });

  it("draws the same marble from the same record", () => {
    const spec = { color: "#2563eb", seed: 42 };
    expect(marbleParams(spec)).toEqual(marbleParams({ ...spec }));
    expect(marbleParams(spec)).not.toEqual(marbleParams({ ...spec, seed: 43 }));
    expect(marbleParams({ ...spec, style: "catseye" }).style).toBe("catseye");
  });

  it("names a marble by its color and style", () => {
    expect(colorName("#2563eb")).toBe("Blue");
    expect(colorName("#dc2626")).toBe("Red");
    expect(colorName("#5a1a14")).toBe("Oxblood");
    expect(colorName("#f4f4f2")).toBe("White");
    expect(marbleName({ color: "#16a34a", seed: 1, style: "catseye" })).toBe("Green cat's eye");
    expect(marbleName({ color: "#16a34a", seed: 1, style: "ribbon" })).toBe("Green ribbon core");
  });
});

describe("marbles through the API", () => {
  it("stores a marble in normal form, named, once per owner", async () => {
    const ada = await makePerson("ada");
    const bob = await makePerson("bob");
    const body = JSON.stringify({ seed: 7, color: "#2563EB", style: "swirl" });
    const first = await call("POST", "/entities", { headers: ada.headers, body: { media_type: MARBLE_MEDIA_TYPE, body } });
    expect(first.status).toBe(201);
    // Written as the former record, it is stored as a JSON-LD Marble (plans/43).
    expect(first.json).toMatchObject({ media_type: "application/ld+json", subtype: "Marble" });
    expect(first.json.body).toBe('{"@context":"https://types.artifact.com/context.jsonld","@type":"Marble","baseColor":"#2563eb","marbleStyle":"SwirlMarble","name":"Blue swirl","seed":7,"version":"1"}');
    expect(first.json.title).toBe("Blue swirl");
    const again = await call("POST", "/entities", { headers: ada.headers, body: { media_type: MARBLE_MEDIA_TYPE, body: '{"color":"#2563eb","seed":7,"style":"swirl"}' } });
    expect(again.status).toBe(200);
    expect(again.json.id).toBe(first.json.id);
    // The same marble written as JSON-LD, in any key order and hex case, is the same record.
    const ld = await call("POST", "/entities", { headers: ada.headers, body: { media_type: "application/ld+json", subtype: "Marble", body: JSON.stringify({ seed: 7, "@type": "Marble", baseColor: "#2563EB", marbleStyle: "SwirlMarble", "@context": "https://types.artifact.com/context.jsonld" }) } });
    expect(ld.status).toBe(200);
    expect(ld.json.id).toBe(first.json.id);
    expect(ld.json.problems).toBeUndefined();
    const theirs = await call("POST", "/entities", { headers: bob.headers, body: { media_type: MARBLE_MEDIA_TYPE, body } });
    expect(theirs.json.id).not.toBe(first.json.id);
  });

  it("names a JSON-LD marble by its name, else by its color and style", async () => {
    const ada = await makePerson("ada");
    const named = await call("POST", "/entities", { headers: ada.headers, body: { media_type: "application/ld+json", subtype: "Marble", body: '{"@type":"Marble","baseColor":"#16a34a","seed":11,"marbleStyle":"CatseyeMarble","name":"Shooter"}' } });
    expect(named.json.title).toBe("Shooter");
    const plain = await call("POST", "/entities", { headers: ada.headers, body: { media_type: "application/ld+json", subtype: "Marble", body: '{"@type":"Marble","baseColor":"#16a34a","seed":12,"marbleStyle":"RibbonMarble"}' } });
    expect(plain.json.title).toBe("Green ribbon core");
  });

  it("refuses a record that isn't a marble, with the reason", async () => {
    const ada = await makePerson("ada");
    const res = await call("POST", "/entities", { headers: ada.headers, body: { media_type: MARBLE_MEDIA_TYPE, body: '{"color":"blue","seed":7}' } });
    expect(res.status).toBe(400);
    expect(res.json.message).toContain("color must be a hex color");
  });

  it("takes a drawn cover from the owner only, as a PNG", async () => {
    const ada = await makePerson("ada");
    const bob = await makePerson("bob");
    const made = await call("POST", "/entities", { headers: ada.headers, body: { media_type: MARBLE_MEDIA_TYPE, body: '{"color":"#dc2626","seed":3}' } });
    const id = made.json.id as string;
    expect(made.json.preview_url).toBeNull();

    expect((await call("PUT", `/entities/${id}/preview`, { headers: ada.headers, body: { png_base64: b64([1, 2, 3, 4, 5, 6, 7, 8]) } })).status).toBe(400);
    expect((await call("PUT", `/entities/${id}/preview`, { headers: bob.headers, body: { png_base64: b64(PNG) } })).status).toBe(404);
    expect((await call("PUT", `/entities/${id}/preview`, { headers: ada.headers, body: { png_base64: b64(PNG) } })).status).toBe(204);

    const preview = await call("GET", `/entities/${id}/preview`, { headers: ada.headers });
    expect(preview.status).toBe(200);
    expect(preview.headers.get("content-type")).toBe("image/png");
    expect([...preview.bytes]).toEqual(PNG);
    expect(((await call("GET", `/entities/${id}`, { headers: ada.headers })).json as Json).preview_url).toContain(`/api/entities/${id}/preview`);
  });

  it("serves the registry with absolute scripts and defaults filled in", async () => {
    const res = await call("GET", "/renderers");
    expect(res.status).toBe(200);
    const renderers = res.json.renderers as Record<string, { script: string; modes: string[]; trust: string; many?: { label: string } }>;
    const marble = renderers["application/ld+json;Marble"]!;
    expect(marble.script).toMatch(/^https?:\/\/.+\/r\/marble\.js$/);
    expect(marble.modes).toEqual(["one", "many", "preview", "edit"]);
    expect(marble.trust).toBe("page");
    expect(marble.many?.label).toBe("Tray");
    // The former type still draws old rows, and makes nothing (plans/43).
    expect(renderers[MARBLE_MEDIA_TYPE]).toMatchObject({ script: marble.script, modes: ["one", "many", "preview"] });
    const recipe = (res.json.renderers as Record<string, { modes: string[]; trust: string }>)["application/ld+json;Recipe"]!;
    expect(recipe).toMatchObject({ modes: ["one", "many", "preview"], trust: "page" });
    // An entry that names neither: one mode, page trust.
    const json = (res.json.renderers as Record<string, { modes: string[]; trust: string }>)["application/json"]!;
    expect(json).toMatchObject({ modes: ["one"], trust: "page" });
    const html = (res.json.renderers as Record<string, { modes: string[]; trust: string; scripts?: Record<string, string> }>)["text/html"]!;
    // A site draws in the frame and is written in the page (plans/42): the second script answers edit and preview, made absolute like the first.
    expect(html).toMatchObject({ modes: ["one", "edit", "preview"], trust: "frame" });
    expect(html.scripts?.edit).toMatch(/^https?:\/\/.+\/r\/site\.js$/);
    expect(html.scripts?.preview).toMatch(/^https?:\/\/.+\/r\/site\.js$/);
    const font = (res.json.renderers as Record<string, { script: string; modes: string[]; trust: string }>)["font/ttf"]!;
    expect(font).toMatchObject({ modes: ["one", "preview"], trust: "page" });
    expect(font.script).toMatch(/\/r\/font\.js$/);
  });

  it("keeps drawn covers to the types that draw previews", async () => {
    const ada = await makePerson("ada");
    // A site's tile is drawn by its page-trusted preview (plans/42), so the type with no preview mode here is plain JSON.
    const site = await call("POST", "/entities", { headers: ada.headers, body: { media_type: "application/json", body: '{"hello":1}' } });
    const res = await call("PUT", `/entities/${site.json.id}/preview`, { headers: ada.headers, body: { png_base64: b64(PNG) } });
    expect(res.status).toBe(400);
  });
});

describe("editing a thing in place", () => {
  it("puts the changed thing in the item's place and keeps the note", async () => {
    const ada = await makePerson("ada");
    const list = await call("POST", "/collections", { headers: ada.headers, body: { title: "Jar", visibility: "private" } });
    const id = list.json.id as string;
    const added = await call("POST", `/collections/${id}/items`, { headers: ada.headers, body: { items: [{ entity: { media_type: MARBLE_MEDIA_TYPE, body: '{"color":"#2563eb","seed":1}' }, note: "the first" }] } });
    const item = (added.json.added as { id: string; entity: { id: string } }[])[0]!;
    const res = await call("PUT", `/collections/${id}/items/${item.id}/entity`, { headers: ada.headers, body: { entity: { media_type: MARBLE_MEDIA_TYPE, body: '{"color":"#dc2626","seed":1}' } } });
    expect(res.status).toBe(200);
    const swapped = res.json as { id: string; note: string | null; entity: { id: string; title: string | null } };
    expect(swapped.id).toBe(item.id);
    expect(swapped.entity.id).not.toBe(item.entity.id);
    expect(swapped.entity.title).toMatch(/^Red /);
    expect(swapped.note).toBe("the first");
    // The old thing still exists for anyone who holds it.
    expect((await call("GET", `/entities/${item.entity.id}`, { headers: ada.headers })).status).toBe(200);
    // Bytes that are not a marble are refused with the reason.
    const bad = await call("PUT", `/collections/${id}/items/${item.id}/entity`, { headers: ada.headers, body: { entity: { media_type: MARBLE_MEDIA_TYPE, body: '{"color":"red","seed":1}' } } });
    expect(bad.status).toBe(400);
    // A thing the collection already holds as another item is a conflict.
    await call("POST", `/collections/${id}/items`, { headers: ada.headers, body: { items: [{ entity: { media_type: MARBLE_MEDIA_TYPE, body: '{"color":"#16a34a","seed":2}' } }] } });
    const dupe = await call("PUT", `/collections/${id}/items/${item.id}/entity`, { headers: ada.headers, body: { entity: { media_type: MARBLE_MEDIA_TYPE, body: '{"color":"#16a34a","seed":2}' } } });
    expect(dupe.status).toBe(409);
  });

  it("lays a drawn cover on the card's paper for the share image", async () => {
    const ada = await makePerson("ada");
    const list = await call("POST", "/collections", { headers: ada.headers, body: { title: "Jar", visibility: "private" } });
    const id = list.json.id as string;
    const added = await call("POST", `/collections/${id}/items`, { headers: ada.headers, body: { items: [{ entity: { media_type: MARBLE_MEDIA_TYPE, body: '{"color":"#2563eb","seed":9}' } }] } });
    const entityId = (added.json.added as { entity: { id: string } }[])[0]!.entity.id;
    // A 1×1 clear PNG.
    const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    expect((await call("PUT", `/entities/${entityId}/preview`, { headers: ada.headers, body: { png_base64: png } })).status).toBe(204);
    expect((await call("PATCH", `/collections/${id}`, { headers: ada.headers, body: { cover_entity_id: entityId } })).status).toBe(200);
    const card = await call("GET", `/collections/${id}/og.png`, { headers: ada.headers });
    expect(card.status).toBe(200);
    expect(card.headers.get("content-type")).toBe("image/png");
    // The card is the full 1200 by 630, not the 1 by 1 cover: width and height sit in the IHDR chunk.
    const view = new DataView(card.bytes.buffer, card.bytes.byteOffset);
    expect([view.getUint32(16), view.getUint32(20)]).toEqual([1200, 630]);
  });
});
