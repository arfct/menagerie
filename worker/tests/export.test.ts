import { describe, expect, it } from "vitest";
import { decodeLink, textOf } from "@menagerie/renderers/link";
import { TEXT_EXPORTS } from "@menagerie/renderers/text-export";
import ROPE from "../../renderers/tests/fixtures/rope-dream-cast.json";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson } from "./helpers";

// Plan 02 left CompressionStream on Workers unverified; this runs inside
// workerd and round-trips an ephemeral link through the Worker's encoder.

describe("GET /entities/{id}/export", () => {
  it("builds an ephemeral link that decodes to the same bytes, with no API needed", async () => {
    const a = await makePerson("exporter");
    const recipe = JSON.stringify({ "@type": "Recipe", name: "Toast", recipeIngredient: ["bread", "butter"] });
    const created = await call("POST", "/entities", { headers: a.headers, body: { media_type: LD_JSON, subtype: "Recipe", body: recipe, title: "Toast" } });
    const res = await call("GET", `/entities/${created.json.id}/export?format=link`, { headers: a.headers });
    expect(res.status).toBe(200);
    const url = new URL(res.json.url as string);
    expect(url.origin).toBe("http://localhost:8788");
    const decoded = await decodeLink(url.hash);
    expect(decoded.title).toBe("Toast");
    expect(decoded.mediaType).toBe(LD_JSON);
    expect(decoded.subtype).toBe("Recipe");
    expect(JSON.parse(textOf(decoded.bytes))).toEqual(JSON.parse(recipe));
  });

  it("serves json and native formats and hides what the viewer cannot see", async () => {
    const a = await makePerson("exporter");
    const b = await makePerson("other");
    // A palette written as the former list is stored as its JSON-LD Palette (plans/43), and exports as that.
    const created = await call("POST", "/entities", { headers: a.headers, body: { media_type: "text/vnd.menagerie.colors", body: "#ff0000\n#00ff00\n", title: "RG" } });
    const palette = '{"@context":"https://types.artifact.com/context.jsonld","@type":"Palette","colors":[{"@type":"Color","colorValue":"#ff0000"},{"@type":"Color","colorValue":"#00ff00"}],"name":"Two colors"}';
    const json = await call("GET", `/entities/${created.json.id}/export?format=json`, { headers: a.headers });
    expect(json.json.body).toBe(palette);
    const native = await call("GET", `/entities/${created.json.id}/export?format=native`, { headers: a.headers });
    expect(native.headers.get("content-type")).toBe("application/ld+json");
    expect(native.headers.get("content-disposition")).toBe('attachment; filename="RG"');
    expect(native.text).toBe(palette);
    expect((await call("GET", `/entities/${created.json.id}/export?format=link`, { headers: b.headers })).status).toBe(404);
    expect((await call("GET", `/entities/${created.json.id}/export?format=pdf`, { headers: a.headers })).status).toBe(400);
  });

  it("serves a Recast's plain-text export, the type's own, and refuses text for a type without one (plans/59)", async () => {
    const a = await makePerson("recaster");
    const b = await makePerson("stranger");
    const created = await call("POST", "/entities", { headers: a.headers, body: { media_type: LD_JSON, subtype: "DreamCast", body: JSON.stringify(ROPE), title: "Rope, recast" } });
    expect(created.status).toBe(201);
    const text = await call("GET", `/entities/${created.json.id}/export?format=text`, { headers: a.headers });
    expect(text.status).toBe(200);
    expect(text.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(text.headers.get("content-disposition")).toBe('attachment; filename="Rope_recast.txt"');
    const lines = text.text.split("\n");
    expect(lines.slice(0, 4)).toEqual(["Recast of Rope (1948), directed by Alfred Hitchcock.", "", "Character \u2014 Original actor \u2192 My recast", "Rupert Cadell \u2014 James Stewart \u2192 Bradley Whitford"]);
    expect(lines.at(-1)).toBe("Man Walking in Street (uncredited) \u2014 Alfred Hitchcock \u2192 (not recast \u2014 original kept)");
    // The same bytes the renderer's own toText gives for what was stored.
    const native = await call("GET", `/entities/${created.json.id}/export?format=native`, { headers: a.headers });
    expect(text.text).toBe(TEXT_EXPORTS["/r/dream-cast.js"]!(native.text));
    expect((await call("GET", `/entities/${created.json.id}/export?format=text`, { headers: b.headers })).status).toBe(404);

    const recipe = await call("POST", "/entities", { headers: a.headers, body: { media_type: LD_JSON, subtype: "Recipe", body: JSON.stringify({ "@type": "Recipe", name: "Toast" }), title: "Toast" } });
    const refused = await call("GET", `/entities/${recipe.json.id}/export?format=text`, { headers: a.headers });
    expect(refused.status).toBe(400);
    expect(refused.json.message).toBe("This type has no text export");
  });
});
