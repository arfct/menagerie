import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { mcpApp } from "../src/mcp/server";
import { LD_JSON } from "../src/entities/types";
import { call, makeAgentToken, makePerson, type Json } from "./helpers";

// What an agent driving the API hard asked for (plans/06): no silent
// ignores or no-ops, an account of every input to add_items, and one read
// that says whether an import is done.

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const mcp = mcpApp({ listen: { pollMs: 50, maxMs: 2000 } });
let nextId = 1;
async function rpc(headers: Record<string, string>, method: string, params?: Record<string, unknown>) {
  const res = await mcp.request("http://x/", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }) }, { ...env, SESSION_SECRET: "mcp-test" }, ctx);
  return (await res.json()) as { result?: Json; error?: Json };
}

const product = (name: string, extra: Record<string, unknown> = {}) => ({ media_type: LD_JSON, subtype: "Product", body: JSON.stringify({ "@type": "Product", name, ...extra }), title: name });

describe("no silent ignores", () => {
  it("refuses a tool argument it doesn't take, and says how to page", async () => {
    const ada = await makePerson("pager");
    const agent = await makeAgentToken(ada.id, "Pager");
    const c = (await call("POST", "/collections", { headers: ada.headers, body: { title: "Pages" } })).json;
    const r = await rpc(agent.headers, "tools/call", { name: "get_collection", arguments: { id: c.id, page: 2 } });
    expect(r.result!.isError).toBe(true);
    const text = ((r.result!.content as Json[])[0]!.text as string);
    expect(text).toMatch(/doesn't take `page`/);
    expect(text).toMatch(/`cursor`/);
    // Known arguments still work.
    expect((await rpc(agent.headers, "tools/call", { name: "get_collection", arguments: { id: c.id } })).result!.isError).toBeFalsy();
  });

  it("says when replacing an item's entity changes nothing", async () => {
    const ada = await makePerson("replacer");
    const c = (await call("POST", "/collections", { headers: ada.headers, body: { title: "Same" } })).json;
    const added = await call("POST", `/collections/${c.id}/items`, { headers: ada.headers, body: { items: [{ entity: product("Kettle") }] } });
    const itemId = (added.json.added as Json[])[0]!.id as string;
    const same = await call("PUT", `/collections/${c.id}/items/${itemId}/entity`, { headers: ada.headers, body: { entity: product("Kettle") } });
    expect(same.status).toBe(200);
    expect(same.json.unchanged).toBe(true);
    const changed = await call("PUT", `/collections/${c.id}/items/${itemId}/entity`, { headers: ada.headers, body: { entity: product("Kettle", { brand: "Fellow" }) } });
    expect(changed.json.unchanged).toBeUndefined();
  });
});

describe("add_items accounts for every input", () => {
  it("reports added, already, and duplicate, the first naming winning", async () => {
    const ada = await makePerson("importer");
    const c = (await call("POST", "/collections", { headers: ada.headers, body: { title: "Bakeries" } })).json;
    const first = await call("POST", `/collections/${c.id}/items`, { headers: ada.headers, body: { items: [{ entity: product("Croissant") }] } });
    const croissantItem = (first.json.added as Json[])[0]!.id;
    const r = await call("POST", `/collections/${c.id}/items`, { headers: ada.headers, body: { items: [
      { entity: product("Babka"), note: "the first branch" },
      { entity: product("Babka"), note: "the second branch" },
      { entity: product("Croissant") },
    ] } });
    const results = r.json.results as Json[];
    const babkaItem = (r.json.added as Json[])[0]!.id;
    expect(results).toEqual([
      expect.objectContaining({ index: 0, status: "added", item_id: babkaItem }),
      expect.objectContaining({ index: 1, status: "duplicate", item_id: babkaItem, same_as: 0 }),
      expect.objectContaining({ index: 2, status: "already", item_id: croissantItem }),
    ]);
    expect((r.json.added as Json[])[0]!.note).toBe("the first branch");
  });
});

describe("one read says whether an import is done", () => {
  it("counts each section's things, and what the collection is missing", async () => {
    const ada = await makePerson("checker");
    const c = (await call("POST", "/collections", { headers: ada.headers, body: { title: "Done?" } })).json;
    await call("POST", `/collections/${c.id}/items`, { headers: ada.headers, body: { items: [
      { entity: product("Linked", { url: "https://example.com/linked" }), note: "has a note" },
      { entity: product("Bare one") },
      { entity: product("Bare two") },
    ] } });
    const read = (await call("GET", `/collections/${c.id}`, { headers: ada.headers })).json;
    const sections = (await call("PATCH", `/collections/${c.id}`, { headers: ada.headers, body: { sections: [...(read.sections as Json[]), { header: "## Later" }] } })).json.sections as Json[];
    const bare = (read.items as Json[]).find((i) => (i.entity as Json).title === "Bare two")!;
    await call("POST", `/collections/${c.id}/items/move`, { headers: ada.headers, body: { item_ids: [bare.id], to: c.id, section: sections[1]!.id } });
    const after = (await call("GET", `/collections/${c.id}`, { headers: ada.headers })).json;
    expect((after.sections as Json[]).map((s) => s.item_count)).toEqual([2, 1]);
    const coverage = after.coverage as Record<string, { count: number; item_ids: string[] }>;
    expect(coverage.without_note!.count).toBe(2);
    expect(coverage.without_link!.count).toBe(2);
    expect(coverage.without_picture!.count).toBe(3);
    expect(coverage.without_link!.item_ids).toContain(bare.id);
  });
});
