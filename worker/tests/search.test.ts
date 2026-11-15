import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { LD_JSON } from "../src/entities/types";
import { ftsQuery } from "../src/search/store";
import migration from "../migrations/0030_search.sql?raw";
import { call, makePerson, type Json } from "./helpers";

// Search over a person's things, notes, and collections (issue #120, plan 62
// item 4.3): ranking basics, notes, access, and paging past five.

type Headers = Record<string, string>;

async function thing(headers: Headers, name: string, extra: Json = {}) {
  const r = await call("POST", "/entities", { headers, body: { media_type: LD_JSON, subtype: "Place", body: JSON.stringify({ name, ...extra }), title: name } });
  expect(r.status).toBeLessThan(300);
  return r.json.id as string;
}
async function list(headers: Headers, title: string, extra: Json = {}) {
  const r = await call("POST", "/collections", { headers, body: { title, visibility: "private", ...extra } });
  expect(r.status).toBe(201);
  return r.json.id as string;
}
async function add(headers: Headers, collectionId: string, items: Json[]) {
  const r = await call("POST", `/collections/${collectionId}/items`, { headers, body: { items } });
  expect(r.status).toBeLessThan(300);
  return r.json;
}
async function search(headers: Headers | undefined, q: string, extra = "") {
  return call("GET", `/search?q=${encodeURIComponent(q)}${extra}`, { headers });
}
type Section = { type: string; total: number; next: string | null; items: { entity: Json; note: string | null; collection_id: string }[] };
const sections = (j: Json) => j.sections as Section[];
const titles = (j: Json) => sections(j).flatMap((s) => s.items.map((i) => i.entity.title as string));
const listTitles = (j: Json) => ((j.collections as { items: Json[] } | null)?.items ?? []).map((c) => c.title as string);

describe("search", () => {
  it("turns a query into quoted prefix words, so FTS5 syntax is never a person's", () => {
    expect(ftsQuery("Brook cof")).toBe('"brook"* "cof"*');
    expect(ftsQuery('a" OR title:x NEAR(')).toBe('"a"* "or"* "title"* "x"* "near"*');
    expect(ftsQuery("  -- ")).toBeNull();
  });

  it("needs sign-in", async () => {
    expect((await search(undefined, "coffee")).status).toBe(401);
  });

  it("ranks an exact title, then a title prefix, then a body match", async () => {
    const a = await makePerson("ada");
    const c = await list(a.headers, "Spots");
    const body = await thing(a.headers, "Corner place", { description: "the best tamale in town" });
    const prefix = await thing(a.headers, "Tamale House");
    const exact = await thing(a.headers, "Tamale");
    const inner = await thing(a.headers, "Big tamale stand");
    await add(a.headers, c, [{ entity_id: body }, { entity_id: prefix }, { entity_id: exact }, { entity_id: inner }]);
    const r = await search(a.headers, "tamale");
    expect(r.status).toBe(200);
    expect(titles(r.json)).toEqual(["Tamale", "Tamale House", "Big tamale stand", "Corner place"]);
    // Diacritics and case fold; every word must match, each as a prefix.
    expect(titles((await search(a.headers, "TAMALÉ ho")).json)).toEqual(["Tamale House"]);
  });

  it("matches notes, shows the note, and follows edits to it", async () => {
    const a = await makePerson("ada");
    const c = await list(a.headers, "Dinner");
    const id = await thing(a.headers, "Lucali");
    const added = await add(a.headers, c, [{ entity_id: id, note: "ask for the calzone" }]);
    const itemId = (added.added as Json[])[0]!.id as string;
    const hit = sections((await search(a.headers, "calzone")).json)[0]!;
    expect(hit.items.map((i) => [i.entity.title, i.note, i.collection_id])).toEqual([["Lucali", "ask for the calzone", c]]);
    expect((await call("PATCH", `/collections/${c}/items/${itemId}`, { headers: a.headers, body: { note: "go early" } })).status).toBe(200);
    expect(titles((await search(a.headers, "calzone")).json)).toEqual([]);
    expect(titles((await search(a.headers, "early")).json)).toEqual(["Lucali"]);
    // Removing it drops the note from the index, and the count is the items removed, not the index's own writes.
    const removed = await call("POST", `/collections/${c}/items/remove`, { headers: a.headers, body: { item_ids: [itemId] } });
    expect(removed.json).toEqual({ removed: 1 });
    expect(titles((await search(a.headers, "early")).json)).toEqual([]);
  });

  it("matches collection titles and headers, and follows a rename", async () => {
    const a = await makePerson("ada");
    const c = await list(a.headers, "Brooklyn coffee", { description: "cortados worth the walk" });
    expect(listTitles((await search(a.headers, "brook")).json)).toEqual(["Brooklyn coffee"]);
    expect(listTitles((await search(a.headers, "cortado")).json)).toEqual(["Brooklyn coffee"]);
    await call("PATCH", `/collections/${c}`, { headers: a.headers, body: { title: "Queens coffee" } });
    expect(listTitles((await search(a.headers, "brook")).json)).toEqual([]);
    expect(listTitles((await search(a.headers, "queens")).json)).toEqual(["Queens coffee"]);
  });

  it("searches what the viewer can reach and never another person's private things", async () => {
    const ada = await makePerson("ada");
    const bob = await makePerson("bob");
    const priv = await list(bob.headers, "Bob secret marbles");
    const p = await thing(bob.headers, "Hidden speakeasy");
    await add(bob.headers, priv, [{ entity_id: p, note: "password is swordfish" }]);
    const none = async () => {
      const r = (await search(ada.headers, "speakeasy")).json;
      expect(titles(r)).toEqual([]);
      expect(titles((await search(ada.headers, "swordfish")).json)).toEqual([]);
      expect(listTitles((await search(ada.headers, "secret")).json)).toEqual([]);
    };
    await none();
    // Bob finds his own.
    expect(titles((await search(bob.headers, "swordfish")).json)).toEqual(["Hidden speakeasy"]);

    // Shared with Ada by name: now hers to search.
    expect((await call("POST", `/collections/${priv}/grants`, { headers: bob.headers, body: { principal_kind: "person", principal_id: ada.handle, role: "view" } })).status).toBeLessThan(300);
    expect(titles((await search(ada.headers, "swordfish")).json)).toEqual(["Hidden speakeasy"]);
    expect(listTitles((await search(ada.headers, "secret")).json)).toEqual(["Bob secret marbles"]);
    // Revoked: gone.
    expect((await call("DELETE", `/collections/${priv}/grants`, { headers: bob.headers, body: { principal_kind: "person", principal_id: ada.handle } })).status).toBe(204);
    await none();

    // Public but not followed: outside Ada's search; followed: inside.
    expect((await call("POST", `/collections/${priv}/grants`, { headers: bob.headers, body: { principal_kind: "public", role: "view" } })).status).toBeLessThan(300);
    await none();
    expect((await call("PUT", `/collections/${priv}/follow`, { headers: ada.headers })).status).toBeLessThan(300);
    expect(titles((await search(ada.headers, "speakeasy")).json)).toEqual(["Hidden speakeasy"]);
  });

  it("closes a group grant when either side blocks the other", async () => {
    const ada = await makePerson("ada");
    const bob = await makePerson("bob");
    const c = await list(bob.headers, "Bob group list");
    await add(bob.headers, c, [{ entity_id: await thing(bob.headers, "Group only bakery") }]);
    // A group grant outlives a block (block drops person grants only), so the search itself must refuse it.
    const g = await call("POST", "/groups", { headers: bob.headers, body: { name: "Bakers" } });
    expect(g.status).toBeLessThan(300);
    expect((await call("POST", `/groups/${g.json.id}/members`, { headers: bob.headers, body: { members: [ada.handle] } })).status).toBeLessThan(300);
    expect((await call("POST", `/collections/${c}/grants`, { headers: bob.headers, body: { principal_kind: "group", principal_id: g.json.id, role: "view" } })).status).toBeLessThan(300);
    expect(titles((await search(ada.headers, "bakery")).json)).toEqual(["Group only bakery"]);
    expect((await call("PUT", `/people/${ada.handle}/block`, { headers: bob.headers })).status).toBeLessThan(300);
    expect(titles((await search(ada.headers, "bakery")).json)).toEqual([]);
    expect(listTitles((await search(ada.headers, "bob group")).json)).toEqual([]);
  });

  it("leaves out things only in another person's collection even when Ada stored them first", async () => {
    const ada = await makePerson("ada");
    const bob = await makePerson("bob");
    // A place is a shared record: Bob's add reuses the row Ada made, but Ada never kept it.
    const id = await thing(ada.headers, "Shared record diner");
    const bobs = await list(bob.headers, "Bob diners");
    await add(bob.headers, bobs, [{ entity_id: id, note: "bob only note" }]);
    expect(titles((await search(ada.headers, "bob only")).json)).toEqual([]);
  });

  it("shows five per section with a total, and the rest through the section's own pages", async () => {
    const a = await makePerson("ada");
    const c = await list(a.headers, "Pizza");
    const ids: string[] = [];
    for (let i = 0; i < 57; i++) ids.push(await thing(a.headers, `Pizza place ${String(i).padStart(2, "0")}`));
    await add(a.headers, c, ids.map((entity_id) => ({ entity_id })));
    const first = await search(a.headers, "pizza");
    const places = sections(first.json).find((s) => s.type === "place")!;
    expect(places.items).toHaveLength(5);
    expect(places.total).toBe(57);
    expect(places.next).toBeNull();
    // The section alone: 50, then the remaining 7, with nothing repeated.
    const p1 = sections((await search(a.headers, "pizza", "&in=place")).json);
    expect(p1).toHaveLength(1);
    expect(p1[0]!.items).toHaveLength(50);
    expect(p1[0]!.next).toBe("50");
    const p2 = sections((await search(a.headers, "pizza", "&in=place&cursor=50")).json)[0]!;
    expect(p2.items).toHaveLength(7);
    expect(p2.next).toBeNull();
    const seen = new Set([...p1[0]!.items, ...p2.items].map((i) => i.entity.id));
    expect(seen.size).toBe(57);
    // in=place leaves the collections out; in=collections leaves the things out.
    expect((await search(a.headers, "pizza", "&in=place")).json.collections).toBeNull();
    const lists = await search(a.headers, "pizza", "&in=collections");
    expect(listTitles(lists.json)).toEqual(["Pizza"]);
    expect(sections(lists.json)).toEqual([]);
  });

  it("backfills the indexes from rows that existed before the migration", async () => {
    const a = await makePerson("ada");
    const c = await list(a.headers, "Old list");
    const id = await thing(a.headers, "Old haunt", { description: "vinyl and espresso" });
    await add(a.headers, c, [{ entity_id: id, note: "older note" }]);
    // As if the rows predated 0030: empty indexes, then the migration's backfill.
    await env.DB.batch([env.DB.prepare("DELETE FROM entity_text"), env.DB.prepare("DELETE FROM note_text")]);
    expect(titles((await search(a.headers, "espresso")).json)).toEqual([]);
    const backfill = migration.split("-- Backfill: the rows that exist today.")[1]!.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean);
    expect(backfill).toHaveLength(2);
    await env.DB.batch(backfill.map((s) => env.DB.prepare(s)));
    expect(titles((await search(a.headers, "espresso")).json)).toEqual(["Old haunt"]);
    expect(titles((await search(a.headers, "older")).json)).toEqual(["Old haunt"]);
    expect(listTitles((await search(a.headers, "old")).json)).toEqual(["Old list"]);
  });
});
