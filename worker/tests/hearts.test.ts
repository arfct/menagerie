import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { partKey } from "@menagerie/spec/catalog";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Hearts (plans/61): one heart for an item, a casting in a Recast, a
// comment, or a collection, given in a collection; the heart by default and
// any one emoji in its place; counts per item; the old routes as aliases.

async function setup() {
  const a = await makePerson("maker");
  const b = await makePerson("friend", "read write:collections write:social");
  const c = await makePerson("other", "read write:collections write:social");
  const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Shelf" } })).json.id as string;
  const e = await call("POST", "/entities", { headers: a.headers, body: { media_type: LD_JSON, subtype: "Book", body: JSON.stringify({ name: "Tigana" }), title: "Tigana" } });
  const item = ((await call("POST", `/collections/${list}/items`, { headers: a.headers, body: { items: [{ entity_id: e.json.id }] } })).json.added as Json[])[0]!.id as string;
  for (const p of [b, c]) await call("POST", `/collections/${list}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: p.handle, role: "comment" } });
  return { a, b, c, list, item, entity: e.json.id as string };
}

const person = (name: string) => ({ "@type": "Person", name });
const role = (characterName: string, original: string, actor?: string) => ({ "@type": "Recast", characterName, originalActor: person(original), ...(actor ? { actor: person(actor) } : {}) });
const recast = (roles: unknown[]) => JSON.stringify({ "@context": "https://types.artifact.com/context.jsonld", "@type": "DreamCast", name: "The Maltese Falcon, recast", about: { "@type": "Movie", name: "The Maltese Falcon" }, roles });
const SAM = role("Sam Spade", "Humphrey Bogart", "Oscar Isaac");
const BRIGID = role("Brigid O'Shaughnessy", "Mary Astor", "Rebecca Ferguson");
const JACOBI = role("Captain Jacobi", "Walter Huston", "Willem Dafoe");
const CAIRO = role("Joel Cairo", "Peter Lorre");
const keyOf = (r: { characterName: string; actor?: { name: string } }) => partKey([r.characterName, r.actor?.name ?? ""]);

const heart = (h: Record<string, string>, body: Json) => call("PUT", "/hearts", { headers: h, body });
const unheart = (h: Record<string, string>, body: Json) => call("DELETE", "/hearts", { headers: h, body });
const itemsOf = async (list: string, h: Record<string, string>) => (await call("GET", `/collections/${list}`, { headers: h })).json.items as Json[];

describe("hearts", () => {
  it("hearts an item, switches the emoji in place, and takes it back", async () => {
    const { a, b, c, list, item } = await setup();
    const one = await heart(b.headers, { collection: list, target: { item } });
    expect(one.status).toBe(200);
    expect(one.json).toEqual({ counts: { "♥": 1 }, total: 1, mine: "♥" });
    // A second emoji replaces the first: still one reaction from b.
    expect((await heart(b.headers, { collection: list, target: { item }, emoji: "🔥" })).json).toEqual({ counts: { "🔥": 1 }, total: 1, mine: "🔥" });
    // The maker may heart their own.
    expect((await heart(a.headers, { collection: list, target: { item } })).json).toMatchObject({ counts: { "🔥": 1, "♥": 1 }, total: 2, mine: "♥" });
    await heart(c.headers, { collection: list, target: { item }, emoji: "🔥" });
    const [read] = await itemsOf(list, b.headers);
    expect(read).toMatchObject({ reactions: { counts: { "🔥": 2, "♥": 1 }, total: 3, mine: "🔥" }, likes: 3, liked: true });
    // Every reaction is the like mark (decision 16).
    expect((await call("GET", `/entities/${read!.entity && (read!.entity as Json).id}/marks`, { headers: b.headers })).json).toMatchObject({ like: { item_id: item, emoji: "🔥" } });
    expect((await unheart(b.headers, { collection: list, target: { item } })).json).toEqual({ counts: { "🔥": 1, "♥": 1 }, total: 2, mine: null });
    // One emoji only, any emoji: a word, two emoji, or text is refused.
    for (const bad of ["fire", "🔥🔥", "a", "👍🏽👍🏽"]) expect((await heart(b.headers, { collection: list, target: { item }, emoji: bad })).status).toBe(400);
    // A flag, a keycap, and a family are one grapheme each.
    for (const ok of ["🇯🇵", "1️⃣", "👍🏽"]) expect((await heart(b.headers, { collection: list, target: { item }, emoji: ok })).json.mine).toBe(ok);
    // A new heart is logged on the collection with its emoji and tells the maker; the maker's own tells no one.
    const activity = (await call("GET", `/collections/${list}/activity`, { headers: a.headers })).json.items as Json[];
    expect(activity.filter((x) => x.verb === "liked").map((x) => (x.attrs as Json).emoji ?? "♥").sort()).toEqual(["♥", "♥", "🔥", "🇯🇵"].sort());
  });

  it("counts per item: the same thing in another collection has its own hearts", async () => {
    const { a, b, list, item, entity } = await setup();
    const other = (await call("POST", "/collections", { headers: a.headers, body: { title: "Other" } })).json.id as string;
    await call("POST", `/collections/${other}/items`, { headers: a.headers, body: { items: [{ entity_id: entity }] } });
    await heart(b.headers, { collection: list, target: { item } });
    await heart(a.headers, { collection: list, target: { item } });
    expect((await itemsOf(list, a.headers))[0]).toMatchObject({ reactions: { total: 2 } });
    expect((await itemsOf(other, a.headers))[0]).toMatchObject({ reactions: { total: 0, mine: null }, likes: 0, liked: false });
    // An item in a different collection than the one named is not found.
    expect((await heart(b.headers, { collection: other, target: { item } })).status).toBe(404);
  });

  it("hearts each casting in a Recast; reordering keeps them, a new actor ends one, another collection has none", async () => {
    const { a, b } = await setup();
    const list = (await call("POST", "/collections", { headers: a.headers, body: { title: "Recasts" } })).json.id as string;
    await call("POST", `/collections/${list}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "comment" } });
    const added = await call("POST", `/collections/${list}/items`, { headers: a.headers, body: { items: [{ entity: { media_type: LD_JSON, subtype: "DreamCast", body: recast([SAM, BRIGID, CAIRO, JACOBI]) } }] } });
    const item = (added.json.added as Json[])[0]!.id as string;
    // b hearts two castings, a (the maker) a third; a role with no recast actor has no heart.
    expect((await heart(b.headers, { collection: list, target: { item }, part: keyOf(SAM) })).json).toEqual({ counts: { "♥": 1 }, total: 1, mine: "♥" });
    await heart(b.headers, { collection: list, target: { item }, part: keyOf(BRIGID), emoji: "🔥" });
    await heart(a.headers, { collection: list, target: { item }, part: keyOf(JACOBI) });
    expect((await heart(b.headers, { collection: list, target: { item }, part: keyOf(CAIRO) })).status).toBe(404);
    let [read] = await itemsOf(list, b.headers);
    expect(read!.parts).toEqual({
      [keyOf(SAM)]: { counts: { "♥": 1 }, total: 1, mine: "♥" },
      [keyOf(BRIGID)]: { counts: { "🔥": 1 }, total: 1, mine: "🔥" },
      [keyOf(JACOBI)]: { counts: { "♥": 1 }, total: 1, mine: null },
    });
    // Castings' hearts are not the item's.
    expect(read!.reactions).toEqual({ counts: {}, total: 0, mine: null });

    // Reordering the roles keeps all three.
    const reordered = await call("PUT", `/collections/${list}/items/${item}/entity`, { headers: a.headers, body: { entity: { media_type: LD_JSON, subtype: "DreamCast", body: recast([JACOBI, CAIRO, BRIGID, SAM]) } } });
    expect(reordered.status).toBe(200);
    [read] = await itemsOf(list, b.headers);
    expect(Object.keys(read!.parts as Json).sort()).toEqual([keyOf(SAM), keyOf(BRIGID), keyOf(JACOBI)].sort());

    // A new actor for Sam ends that casting's hearts; the others stay.
    const newSam = role("Sam Spade", "Humphrey Bogart", "Pedro Pascal");
    await call("PUT", `/collections/${list}/items/${item}/entity`, { headers: a.headers, body: { entity: { media_type: LD_JSON, subtype: "DreamCast", body: recast([JACOBI, CAIRO, BRIGID, newSam]) } } });
    [read] = await itemsOf(list, b.headers);
    expect(Object.keys(read!.parts as Json).sort()).toEqual([keyOf(BRIGID), keyOf(JACOBI)].sort());
    expect((await heart(b.headers, { collection: list, target: { item }, part: keyOf(SAM) })).status).toBe(404);
    expect((await heart(b.headers, { collection: list, target: { item }, part: keyOf(newSam) })).status).toBe(200);

    // The same Recast in a second collection shows none of them.
    const entityId = (read!.entity as Json).id as string;
    const other = (await call("POST", "/collections", { headers: a.headers, body: { title: "Elsewhere" } })).json.id as string;
    await call("POST", `/collections/${other}/items`, { headers: a.headers, body: { items: [{ entity_id: entityId }] } });
    expect((await itemsOf(other, a.headers))[0]!.parts).toEqual({});
    // Taking a casting's heart back.
    expect((await unheart(b.headers, { collection: list, target: { item }, part: keyOf(BRIGID) })).json).toEqual({ counts: {}, total: 0, mine: null });
  });

  it("hearts comments and the collection itself, and answers them in the reads", async () => {
    const { a, b, c, list, item } = await setup();
    const comment = (await call("POST", "/comments", { headers: b.headers, body: { target_kind: "item", target_id: item, body: "Read it twice." } })).json.id as string;
    await heart(a.headers, { collection: list, target: { comment }, emoji: "😂" });
    await heart(b.headers, { collection: list, target: { comment } });
    const thread = ((await call("GET", `/collections/${list}/comments?item_id=${item}`, { headers: a.headers })).json.items as Record<string, Json[]>)[item]!;
    expect(thread[0]).toMatchObject({ reactions: { counts: { "😂": 1, "♥": 1 }, total: 2, mine: "😂" }, likes: 2, liked: true });
    // The collection: anyone who can view it may heart it; makers too.
    const viewer = await makePerson("viewer", "read write:social");
    await call("POST", `/collections/${list}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: viewer.handle, role: "view" } });
    expect((await heart(viewer.headers, { collection: list, target: { collection: list } })).status).toBe(200);
    expect((await heart(viewer.headers, { collection: list, target: { item } })).status).toBe(403);
    await heart(a.headers, { collection: list, target: { collection: list }, emoji: "👏" });
    expect((await call("GET", `/collections/${list}`, { headers: c.headers })).json.reactions).toEqual({ counts: { "♥": 1, "👏": 1 }, total: 2, mine: null });
    // The owner hears of the viewer's heart, not of their own.
    const bell = await env.DB.prepare("SELECT count(*) AS n FROM notification n JOIN activity x ON x.seq = n.activity_seq WHERE n.person_id = ? AND x.verb = 'liked' AND x.target_id = ?").bind(a.id, list).first<{ n: number }>();
    expect(bell?.n).toBe(1);
    // A target in some other collection, or none named, is refused.
    expect((await heart(b.headers, { collection: list, target: {} })).status).toBe(400);
    // Deleting the comment takes its hearts.
    await call("DELETE", `/comments/${comment}`, { headers: b.headers });
    expect((await env.DB.prepare("SELECT count(*) AS n FROM relation WHERE kind = 'like' AND to_id = ?").bind(comment).first<{ n: number }>())?.n).toBe(0);
  });

  it("keeps like_item, like_comment, and react as aliases on the same rows", async () => {
    const { a, b, list, item } = await setup();
    expect((await call("PUT", `/collections/${list}/items/${item}/like`, { headers: b.headers })).status).toBe(204);
    expect((await call("PUT", "/reactions", { headers: a.headers, body: { item_id: item, emoji: "🔥" } })).status).toBe(204);
    expect((await itemsOf(list, b.headers))[0]).toMatchObject({ reactions: { counts: { "♥": 1, "🔥": 1 }, total: 2, mine: "♥" } });
    // The old fixed reaction is the heart; null takes it back.
    await call("PUT", "/reactions", { headers: a.headers, body: { item_id: item, emoji: "like" } });
    expect((await itemsOf(list, a.headers))[0]).toMatchObject({ reactions: { counts: { "♥": 2 }, mine: "♥" } });
    await call("PUT", "/reactions", { headers: a.headers, body: { item_id: item, emoji: null } });
    expect((await itemsOf(list, a.headers))[0]).toMatchObject({ reactions: { total: 1, mine: null } });
    // A comment's like through the old route reads through /hearts' rows.
    const comment = (await call("POST", "/comments", { headers: a.headers, body: { target_kind: "item", target_id: item, body: "Yes." } })).json.id as string;
    expect((await call("PUT", `/comments/${comment}/like`, { headers: b.headers })).status).toBe(204);
    expect((await heart(a.headers, { collection: list, target: { comment } })).json).toEqual({ counts: { "♥": 2 }, total: 2, mine: "♥" });
    expect((await call("DELETE", `/comments/${comment}/like`, { headers: b.headers })).status).toBe(204);
    expect((await unheart(a.headers, { collection: list, target: { comment } })).json).toEqual({ counts: {}, total: 0, mine: null });
    // setMarks no longer takes a like.
    const entity = ((await itemsOf(list, a.headers))[0]!.entity as Json).id as string;
    expect((await call("PUT", `/entities/${entity}/marks`, { headers: a.headers, body: { like: true } })).status).toBe(400);
  });

  it("moves reactions to likes and drops likes given from nowhere (migration 0023)", async () => {
    const { a, b, list, item, entity } = await setup();
    const comment = (await call("POST", "/comments", { headers: b.headers, body: { target_kind: "item", target_id: item, body: "Old." } })).json.id as string;
    const now = new Date().toISOString();
    const row = (id: string, kind: string, from: string, to: string | null, toKind: string, author: string, attrs: Json) =>
      env.DB.prepare("INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, attrs, visibility, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'inherit', ?, ?)").bind(id, kind, from, to, toKind, author, JSON.stringify(attrs), now, now);
    // Rows as they were before plan 61: a like with no item, comment reactions, item reactions (one a duplicate of a like), and one with nothing left to point at.
    await env.DB.batch([
      env.DB.prepare("DROP INDEX relation_mark_unique"),
      row("01H0LIKENOITEM000000000001", "like", a.id, entity, "entity", a.id, { item_id: null }),
      row("01H0LIKEITEM00000000000001", "like", b.id, entity, "entity", b.id, { item_id: item }),
      row("01H0REACTCOMMENT0000000001", "reaction", comment, null, "relation", a.id, { emoji: "like" }),
      row("01H0REACTCOMMENT0000000002", "reaction", comment, null, "relation", b.id, { emoji: "🔥" }),
      row("01H0REACTITEM0000000000001", "reaction", item, null, "relation", b.id, { emoji: "😂" }),
      row("01H0REACTITEM0000000000002", "reaction", item, null, "relation", a.id, { emoji: "😮" }),
      row("01H0REACTGONE0000000000001", "reaction", "01H0GONE000000000000000001", null, "relation", a.id, { emoji: "like" }),
    ]);
    const migration = env.TEST_MIGRATIONS.find((m) => m.name.startsWith("0023"))!;
    const statements = migration.queries.flatMap((q) => q.split(/;\s*\n/)).map((q) => q.replace(/^(\s*--.*\n)*/, "").trim()).filter((q) => q && !/relation_like_target/.test(q));
    for (const q of statements) await env.DB.prepare(q).run();

    const likes = await env.DB.prepare("SELECT id, from_id, to_id, to_kind, attrs FROM relation WHERE kind IN ('like', 'reaction') AND id LIKE '01H0%' ORDER BY id").all<{ id: string; from_id: string; to_id: string; to_kind: string; attrs: string }>();
    expect(likes.results.map((r) => [r.id, r.from_id, r.to_id, r.to_kind, JSON.parse(r.attrs)])).toEqual([
      ["01H0LIKEITEM00000000000001", b.id, entity, "entity", { item_id: item }],
      ["01H0REACTCOMMENT0000000001", a.id, comment, "relation", {}],
      ["01H0REACTCOMMENT0000000002", b.id, comment, "relation", { emoji: "🔥" }],
      ["01H0REACTITEM0000000000002", a.id, entity, "entity", { item_id: item, emoji: "😮" }],
    ]);
    // They read back through the one count.
    expect((await itemsOf(list, a.headers))[0]).toMatchObject({ reactions: { counts: { "♥": 1, "😮": 1 }, total: 2, mine: "😮" } });
    const thread = ((await call("GET", `/collections/${list}/comments?item_id=${item}`, { headers: a.headers })).json.items as Record<string, Json[]>)[item]!;
    expect(thread[0]).toMatchObject({ reactions: { counts: { "♥": 1, "🔥": 1 }, total: 2, mine: "♥" } });
  });

  it("names who made a Recast on the item, even when someone else added it; a shared record has no maker", async () => {
    const { a, b, list } = await setup();
    const added = await call("POST", `/collections/${list}/items`, { headers: a.headers, body: { items: [{ entity: { media_type: LD_JSON, subtype: "DreamCast", body: recast([SAM]) } }] } });
    const entity = ((added.json.added as Json[])[0]!.entity as Json).id as string;
    const mine = await itemsOf(list, a.headers);
    expect(mine.find((i) => (i.entity as Json).subtype === "DreamCast")!.made_by).toMatchObject({ handle: a.handle });
    expect(mine.find((i) => (i.entity as Json).subtype === "Book")!.made_by).toBeNull();
    const theirs = (await call("POST", "/collections", { headers: b.headers, body: { title: "Mine" } })).json.id as string;
    const again = await call("POST", `/collections/${theirs}/items`, { headers: b.headers, body: { items: [{ entity_id: entity }] } });
    expect(again.status).toBeLessThan(300);
    const item = (await itemsOf(theirs, b.headers))[0]!;
    expect(item.added_by).toMatchObject({ handle: b.handle });
    expect(item.made_by).toMatchObject({ handle: a.handle });
  });

  it("is the heart and unheart MCP tools", async () => {
    const { tools } = await import("../src/mcp/tools");
    const h = tools.find((t) => t.name === "heart")!;
    expect(h).toMatchObject({ operationId: "heart", scope: "write:social" });
    expect(Object.keys(h.inputSchema.properties).sort()).toEqual(["collection", "emoji", "part", "target"]);
    expect(tools.find((t) => t.name === "unheart")).toMatchObject({ operationId: "unheart" });
  });
});
