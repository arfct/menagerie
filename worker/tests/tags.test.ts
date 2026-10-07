import { describe, expect, it } from "vitest";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Tags on items and display settings on collections (plans/20).

async function book(headers: Record<string, string>, name: string) {
  const r = await call("POST", "/entities", { headers, body: { media_type: LD_JSON, subtype: "Book", body: JSON.stringify({ name }), title: name } });
  return r.json.id as string;
}
const items = (j: Json) => j.items as Json[];

describe("tags", () => {
  it("normalizes tags on add, filters by tag, and counts them on the summary", async () => {
    const a = await makePerson("tagger");
    const c = await call("POST", "/collections", { headers: a.headers, body: { title: "Shelf" } });
    const id = c.json.id as string;
    const [b1, b2, b3] = [await book(a.headers, "Tigana"), await book(a.headers, "Dragonsbane"), await book(a.headers, "The Black Prism")];
    const added = await call("POST", `/collections/${id}/items`, {
      headers: a.headers,
      body: {
        items: [
          { entity_id: b1, tags: ["#Fantasy", "  Sci Fi ", "fantasy"] },
          { entity_id: b2, tags: ["fantasy", "dragons"] },
          { entity_id: b3 },
        ],
      },
    });
    expect(added.status).toBe(200);
    expect((added.json.added as Json[])[0]!.tags).toEqual(["fantasy", "sci-fi"]);

    const all = await call("GET", `/collections/${id}`, { headers: a.headers });
    // Tags come in alphabetical order, with their counts.
    expect(all.json.tags).toEqual([
      { tag: "dragons", count: 1 },
      { tag: "fantasy", count: 2 },
      { tag: "sci-fi", count: 1 },
    ]);
    expect(items(all.json).find((i) => (i.entity as Json).id === b3)!.tags).toEqual([]);

    const fantasy = await call("GET", `/collections/${id}?tag=Fantasy`, { headers: a.headers });
    expect(items(fantasy.json).map((i) => (i.entity as Json).id).sort()).toEqual([b1, b2].sort());
  });

  it("changes tags without touching the note, and the note without touching tags", async () => {
    const a = await makePerson("tagger");
    const c = await call("POST", "/collections", { headers: a.headers, body: { title: "Shelf" } });
    const id = c.json.id as string;
    const b = await book(a.headers, "Tigana");
    const added = await call("POST", `/collections/${id}/items`, { headers: a.headers, body: { items: [{ entity_id: b, note: "read twice", tags: ["fantasy"] }] } });
    const itemId = (added.json.added as Json[])[0]!.id as string;

    const tagged = await call("PATCH", `/collections/${id}/items/${itemId}`, { headers: a.headers, body: { tags: ["fantasy", "italy"] } });
    expect(tagged.json).toMatchObject({ note: "read twice", tags: ["fantasy", "italy"] });
    const noted = await call("PATCH", `/collections/${id}/items/${itemId}`, { headers: a.headers, body: { note: "read three times" } });
    expect(noted.json).toMatchObject({ note: "read three times", tags: ["fantasy", "italy"] });
    const cleared = await call("PATCH", `/collections/${id}/items/${itemId}`, { headers: a.headers, body: { tags: [] } });
    expect(cleared.json).toMatchObject({ note: "read three times", tags: [] });

    const activity = await call("GET", `/collections/${id}/activity`, { headers: a.headers });
    expect(items(activity.json).map((x) => x.verb)).toContain("tagged");
  });

  it("keeps tags when an item moves to another collection", async () => {
    const a = await makePerson("tagger");
    const from = (await call("POST", "/collections", { headers: a.headers, body: { title: "From" } })).json.id as string;
    const to = (await call("POST", "/collections", { headers: a.headers, body: { title: "To" } })).json.id as string;
    const b = await book(a.headers, "Tigana");
    const added = await call("POST", `/collections/${from}/items`, { headers: a.headers, body: { items: [{ entity_id: b, tags: ["fantasy"] }] } });
    const itemId = (added.json.added as Json[])[0]!.id as string;
    expect((await call("POST", `/collections/${from}/items/move`, { headers: a.headers, body: { item_ids: [itemId], to } })).status).toBe(200);
    const moved = await call("GET", `/collections/${to}`, { headers: a.headers });
    expect(items(moved.json)[0]!.tags).toEqual(["fantasy"]);
  });
});

describe("display", () => {
  it("stores a collection's display settings and clears them with null", async () => {
    const a = await makePerson("display");
    const c = await call("POST", "/collections", { headers: a.headers, body: { title: "Fonts", display: { preview: "image", align: "top-left" } } });
    expect(c.json.display).toEqual({ preview: "image", align: "top-left" });
    const changed = await call("PATCH", `/collections/${c.json.id}`, { headers: a.headers, body: { display: { frame: false, caption: "center" } } });
    expect(changed.json.display).toEqual({ frame: false, caption: "center" });
    const cleared = await call("PATCH", `/collections/${c.json.id}`, { headers: a.headers, body: { display: null } });
    expect(cleared.json.display).toBeNull();
    const bad = await call("PATCH", `/collections/${c.json.id}`, { headers: a.headers, body: { display: { preview: "video" } } });
    expect(bad.status).toBe(400);
  });

  it("publishes each type's display defaults in the catalog", async () => {
    const r = await call("GET", "/types");
    const marble = (r.json.types as Json[]).find((t) => t.key === "marble")!;
    expect(marble.display).toMatchObject({ view: "grid", frame: false, caption: "center" });
  });
});
