import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Hearts per item (plans/61 decision 2, plans/62 decision 6, #227): a heart
// on a thing belongs to the item, in its collection. Plan 61's own exit test:
// one person hearts the same thing in two collections and both counts read 1;
// unhearting in one leaves the other. mark_things takes no like. Migration
// 0026 re-keys the old rows.

const heart = (h: Record<string, string>, body: Json) => call("PUT", "/hearts", { headers: h, body });
const unheart = (h: Record<string, string>, body: Json) => call("DELETE", "/hearts", { headers: h, body });
const firstItem = async (list: string, h: Record<string, string>) => ((await call("GET", `/collections/${list}`, { headers: h })).json.items as Json[])[0]!;

async function setup() {
  const maker = await makePerson("maker");
  const fan = await makePerson("fan", "read write:collections write:social");
  const e = await call("POST", "/entities", { headers: maker.headers, body: { media_type: LD_JSON, subtype: "Book", body: JSON.stringify({ name: "Tigana" }), title: "Tigana" } });
  const entity = e.json.id as string;
  const lists: string[] = [];
  const items: string[] = [];
  for (const title of ["Shelf", "Gifts"]) {
    const id = (await call("POST", "/collections", { headers: maker.headers, body: { title } })).json.id as string;
    items.push(((await call("POST", `/collections/${id}/items`, { headers: maker.headers, body: { items: [{ entity_id: entity }] } })).json.added as Json[])[0]!.id as string);
    await call("POST", `/collections/${id}/grants`, { headers: maker.headers, body: { principal_kind: "person", principal_id: fan.handle, role: "comment" } });
    lists.push(id);
  }
  return { maker, fan, entity, lists, items };
}

describe("hearts per item", () => {
  it("hearting the same thing in two collections gives two hearts; unhearting one leaves the other", async () => {
    const { fan, maker, entity, lists, items } = await setup();
    expect((await heart(fan.headers, { collection: lists[0]!, target: { item: items[0]! } })).json).toEqual({ counts: { "♥": 1 }, total: 1, mine: "♥" });
    expect((await heart(fan.headers, { collection: lists[1]!, target: { item: items[1]! }, emoji: "🔥" })).json).toEqual({ counts: { "🔥": 1 }, total: 1, mine: "🔥" });
    for (const [i, list] of lists.entries()) {
      expect(await firstItem(list, maker.headers)).toMatchObject({ likes: 1, reactions: { total: 1 } });
      expect(await firstItem(list, fan.headers)).toMatchObject({ likes: 1, liked: true, reactions: { mine: i === 0 ? "♥" : "🔥" } });
    }
    // Two rows, one per item.
    const rows = await env.DB.prepare("SELECT to_id, to_kind FROM relation WHERE kind = 'like' AND from_id = ? ORDER BY to_id").bind(fan.id).all<{ to_id: string; to_kind: string }>();
    expect(rows.results).toEqual([...items].sort().map((id) => ({ to_id: id, to_kind: "relation" })));

    // Unhearting in the first leaves the second.
    expect((await unheart(fan.headers, { collection: lists[0]!, target: { item: items[0]! } })).json).toEqual({ counts: {}, total: 0, mine: null });
    expect(await firstItem(lists[0]!, fan.headers)).toMatchObject({ likes: 0, liked: false });
    expect(await firstItem(lists[1]!, fan.headers)).toMatchObject({ likes: 1, liked: true });
    // The thing is still liked, through the item that keeps its heart.
    expect((await call("GET", `/entities/${entity}/marks`, { headers: fan.headers })).json).toMatchObject({ like: { item_id: items[1]!, emoji: "🔥" } });
    // And the hearted thing was kept in the fan's Saved.
    const saved = (await call("GET", "/me/saved", { headers: fan.headers })).json.items as Json[];
    expect(saved.map((i) => (i.entity as Json).id)).toContain(entity);
  });

  it("an edit that repoints the item keeps its heart", async () => {
    const { fan, maker, lists, items } = await setup();
    await heart(fan.headers, { collection: lists[0]!, target: { item: items[0]! } });
    const edited = await call("PUT", `/collections/${lists[0]}/items/${items[0]}/entity`, { headers: maker.headers, body: { entity: { media_type: LD_JSON, subtype: "Book", body: JSON.stringify({ name: "Tigana (2nd ed.)" }) } } });
    expect(edited.status).toBe(200);
    expect(await firstItem(lists[0]!, fan.headers)).toMatchObject({ likes: 1, liked: true });
  });

  it("mark_things answers 400 to a like, and still sets the other marks", async () => {
    const { fan, entity } = await setup();
    for (const like of [true, false]) {
      const res = await call("PUT", "/me/marks", { headers: fan.headers, body: { entity_ids: [entity], like } });
      expect(res.status).toBe(400);
      expect(res.json.message).toMatch(/heart/);
    }
    expect((await call("PUT", "/me/marks", { headers: fan.headers, body: { entity_ids: [entity], want: true } })).json).toEqual({ marked: 1, skipped: [] });
    const { tools } = await import("../src/mcp/tools");
    const tool = tools.find((t) => t.name === "mark_things")!;
    expect(Object.keys(tool.inputSchema.properties)).not.toContain("like");
  });

  it("re-keys old like rows to their items (migration 0026)", async () => {
    const { maker, fan, entity, lists, items } = await setup();
    const other = (await call("POST", "/entities", { headers: maker.headers, body: { media_type: LD_JSON, subtype: "Book", body: JSON.stringify({ name: "Sailing to Sarantium" }), title: "Sailing" } })).json.id as string;
    const now = new Date().toISOString();
    const later = new Date(Date.now() + 1000).toISOString();
    const row = (id: string, from: string, to: string, toKind: string, attrs: Json, at = now) =>
      env.DB.prepare("INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, attrs, visibility, created_at, updated_at) VALUES (?, 'like', ?, ?, ?, ?, ?, 'inherit', ?, ?)").bind(id, from, to, toKind, from, JSON.stringify(attrs), at, at);
    // Rows as 0023 left them: a heart on the thing remembering its item; the
    // same person twice on one item (before and after an edit repointed it);
    // a heart whose item is gone; a collection's own heart; a casting's heart.
    await env.DB.batch([
      row("01H1FAN0000000000000000001", fan.id, entity, "entity", { item_id: items[0]!, emoji: "🔥" }),
      row("01H1MAKEROLD00000000000001", maker.id, other, "entity", { item_id: items[1]! }),
      row("01H1MAKERNEW00000000000001", maker.id, entity, "entity", { item_id: items[1]!, emoji: "😮" }, later),
      row("01H1GONE000000000000000001", fan.id, other, "entity", { item_id: "01H1NOITEM0000000000000001" }),
      row("01H1COLLECTION000000000001", fan.id, lists[0]!, "entity", { item_id: lists[0]! }),
      row("01H1PART000000000000000001", fan.id, items[1]!, "relation", { item_id: items[1]!, part: "k1" }),
    ]);
    const migration = env.TEST_MIGRATIONS.find((m) => m.name.startsWith("0026"))!;
    const statements = migration.queries.flatMap((q) => q.split(/;\s*\n/)).map((q) => q.replace(/^(\s*--.*\n)*/, "").trim()).filter((q) => q && !/^ALTER TABLE/.test(q));
    expect(statements).toHaveLength(2);
    for (const q of statements) await env.DB.prepare(q).run();

    const after = await env.DB.prepare("SELECT id, from_id, to_id, to_kind, attrs FROM relation WHERE kind = 'like' AND id LIKE '01H1%' ORDER BY id").all<{ id: string; from_id: string; to_id: string; to_kind: string; attrs: string }>();
    expect(after.results.map((r) => [r.id, r.from_id, r.to_id, r.to_kind, JSON.parse(r.attrs)])).toEqual([
      // The collection's own heart: untouched.
      ["01H1COLLECTION000000000001", fan.id, lists[0]!, "entity", { item_id: lists[0]! }],
      // A heart re-keyed to its item, emoji kept.
      ["01H1FAN0000000000000000001", fan.id, items[0]!, "relation", { item_id: items[0]!, emoji: "🔥" }],
      // Its item gone: left in place for item 2.6 to report.
      ["01H1GONE000000000000000001", fan.id, other, "entity", { item_id: "01H1NOITEM0000000000000001" }],
      // Of two on one item, the newest is kept and re-keyed.
      ["01H1MAKERNEW00000000000001", maker.id, items[1]!, "relation", { item_id: items[1]!, emoji: "😮" }],
      // A casting's heart: untouched.
      ["01H1PART000000000000000001", fan.id, items[1]!, "relation", { item_id: items[1]!, part: "k1" }],
    ]);
    // They read back through the per-item count.
    expect(await firstItem(lists[0]!, fan.headers)).toMatchObject({ reactions: { counts: { "🔥": 1 }, total: 1, mine: "🔥" } });
    expect(await firstItem(lists[1]!, maker.headers)).toMatchObject({ reactions: { counts: { "😮": 1 }, total: 1, mine: "😮" } });
  });
});
