import { describe, expect, it } from "vitest";
import { mergePatch } from "../src/collections/store";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Item metadata (plans/72): custom attributes on an item in one collection,
// set on add, replaced or merge-patched on update, carried by copies.

const thing = (name: string, metadata?: Json) => ({ entity: { media_type: LD_JSON, subtype: "Product", body: JSON.stringify({ "@type": "Product", name }), title: name }, ...(metadata ? { metadata } : {}) });

async function listWith(person: string, items: ReturnType<typeof thing>[]) {
  const ada = await makePerson(person);
  const c = (await call("POST", "/collections", { headers: ada.headers, body: { title: "Shelf" } })).json;
  const added = await call("POST", `/collections/${c.id}/items`, { headers: ada.headers, body: { items } });
  const read = async () => Object.fromEntries(((await call("GET", `/collections/${c.id}`, { headers: ada.headers })).json.items as Json[]).map((i) => [(i.entity as Json).title as string, i]));
  return { ada, id: c.id as string, added, read };
}

describe("item metadata", () => {
  it("is set on add, empty when none was given", async () => {
    const { read } = await listWith("meta-add", [thing("lp", { condition: "mint", year: 1972, pressing: { label: "Island", country: "UK" } }), thing("cd")]);
    const items = await read();
    expect(items.lp!.metadata).toEqual({ condition: "mint", year: 1972, pressing: { label: "Island", country: "UK" } });
    expect(items.cd!.metadata).toEqual({});
  });

  it("replaces with metadata, merges with merge_metadata, and clears with null", async () => {
    const { ada, id, read } = await listWith("meta-update", [thing("lp", { condition: "mint", year: 1972 })]);
    const lp = (await read()).lp!;
    const path = `/collections/${id}/items/${lp.id}`;
    const merged = await call("PATCH", path, { headers: ada.headers, body: { merge_metadata: { condition: "worn", year: null, signed: true } } });
    expect(merged.json.metadata).toEqual({ condition: "worn", signed: true });
    // Tagging leaves metadata alone.
    await call("PATCH", path, { headers: ada.headers, body: { tags: ["vinyl"] } });
    expect((await read()).lp!.metadata).toEqual({ condition: "worn", signed: true });
    expect((await call("PATCH", path, { headers: ada.headers, body: { metadata: { shelf: 3 } } })).json.metadata).toEqual({ shelf: 3 });
    expect((await call("PATCH", path, { headers: ada.headers, body: { metadata: null } })).json.metadata).toEqual({});
  });

  it("refuses both forms at once, a value that isn't an object, and more than 8 KB", async () => {
    const { ada, id, read } = await listWith("meta-refuse", [thing("lp")]);
    const path = `/collections/${id}/items/${(await read()).lp!.id}`;
    expect((await call("PATCH", path, { headers: ada.headers, body: { metadata: {}, merge_metadata: {} } })).status).toBe(400);
    expect((await call("PATCH", path, { headers: ada.headers, body: { metadata: ["a"] } })).status).toBe(400);
    expect((await call("PATCH", path, { headers: ada.headers, body: { metadata: { notes: "x".repeat(9000) } } })).status).toBe(400);
    expect((await call("PATCH", path, { headers: ada.headers, body: { metadata: { ["k".repeat(65)]: 1 } } })).status).toBe(400);
    const big = await call("POST", `/collections/${id}/items`, { headers: ada.headers, body: { items: [thing("big", { notes: "x".repeat(9000) })] } });
    expect(big.status).toBe(400);
    expect((await read()).big).toBeUndefined();
  });

  it("merges across many items with update_items, keeping each item's own names", async () => {
    const { ada, id, read } = await listWith("meta-bulk", [thing("a", { year: 1990 }), thing("b")]);
    const items = await read();
    const r = await call("POST", `/collections/${id}/items/update`, { headers: ada.headers, body: { item_ids: [items.a!.id, items.b!.id], merge_metadata: { shelf: "attic" } } });
    expect(r.json).toEqual({ updated: 2, skipped: [] });
    const after = await read();
    expect(after.a!.metadata).toEqual({ year: 1990, shelf: "attic" });
    expect(after.b!.metadata).toEqual({ shelf: "attic" });
    expect((await call("POST", `/collections/${id}/items/update`, { headers: ada.headers, body: { item_ids: [items.a!.id], metadata: {}, merge_metadata: {} } })).status).toBe(400);
  });

  it("goes with a copy to another collection", async () => {
    const { ada, id, read } = await listWith("meta-copy", [thing("lp", { condition: "mint" })]);
    const to = (await call("POST", "/collections", { headers: ada.headers, body: { title: "Wishlist" } })).json;
    await call("POST", `/collections/${id}/items/copy`, { headers: ada.headers, body: { item_ids: [(await read()).lp!.id], to: to.id } });
    const copied = (await call("GET", `/collections/${to.id}`, { headers: ada.headers })).json.items as Json[];
    expect(copied[0]!.metadata).toEqual({ condition: "mint" });
  });
});

describe("mergePatch", () => {
  it("follows RFC 7396", () => {
    expect(mergePatch({ a: "b", c: { d: "e", f: "g" } }, { a: "z", c: { f: null } })).toEqual({ a: "z", c: { d: "e" } });
    expect(mergePatch({ a: ["b"] }, { a: ["c"] })).toEqual({ a: ["c"] });
    expect(mergePatch({ a: { b: "c" } }, { a: "d" })).toEqual({ a: "d" });
    expect(mergePatch({}, { a: { b: null } })).toEqual({ a: {} });
  });
});
