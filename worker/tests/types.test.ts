import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { SCHEME } from "../src/mcp/resources";
import { mcpApp } from "../src/mcp/server";
import { call, makePerson, type Json } from "./helpers";

// Plan 18: the catalog is served, an alias must be an identifier the
// entity's type declares (and the refusal teaches), a thing of a type with
// identifiers that arrives without one is warned about, two saves with the
// same identifier are one record, and an undeclared type inherits.

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const game = (name: string, aliases?: string[]) => ({ media_type: "application/ld+json", subtype: "VideoGame", body: JSON.stringify({ "@context": "https://schema.org", "@type": "VideoGame", name, gamePlatform: "Game Boy Advance" }), title: name, ...(aliases ? { aliases } : {}) });

describe("the type catalog", () => {
  it("is public, resolved, and names each type's identifiers", async () => {
    const res = await call("GET", "/types");
    expect(res.status).toBe(200);
    const types = res.json.types as { type: string; key: string; chain: string[]; identity: { scheme: string }[]; card: string[] }[];
    const vg = types.find((t) => t.type === "VideoGame")!;
    expect(vg.key).toBe("game");
    expect(vg.chain).toEqual(["VideoGame", "Game", "CreativeWork", "Thing"]);
    expect(vg.identity.map((i) => i.scheme)).toEqual(["nintendo", "igdb", "apple", "wikidata"]);
    expect(vg.card).toEqual(["gamePlatform", "publisher", "datePublished"]);
    expect(types.some((t) => t.type === "Thing")).toBe(false);
  });

  it("is an MCP resource and a tool", async () => {
    const p = await makePerson("typist");
    const mcp = mcpApp();
    const rpc = async (method: string, params?: Json) => (await (await mcp.request("http://x/", { method: "POST", headers: { ...p.headers, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }, { ...env, SESSION_SECRET: "t" }, ctx)).json()) as { result?: Json };
    const listed = (await rpc("resources/list")).result!.resources as { uri: string }[];
    expect(listed.some((r) => r.uri === `${SCHEME}://types`)).toBe(true);
    const read = (await rpc("resources/read", { uri: `${SCHEME}://types` })).result!.contents as { text: string }[];
    expect(JSON.parse(read[0]!.text).types.some((t: { type: string }) => t.type === "Game")).toBe(true);
    const tools = (await rpc("tools/list")).result!.tools as { name: string }[];
    expect(tools.some((t) => t.name === "list_types")).toBe(true);
  });

  it("refuses an alias outside the type's identifiers and names the valid ones", async () => {
    const p = await makePerson("gamer");
    const bad = await call("POST", "/entities", { headers: p.headers, body: game("Metroid: Zero Mission", ["steam:12345"]) });
    expect(bad.status).toBe(400);
    expect(bad.json.message).toMatch(/"steam:" is not an identifier for a video game/);
    expect(bad.json.message).toMatch(/nintendo:/);
    expect(bad.json.message).toMatch(/igdb:/);
    const malformed = await call("POST", "/entities", { headers: p.headers, body: game("Metroid: Zero Mission", ["nintendo:metroid"]) });
    expect(malformed.status).toBe(400);
    expect(malformed.json.message).toMatch(/does not look like a Nintendo product code/);
  });

  it("warns when a thing of a type with identifiers arrives without one, and dedupes by identifier", async () => {
    const p = await makePerson("collector");
    const bare = await call("POST", "/entities", { headers: p.headers, body: game("Golden Sun") });
    expect(bare.status).toBe(201);
    expect(bare.json.warnings).toEqual([expect.stringMatching(/Video game saved without an identifier; nintendo:, igdb:, apple:, wikidata:/)]);
    const first = await call("POST", "/entities", { headers: p.headers, body: game("Pokémon Emerald", ["nintendo:AGB-BPEE-USA", "https://en.wikipedia.org/wiki/Pokémon_Emerald"]) });
    expect(first.status).toBe(201);
    expect(first.json.warnings).toBeUndefined();
    // A second save with the same code and different bytes is the same record. (Video games are stored
    // per person until the registry lists them, so this is the same person; places and books are global.)
    const again = await call("POST", "/entities", { headers: p.headers, body: { ...game("Pokemon Emerald (USA)", ["nintendo:AGB-BPEE-USA"]) } });
    expect(again.status).toBe(200);
    expect(again.json.id).toBe(first.json.id);
    // Resolving by the identifier finds it.
    const found = await call("POST", "/entities/resolve", { headers: p.headers, body: { type: "application/ld+json", hint: { uri: "nintendo:AGB-BPEE-USA" } } });
    expect((found.json.candidates as { entity_id: string }[])[0]!.entity_id).toBe(first.json.id);
  });

  it("types an undeclared schema.org type through its parent, so a Games collection takes a board game", async () => {
    const p = await makePerson("boardgamer");
    const col = await call("POST", "/collections", { headers: p.headers, body: { title: "Games", item_type: "application/ld+json", item_subtype: "Game" } });
    const add = await call("POST", `/collections/${col.json.id}/items`, { headers: p.headers, body: { items: [{ entity: { media_type: "application/ld+json", subtype: "BoardGame", body: JSON.stringify({ "@type": "BoardGame", name: "Catan" }), title: "Catan", aliases: ["wikidata:Q25356"] } }] } });
    expect(add.status).toBe(200);
    expect((add.json.added as unknown[]).length).toBe(1);
    const got = await call("GET", `/collections/${col.json.id}`, { headers: p.headers });
    expect(got.json).toMatchObject({ type: { media_type: "application/ld+json", subtype: "Game" }, type_source: "declared" });
  });
});

// Plan 43: every type by both names, one type's schema for agents, and
// write problems reported against an Artifact type's schema, not refused.
describe("the vocabulary for agents", () => {
  it("lists each type once with its class, what to write, its media types, and its schema page", async () => {
    const res = await call("GET", "/types");
    const types = res.json.types as { type: string; class: string | null; write: { media_type: string; subtype: string | null } | null; media_types: string[]; former_media_types: string[]; schema_url: string | null; shape: string | null; makeable: boolean }[];
    const book = types.find((t) => t.type === "Book")!;
    expect(book).toMatchObject({ class: "schema:Book", schema_url: "https://schema.org/Book", write: { media_type: "application/ld+json", subtype: "Book" } });
    // A palette is one type: its JSON-LD entry, written as JSON-LD now that its renderer draws it (plans/43, 5), its list format former.
    const palettes = types.filter((t) => t.class === "artifact:Palette");
    expect(palettes).toHaveLength(1);
    expect(palettes[0]).toMatchObject({ schema_url: "https://types.artifact.com/Palette", write: { media_type: "application/ld+json", subtype: "Palette" }, makeable: true, former_media_types: ["text/vnd.menagerie.colors"] });
    for (const cls of ["Marble", "Prompt"]) expect(types.find((t) => t.class === `artifact:${cls}`), cls).toMatchObject({ write: { media_type: "application/ld+json", subtype: cls }, makeable: true });
    expect(palettes[0]!.shape).toMatch(/^name, colors\[\]: \{colorValue, name\}/);
    expect(types.some((t) => t.type === "text/vnd.menagerie.colors")).toBe(false);
    expect(types.find((t) => t.type === "text/markdown")).toMatchObject({ class: "schema:TextDigitalDocument", write: { media_type: "text/markdown", subtype: null } });
  });

  it("answers one type's schema by its class or any media type, and 404s a name no type has", async () => {
    const byClass = await call("GET", "/types/Marble");
    expect(byClass.status).toBe(200);
    expect(byClass.json).toMatchObject({ class: "artifact:Marble", chain: ["Marble", "VisualArtwork", "CreativeWork", "Thing"], schema_url: "https://types.artifact.com/Marble" });
    // Drawn as JSON-LD (plans/43, 5): the answer says to write it so, with its schema and example, by its class or its former media type.
    expect(byClass.json).toMatchObject({ write: { media_type: "application/ld+json", subtype: "Marble" }, context: "https://types.artifact.com/context.jsonld", example: { "@type": "Marble" } });
    expect((byClass.json.json_schema as { required: string[] }).required).toEqual(["@type", "baseColor", "seed"]);
    for (const former of ["text/vnd.menagerie.colors", "text/vnd.menagerie.prompt"]) {
      const res = await call("GET", `/types/${encodeURIComponent(former)}`);
      expect((res.json.write as { subtype: string }).subtype, former).toBe(former.endsWith("colors") ? "Palette" : "Prompt");
      expect(res.json.json_schema).not.toBeNull();
    }
    const markdown = await call("GET", `/types/${encodeURIComponent("text/markdown")}`);
    expect(markdown.json).toMatchObject({ class: "schema:TextDigitalDocument", json_schema: null });
    const vcard = await call("GET", `/types/${encodeURIComponent("text/vcard")}`);
    expect(vcard.json.class).toBe("artifact:Contact");
    const wine = await call("GET", "/types/Wine");
    expect(wine.json).toMatchObject({ write: { media_type: "application/ld+json", subtype: "Wine" }, context: "https://types.artifact.com/context.jsonld", shaped: true });
    expect((wine.json.json_schema as { required: string[] }).required).toEqual(["@type", "name"]);
    expect((wine.json.properties as { name: string; source: string }[]).find((p) => p.name === "vintage")?.source).toBe("artifact");
    const none = await call("GET", "/types/Nope");
    expect(none.status).toBe(404);
    expect(none.json.message).toMatch(/list_types/);
  });

  it("is a tool and a resource template", async () => {
    const p = await makePerson("schemer");
    const mcp = mcpApp();
    const rpc = async (method: string, params?: Json) => (await (await mcp.request("http://x/", { method: "POST", headers: { ...p.headers, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }, { ...env, SESSION_SECRET: "t" }, ctx)).json()) as { result?: Json };
    const tools = (await rpc("tools/list")).result!.tools as { name: string }[];
    expect(tools.some((t) => t.name === "get_type_schema")).toBe(true);
    const called = (await rpc("tools/call", { name: "get_type_schema", arguments: { type: "application/gpx+xml" } })).result as { structuredContent: { class: string } };
    expect(called.structuredContent.class).toBe("artifact:Route");
    const read = (await rpc("resources/read", { uri: `${SCHEME}://types/text/vcard` })).result!.contents as { text: string }[];
    expect(JSON.parse(read[0]!.text).class).toBe("artifact:Contact");
  });

  it("stores a body that misses its type's schema and reports where, on create and on add", async () => {
    const p = await makePerson("winemaker");
    const wine = (body: Json) => ({ media_type: "application/ld+json", subtype: "Wine", body: JSON.stringify(body), title: "Barolo" });
    const created = await call("POST", "/entities", { headers: p.headers, body: wine({ "@type": "Wine", vintage: "2019" }) });
    expect(created.status).toBe(201);
    expect((created.json.problems as { path: string; expected: string }[]).map((x) => [x.path, x.expected])).toEqual([
      ["/name", "string"],
      ["/vintage", "integer"],
    ]);
    const clean = await call("POST", "/entities", { headers: p.headers, body: wine({ "@context": "https://types.artifact.com/context.jsonld", "@type": "Wine", name: "Barolo", vintage: 2019 }) });
    expect(clean.json.problems).toBeUndefined();
    // A schema.org type's body is never checked beyond being JSON.
    const book = await call("POST", "/entities", { headers: p.headers, body: { media_type: "application/ld+json", subtype: "Book", body: JSON.stringify({ "@type": "Book", name: 7 }), title: "Seven" } });
    expect(book.json.problems).toBeUndefined();
    const col = await call("POST", "/collections", { headers: p.headers, body: { title: "Cellar" } });
    const add = await call("POST", `/collections/${col.json.id}/items`, { headers: p.headers, body: { items: [{ entity: wine({ "@type": "Wine", name: "Nebbiolo", grapeVariety: 3 }) }, { entity: wine({ "@type": "Wine", name: "Dolcetto" }) }] } });
    expect(add.status).toBe(200);
    const results = add.json.results as { status: string; problems?: { path: string }[] }[];
    expect(results.map((r) => r.status)).toEqual(["added", "added"]);
    expect(results[0]!.problems!.map((x) => x.path)).toEqual(["/grapeVariety"]);
    expect(results[1]!.problems).toBeUndefined();
  });

  it("checks a body sent as bytes_base64 the same as one sent as text (plans/43)", async () => {
    const p = await makePerson("encoder");
    const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
    const wine = { media_type: "application/ld+json", subtype: "Wine", bytes_base64: b64(JSON.stringify({ "@type": "Wine", vintage: "2019" })), title: "Encoded" };
    const created = await call("POST", "/entities", { headers: p.headers, body: wine });
    expect(created.status).toBe(201);
    expect((created.json.problems as { path: string }[]).map((x) => x.path)).toEqual(["/name", "/vintage"]);
    const col = await call("POST", "/collections", { headers: p.headers, body: { title: "Encoded cellar" } });
    const add = await call("POST", `/collections/${col.json.id}/items`, { headers: p.headers, body: { items: [{ entity: { ...wine, bytes_base64: b64(JSON.stringify({ "@type": "Wine", name: "Other", grapeVariety: 3 })) } }] } });
    expect((add.json.results as { problems?: { path: string }[] }[])[0]!.problems!.map((x) => x.path)).toEqual(["/grapeVariety"]);
  });

  it("add_items warns about a missing identifier as create does", async () => {
    const p = await makePerson("shelver");
    const col = await call("POST", "/collections", { headers: p.headers, body: { title: "Shelf" } });
    const add = await call("POST", `/collections/${col.json.id}/items`, { headers: p.headers, body: { items: [{ entity: game("Advance Wars") }, { entity: game("Fire Emblem", ["nintendo:AGB-AE7E-USA"]) }] } });
    expect(add.status).toBe(200);
    const results = add.json.results as { status: string; warnings?: string[] }[];
    expect(results[0]!.warnings).toEqual([expect.stringMatching(/Video game saved without an identifier/)]);
    expect(results[1]!.warnings).toBeUndefined();
  });
});
