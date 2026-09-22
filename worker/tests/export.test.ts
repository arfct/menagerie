import { describe, expect, it } from "vitest";
import { decodeLink, textOf } from "@collections/renderers/link";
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
    const created = await call("POST", "/entities", { headers: a.headers, body: { media_type: "text/vnd.collections.colors", body: "#ff0000\n#00ff00\n", title: "RG" } });
    const json = await call("GET", `/entities/${created.json.id}/export?format=json`, { headers: a.headers });
    expect(json.json.body).toBe("#ff0000\n#00ff00\n");
    const native = await call("GET", `/entities/${created.json.id}/export?format=native`, { headers: a.headers });
    expect(native.headers.get("content-type")).toBe("text/vnd.collections.colors; charset=utf-8");
    expect(native.headers.get("content-disposition")).toBe('attachment; filename="RG"');
    expect(native.text).toBe("#ff0000\n#00ff00\n");
    expect((await call("GET", `/entities/${created.json.id}/export?format=link`, { headers: b.headers })).status).toBe(404);
    expect((await call("GET", `/entities/${created.json.id}/export?format=pdf`, { headers: a.headers })).status).toBe(400);
  });
});
