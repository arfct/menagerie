import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { members, type CollectionRow } from "../src/collections/store";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Sections (plans/30): every collection has at least one; the description
// is the first header; members carry a section; the cursor walks sections
// in order; moving between sections and removing a section with things.

async function thing(headers: Record<string, string>, name: string) {
  const r = await call("POST", "/entities", { headers, body: { media_type: LD_JSON, subtype: "Product", body: JSON.stringify({ name }), title: name } });
  expect(r.status).toBe(201);
  return r.json.id as string;
}
const items = (j: Json) => j.items as Json[];
const names = (j: Json) => items(j).map((i) => ((i.entity as Json).title as string));

describe("sections", () => {
  it("a collection without sections reads as one default section whose header is its description", async () => {
    const a = await makePerson("secta");
    const c = await call("POST", "/collections", { headers: a.headers, body: { title: "Desk", description: "What is on it." } });
    expect(c.status).toBe(201);
    expect(c.json.description).toBe("What is on it.");
    expect(c.json.sections).toEqual([{ id: "", header: "What is on it.", view: null, display: null, item_type: null, item_subtype: null, item_count: 0 }]);
    const x = await thing(a.headers, "Lamp");
    const added = await call("POST", `/collections/${c.json.id}/items`, { headers: a.headers, body: { items: [{ entity_id: x }] } });
    expect((added.json.added as Json[])[0]!.section).toBeNull();
  });

  it("creates with sections, derives the description from the first header, and routes description writes there", async () => {
    const a = await makePerson("sectb");
    const c = await call("POST", "/collections", {
      headers: a.headers,
      body: { title: "Home network", sections: [{ header: "# The rack\n\nEverything **lives** in the closet, on a [shelf](https://x.y).\n\nSecond paragraph." }, { id: "wifi", header: "## Wifi", view: "grid" }] },
    });
    expect(c.status).toBe(201);
    const sections = c.json.sections as Json[];
    expect(sections.length).toBe(2);
    expect(sections[0]!.id).toMatch(/^s-[a-z0-9]{6}$/);
    expect(sections[1]).toMatchObject({ id: "wifi", view: "grid" });
    // The first paragraph, plain: the heading line, without its marks.
    expect(c.json.description).toBe("The rack");
    const patched = await call("PATCH", `/collections/${c.json.id}`, { headers: a.headers, body: { description: "A new first header" } });
    expect(patched.status).toBe(200);
    expect((patched.json.sections as Json[])[0]!.header).toBe("A new first header");
    expect(patched.json.description).toBe("A new first header");
    expect((patched.json.sections as Json[]).length).toBe(2);
  });

  it("adds into a section, orders by section then position, pages across the boundary, and moves between sections", async () => {
    const a = await makePerson("sectc");
    const c = await call("POST", "/collections", { headers: a.headers, body: { title: "Trip", sections: [{ id: "day1", header: "Day 1" }, { id: "day2", header: "Day 2" }] } });
    const id = c.json.id as string;
    const [p1, p2, p3, p4] = await Promise.all(["A", "B", "C", "D"].map((n) => thing(a.headers, n)));
    await call("POST", `/collections/${id}/items`, { headers: a.headers, body: { items: [{ entity_id: p3 }, { entity_id: p4 }], section: "day2" } });
    await call("POST", `/collections/${id}/items`, { headers: a.headers, body: { items: [{ entity_id: p1 }, { entity_id: p2 }] } });
    const got = await call("GET", `/collections/${id}`, { headers: a.headers });
    expect(names(got.json)).toEqual(["A", "B", "C", "D"]);
    expect(items(got.json).map((i) => i.section)).toEqual([null, null, "day2", "day2"]);
    // The cursor shape carries the section.
    const last = items(got.json)[1]!;
    const cursor = `:${last.position}:${last.id}`;
    const two = await call("GET", `/collections/${id}?cursor=${encodeURIComponent(cursor)}`, { headers: a.headers });
    expect(names(two.json)).toEqual(["C", "D"]);
    // Move B to day2 by updating the item: it goes to the end of day2.
    const b = items(got.json)[1]!;
    const moved = await call("PATCH", `/collections/${id}/items/${b.id}`, { headers: a.headers, body: { section: "day2" } });
    expect(moved.json.section).toBe("day2");
    expect(names((await call("GET", `/collections/${id}`, { headers: a.headers })).json)).toEqual(["A", "C", "D", "B"]);
    // Move C and D back to the default with moveItems to the same collection.
    const cd = items(got.json).slice(2).map((i) => i.id);
    const back = await call("POST", `/collections/${id}/items/move`, { headers: a.headers, body: { item_ids: cd, to: id, section: null } });
    expect(back.status).toBe(200);
    expect(names((await call("GET", `/collections/${id}`, { headers: a.headers })).json)).toEqual(["A", "C", "D", "B"]);
    expect(items((await call("GET", `/collections/${id}`, { headers: a.headers })).json).map((i) => i.section)).toEqual([null, null, null, "day2"]);
    // Reorder: first in day2 with after null and section; the anchor's section otherwise.
    const aId = items(got.json)[0]!.id;
    await call("POST", `/collections/${id}/reorder`, { headers: a.headers, body: { item_id: aId, after: null, section: "day2" } });
    expect(names((await call("GET", `/collections/${id}`, { headers: a.headers })).json)).toEqual(["C", "D", "A", "B"]);
  });

  it("pages hand order through many sections, under D1's 100 bound parameters", async () => {
    const a = await makePerson("sectmany");
    const sections = Array.from({ length: 18 }, (_, i) => ({ id: `s${i}`, header: `S${i}` }));
    const c = await call("POST", "/collections", { headers: a.headers, body: { title: "Many", sections } });
    const id = c.json.id as string;
    // 12 things in each of the 18 sections, added out of section order: 216 in all, three pages.
    for (const s of [...sections].reverse()) {
      const added = await call("POST", `/collections/${id}/items`, { headers: a.headers, body: { section: s.id, items: Array.from({ length: 12 }, (_, i) => ({ entity: { media_type: LD_JSON, subtype: "Product", body: JSON.stringify({ name: `${s.id}-${i}` }), title: `${s.id}-${String(i).padStart(2, "0")}` } })) } });
      expect(added.status).toBe(200);
    }
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 5; page++) {
      const r: Awaited<ReturnType<typeof call>> = await call("GET", `/collections/${id}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`, { headers: a.headers });
      expect(r.status).toBe(200);
      seen.push(...names(r.json));
      cursor = r.json.next as string | null;
      if (!cursor) break;
    }
    expect(seen).toEqual(sections.flatMap((s) => Array.from({ length: 12 }, (_, i) => `${s.id}-${String(i).padStart(2, "0")}`)));
    // D1 refuses a statement with more than 100 bound parameters; the local database does not, so count them.
    const row = (await env.DB.prepare("SELECT * FROM entity WHERE id = ?").bind(id).first<CollectionRow>())!;
    let most = 0;
    const counting = { ...env, DB: new Proxy(env.DB, { get: (db, k) => (k === "prepare" ? (sql: string) => { const st = db.prepare(sql); return new Proxy(st, { get: (t, m) => (m === "bind" ? (...args: unknown[]) => { most = Math.max(most, args.length); return t.bind(...args); } : (t as unknown as Record<string | symbol, unknown>)[m]) }); } : Reflect.get(db, k)) }) } as typeof env;
    await members(counting, row, { limit: 100, after: { section: "s17", position: 1, id: "0" } });
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(100);
  });

  it("refuses to drop a section with things unless told where they go", async () => {
    const a = await makePerson("sectd");
    const c = await call("POST", "/collections", { headers: a.headers, body: { title: "T", sections: [{ id: "main", header: "Main" }, { id: "extra", header: "Extra" }, { id: "empty", header: "Nothing here" }] } });
    const id = c.json.id as string;
    const x = await thing(a.headers, "X");
    await call("POST", `/collections/${id}/items`, { headers: a.headers, body: { items: [{ entity_id: x }], section: "extra" } });
    const refused = await call("PATCH", `/collections/${id}`, { headers: a.headers, body: { sections: [{ id: "main", header: "Main" }] } });
    expect(refused.status).toBe(400);
    // An empty one may simply be left out.
    const dropEmpty = await call("PATCH", `/collections/${id}`, { headers: a.headers, body: { sections: [{ id: "main", header: "Main" }, { id: "extra", header: "Extra" }] } });
    expect(dropEmpty.status).toBe(200);
    expect((dropEmpty.json.sections as Json[]).map((s) => s.id)).toEqual(["main", "extra"]);
    // The first section cannot be removed.
    const first = await call("PATCH", `/collections/${id}`, { headers: a.headers, body: { remove_section: { id: "main", things: "move", to: "extra" } } });
    expect(first.status).toBe(400);
    // Move its things to the default, then it is gone and X is in the default section.
    const removed = await call("PATCH", `/collections/${id}`, { headers: a.headers, body: { remove_section: { id: "extra", things: "move", to: null } } });
    expect(removed.status).toBe(200);
    expect((removed.json.sections as Json[]).map((s) => s.id)).toEqual(["main"]);
    expect(items(removed.json).map((i) => [(i.entity as Json).title, i.section])).toEqual([["X", null]]);
    // And removing with its things removes them.
    await call("PATCH", `/collections/${id}`, { headers: a.headers, body: { sections: [{ id: "main", header: "Main" }, { id: "gone", header: "Gone" }] } });
    const y = await thing(a.headers, "Y");
    await call("POST", `/collections/${id}/items`, { headers: a.headers, body: { items: [{ entity_id: y }], section: "gone" } });
    const purged = await call("PATCH", `/collections/${id}`, { headers: a.headers, body: { remove_section: { id: "gone", things: "remove" } } });
    expect(purged.status).toBe(200);
    expect(names(purged.json)).toEqual(["X"]);
  });

  it("exports as markdown by section, and names the section in JSON and CSV", async () => {
    const a = await makePerson("secte");
    const c = await call("POST", "/collections", { headers: a.headers, body: { title: "Trip", sections: [{ id: "intro", header: "# Kyoto\n\nFour *days*." }, { id: "eat", header: "## Where to eat" }] } });
    const id = c.json.id as string;
    const x = await thing(a.headers, "Kikunoi");
    await call("POST", `/collections/${id}/items`, { headers: a.headers, body: { items: [{ entity_id: x, note: "book ahead" }], section: "eat" } });
    const note = await call("POST", "/entities", { headers: a.headers, body: { media_type: "text/markdown", body: "- passport\n- shoes", title: "Packing" } });
    await call("POST", `/collections/${id}/items`, { headers: a.headers, body: { items: [{ entity_id: note.json.id }] } });
    const md = await call("GET", `/collections/${id}/export?format=markdown`, { headers: a.headers });
    expect(md.status).toBe(200);
    expect(md.text).toBe(`# Trip\n\n# Kyoto\n\nFour *days*.\n\n- [Packing](http://localhost:5173/e/packing-${(note.json.id as string).toLowerCase()})\n  - passport\n  - shoes\n\n## Where to eat\n\n- [Kikunoi](http://localhost:5173/e/kikunoi-${x.toLowerCase()}) · — book ahead\n`);
    const json = await call("GET", `/collections/${id}/export?format=json`, { headers: a.headers });
    expect((json.json.sections as Json[]).map((s) => s.id)).toEqual(["intro", "eat"]);
    expect((json.json.itemListElement as Json[]).map((i) => i.section)).toEqual(["intro", "eat"]);
    const csv = await call("GET", `/collections/${id}/export?format=csv`, { headers: a.headers });
    const lines = csv.text.trim().split("\n");
    expect(lines[0]).toBe("position,title,type,note,section,latitude,longitude,address,url,entity_id,source,source_url,source_person");
    expect(lines[2]).toMatch(/^2,Kikunoi,Product,book ahead,eat,/);
  });
});
