import { describe, expect, it } from "vitest";
import { colorName, marbleName, marbleParams, parseMarble, MARBLE_MEDIA_TYPE } from "../app/lib/marble/params";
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
    expect(first.json.body).toBe('{"color":"#2563eb","seed":7,"style":"swirl","v":1}');
    expect(first.json.title).toBe("Blue swirl");
    const again = await call("POST", "/entities", { headers: ada.headers, body: { media_type: MARBLE_MEDIA_TYPE, body: '{"color":"#2563eb","seed":7,"style":"swirl"}' } });
    expect(again.status).toBe(200);
    expect(again.json.id).toBe(first.json.id);
    const theirs = await call("POST", "/entities", { headers: bob.headers, body: { media_type: MARBLE_MEDIA_TYPE, body } });
    expect(theirs.json.id).not.toBe(first.json.id);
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
    const marble = (res.json.renderers as Record<string, { script: string; modes: string[]; trust: string; many?: { label: string } }>)[MARBLE_MEDIA_TYPE]!;
    expect(marble.script).toMatch(/^https?:\/\/.+\/r\/marble\.js$/);
    expect(marble.modes).toEqual(["one", "many", "preview", "edit"]);
    expect(marble.trust).toBe("page");
    expect(marble.many?.label).toBe("Tray");
    const recipe = (res.json.renderers as Record<string, { modes: string[]; trust: string }>)["application/ld+json;Recipe"]!;
    expect(recipe).toMatchObject({ modes: ["one"], trust: "frame" });
  });

  it("keeps drawn covers to the types that draw previews", async () => {
    const ada = await makePerson("ada");
    const site = await call("POST", "/entities", { headers: ada.headers, body: { media_type: "text/html", body: "<p>Hello</p>" } });
    const res = await call("PUT", `/entities/${site.json.id}/preview`, { headers: ada.headers, body: { png_base64: b64(PNG) } });
    expect(res.status).toBe(400);
  });
});
