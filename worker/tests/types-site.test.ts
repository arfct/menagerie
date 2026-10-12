import { describe, expect, it } from "vitest";
import { TYPES_HOSTS, typesSite } from "../src/vocab/site";

// Plan 43, step 4: types.artifact.com serves the vocabulary the way
// schema.org serves its own, https only.

const get = (path: string, init?: RequestInit, scheme = "https") => typesSite(new Request(`${scheme}://types.artifact.com${path}`, init));

describe("types.artifact.com", () => {
  it("is the vocabulary's host", () => {
    expect(TYPES_HOSTS.has("types.artifact.com")).toBe(true);
  });

  it("redirects plain http to https, path and query kept", () => {
    const res = get("/Palette?x=1", undefined, "http");
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe("https://types.artifact.com/Palette?x=1");
  });

  it("serves an index of terms and media types", async () => {
    const res = get("/");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/html/);
    const html = await res.text();
    expect(html).toContain('href="/Palette"');
    expect(html).toContain("text/vnd.menagerie.colors");
    expect(html).toContain("https://types.artifact.com/context.jsonld");
  });

  it("serves the context bodies name, with CORS open", async () => {
    const res = get("/context.jsonld");
    expect(res.headers.get("content-type")).toMatch(/application\/ld\+json/);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const body = (await res.json()) as { "@context": Record<string, unknown> };
    expect(body["@context"]["@vocab"]).toBe("https://schema.org/");
    expect(body["@context"].Palette).toBe("artifact:Palette");
  });

  it("serves a term as a page, as JSON-LD by suffix or Accept, and a shaped class's JSON Schema", async () => {
    const html = await get("/Marble").text();
    expect(html).toContain("<h1>Marble</h1>");
    expect(html).toContain("SwirlMarble");
    expect(html).toContain('href="https://schema.org/VisualArtwork"');
    const bySuffix = (await get("/Marble.jsonld").json()) as { "@graph": { "@id": string }[] };
    expect(bySuffix["@graph"][0]!["@id"]).toBe("artifact:Marble");
    const byAccept = get("/Marble", { headers: { accept: "application/ld+json" } });
    expect(byAccept.headers.get("content-type")).toMatch(/application\/ld\+json/);
    const schema = get("/Palette.schema.json");
    expect(schema.headers.get("content-type")).toMatch(/application\/schema\+json/);
    expect(((await schema.json()) as { $id: string }).$id).toBe("https://types.artifact.com/Palette.schema.json");
    const property = await get("/colors").text();
    expect(property).toContain("Used on");
    expect(property).toContain('href="/Palette"');
  });

  it("404s anything not Artifact's, pointing schema.org names to schema.org", async () => {
    const res = get("/Recipe");
    expect(res.status).toBe(404);
    expect(await res.text()).toContain("https://schema.org/Recipe");
    expect(get("/nope/deeper").status).toBe(404);
    expect(get("/colors.schema.json").status).toBe(404);
    expect(get("/", { method: "POST" }).status).toBe(405);
  });
});
