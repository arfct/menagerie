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
