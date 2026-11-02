import { describe, expect, it } from "vitest";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson } from "./helpers";

// A hand-ordered collection becomes ranked: needs a type and no extra
// sections; every item becomes unplaced and is placed by comparison.

async function place(headers: Record<string, string>, name: string) {
  const r = await call("POST", "/entities", { headers, body: { media_type: LD_JSON, subtype: "Place", body: JSON.stringify({ name }), title: name } });
  return r.json.id as string;
}

describe("make ranked", () => {
  it("turns a list into a ranked collection with every item unplaced", async () => {
    const a = await makePerson("ada");
    const c = await call("POST", "/collections", { headers: a.headers, body: { title: "Coffee", default_view: "grid" } });
    const id = c.json.id as string;
    const ids = [await place(a.headers, "Ritual"), await place(a.headers, "Verve"), await place(a.headers, "Sightglass")];
    for (const e of ids) await call("POST", `/collections/${id}/items`, { headers: a.headers, body: { items: [{ entity_id: e }] } });

    const untyped = await call("PATCH", `/collections/${id}`, { headers: a.headers, body: { kind: "ranked" } });
    expect(untyped.status).toBe(400);

    const done = await call("PATCH", `/collections/${id}`, { headers: a.headers, body: { kind: "ranked", item_type: LD_JSON, item_subtype: "Place" } });
    expect(done.status).toBe(200);
    expect(done.json).toMatchObject({ kind: "ranked", default_view: null });
    const items = done.json.items as { score?: number | null }[];
    expect(items).toHaveLength(3);
    expect(items.every((i) => i.score == null)).toBe(true);

    const next = await call("GET", `/collections/${id}/ranking/next?entity_id=${ids[1]}`, { headers: a.headers });
    expect(next.status).toBe(200);
  });

  it("refuses Saved and collections with sections", async () => {
    const a = await makePerson("bea");
    const c = await call("POST", "/collections", { headers: a.headers, body: { title: "Books", item_type: LD_JSON, item_subtype: "Book" } });
    const id = c.json.id as string;
    await call("PATCH", `/collections/${id}`, { headers: a.headers, body: { sections: [{ id: "", header: "Read" }, { header: "To read" }] } });
    const r = await call("PATCH", `/collections/${id}`, { headers: a.headers, body: { kind: "ranked" } });
    expect(r.status).toBe(400);
    const saved = await call("GET", "/me/saved?limit=0", { headers: a.headers });
    const s = await call("PATCH", `/collections/${saved.json.id}`, { headers: a.headers, body: { kind: "ranked", item_type: LD_JSON, item_subtype: "Book" } });
    expect(s.status).toBe(400);
  });
});
