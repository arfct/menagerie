import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { LD_JSON } from "../src/entities/types";
import { likedThings } from "../src/marks/store";
import { call, makePerson, type Json } from "./helpers";

// Heart visibility (plans/62 item 1.5, #223), heart notices (decision 7a),
// and everyone's rank (decision 7b). A heart is seen and counted only where
// its collection is visible to the viewer, honors the hearter's "Only me",
// and "liked" is things only. The maker hears of a day's hearts in a
// collection as one line.

type P = Awaited<ReturnType<typeof makePerson>>;
const heart = (h: Record<string, string>, body: Json) => call("PUT", "/hearts", { headers: h, body });
const firstItem = async (list: string, h: Record<string, string>) => ((await call("GET", `/collections/${list}`, { headers: h })).json.items as Json[])[0]!;
async function friends(a: P, b: P) {
  await call("POST", `/people/${b.handle}/friend`, { headers: a.headers });
  await call("POST", `/people/${a.handle}/friend`, { headers: b.headers });
}
async function list(owner: P, title: string, visibility: "private" | "friends" | "public", entities: string[]) {
  const id = (await call("POST", "/collections", { headers: owner.headers, body: { title, visibility } })).json.id as string;
  const added = (await call("POST", `/collections/${id}/items`, { headers: owner.headers, body: { items: entities.map((entity_id) => ({ entity_id })) } })).json.added as Json[];
  return { id, items: added.map((a) => a.id as string) };
}
async function book(owner: P, name: string) {
  return (await call("POST", "/entities", { headers: owner.headers, body: { media_type: LD_JSON, subtype: "Book", body: JSON.stringify({ name }), title: name } })).json.id as string;
}

describe("heart visibility", () => {
  it("a heart in a private collection is not shown or counted to a friend who can't open it", async () => {
    const a = await makePerson("hearter");
    const b = await makePerson("pal");
    await friends(a, b);
    const thing = await book(a, "Tigana");
    const hidden = await list(a, "Secret", "private", [thing]);
    const open = await list(a, "Shelf", "friends", [thing]);
    await heart(a.headers, { collection: hidden.id, target: { item: hidden.items[0]! } });
    // B can't open the private one at all.
    expect((await call("GET", `/collections/${hidden.id}`, { headers: b.headers })).status).toBe(404);
    // On the thing's page, B sees no heart from A.
    const marks = (await call("GET", `/entities/${thing}/marks`, { headers: b.headers })).json;
    expect((marks.friends as Json[]).filter((f) => (f.kinds as string[]).includes("like"))).toEqual([]);
    // In the collection B can open, the count leaves it out.
    expect(await firstItem(open.id, b.headers)).toMatchObject({ likes: 0, liked: false, reactions: { total: 0 } });
    // A heart given where B can see it does show, on the page and in the count.
    await heart(a.headers, { collection: open.id, target: { item: open.items[0]! } });
    const seen = (await call("GET", `/entities/${thing}/marks`, { headers: b.headers })).json;
    expect((seen.friends as Json[]).map((f) => [(f.person as Json).id, f.kinds])).toEqual([[a.id, ["like"]]]);
    expect(await firstItem(open.id, b.headers)).toMatchObject({ likes: 1, liked: false });
  });

  it("honors Only me: a collection B can open shows no heart from A, and A still sees their own", async () => {
    const a = await makePerson("quiet");
    const b = await makePerson("pal");
    await friends(a, b);
    const owner = await makePerson("owner");
    const thing = await book(owner, "Piranesi");
    const shared = await list(owner, "Club", "public", [thing]);
    for (const p of [a, b]) await call("POST", `/collections/${shared.id}/grants`, { headers: owner.headers, body: { principal_kind: "person", principal_id: p.handle, role: "comment" } });
    await heart(a.headers, { collection: shared.id, target: { item: shared.items[0]! } });
    await heart(b.headers, { collection: shared.id, target: { item: shared.items[0]! }, emoji: "🔥" });
    expect(await firstItem(shared.id, owner.headers)).toMatchObject({ likes: 2 });
    expect((await call("PATCH", "/me", { headers: a.headers, body: { marks_visibility: "me" } })).status).toBe(200);
    // B, the owner, and a stranger reading the public page count only B's.
    expect(await firstItem(shared.id, b.headers)).toMatchObject({ likes: 1, reactions: { counts: { "🔥": 1 }, mine: "🔥" } });
    expect(await firstItem(shared.id, owner.headers)).toMatchObject({ likes: 1, reactions: { counts: { "🔥": 1 } } });
    expect(await firstItem(shared.id, {})).toMatchObject({ likes: 1 });
    // A still sees their own heart as theirs.
    expect(await firstItem(shared.id, a.headers)).toMatchObject({ liked: true, reactions: { mine: "♥" } });
    // And the heart is not among A's marks on B's view of the thing.
    const marks = (await call("GET", `/entities/${thing}/marks`, { headers: b.headers })).json;
    expect((marks.friends as Json[]).map((f) => (f.person as Json).id)).not.toContain(a.id);
  });

  it("liked is things only: never a comment, the collection, or a part", async () => {
    const a = await makePerson("liker");
    const b = await makePerson("pal");
    await friends(a, b);
    const thing = await book(a, "Tigana");
    const shelf = await list(a, "Shelf", "friends", [thing]);
    const comment = (await call("POST", "/comments", { headers: a.headers, body: { target_kind: "item", target_id: shelf.items[0]!, body: "Twice." } })).json.id as string;
    await heart(a.headers, { collection: shelf.id, target: { comment } });
    await heart(a.headers, { collection: shelf.id, target: { collection: shelf.id } });
    expect([...(await likedThings(env, a.id, a.id))]).toEqual([]);
    await heart(a.headers, { collection: shelf.id, target: { item: shelf.items[0]! } });
    expect([...(await likedThings(env, a.id, a.id))]).toEqual([thing]);
    expect([...(await likedThings(env, a.id, b.id))]).toEqual([thing]);
    // Someone who can't open the shelf sees nothing liked.
    const stranger = await makePerson("stranger");
    expect([...(await likedThings(env, a.id, stranger.id))]).toEqual([]);
    // Overlap reads the same: B, who likes it too, sees one thing with like on both sides.
    const theirs = await list(b, "Mine", "private", [thing]);
    await heart(b.headers, { collection: theirs.id, target: { item: theirs.items[0]! } });
    const overlap = (await call("GET", `/people/${a.handle}/overlap`, { headers: b.headers })).json.items as Json[];
    expect(overlap.map((o) => [(o.entity as Json).id, o.mine, o.theirs])).toEqual([[thing, ["like"], ["like"]]]);
  });
});

describe("heart notices", () => {
  it("are one bell line per collection per day, with the day's tally", async () => {
    const maker = await makePerson("maker");
    const fans = [await makePerson("fan"), await makePerson("fan"), await makePerson("fan")];
    const things = [await book(maker, "One"), await book(maker, "Two")];
    const dinner = await list(maker, "Dinner", "public", things);
    const lunch = await list(maker, "Lunch", "public", [things[0]!]);
    for (const c of [dinner.id, lunch.id]) for (const f of fans) await call("POST", `/collections/${c}/grants`, { headers: maker.headers, body: { principal_kind: "person", principal_id: f.handle, role: "comment" } });
    // Three people heart things in Dinner, one of them twice and once the collection; the maker hearts their own.
    for (const f of fans) await heart(f.headers, { collection: dinner.id, target: { item: dinner.items[0]! } });
    await heart(fans[0]!.headers, { collection: dinner.id, target: { item: dinner.items[1]! } });
    await heart(fans[0]!.headers, { collection: dinner.id, target: { collection: dinner.id } });
    await heart(maker.headers, { collection: dinner.id, target: { item: dinner.items[1]! } });
    await heart(fans[1]!.headers, { collection: lunch.id, target: { item: lunch.items[0]! } });

    const rows = await env.DB.prepare("SELECT count(*) AS n FROM notification n JOIN activity a ON a.seq = n.activity_seq WHERE n.person_id = ? AND a.verb = 'liked'").bind(maker.id).first<{ n: number }>();
    expect(rows?.n).toBe(2);
    const bell = (await call("GET", "/me/notifications?attention=true", { headers: maker.headers })).json.items as Json[];
    const lines = bell.filter((n) => (n.activity as Json).verb === "liked");
    expect(lines.map((n) => [((n.activity as Json).collection as Json).title, n.hearts, n.read])).toEqual([
      ["Lunch", { people: 1, hearts: 1 }, false],
      ["Dinner", { people: 3, hearts: 5 }, false],
    ]);
    // The rail's dot counts them.
    expect(((await call("GET", "/me/nav", { headers: maker.headers })).json.waiting as Json).inbox).toBe(2);
    // Read, then another heart in Dinner the same day: the same line, unread again and on top.
    await call("POST", "/me/notifications", { headers: maker.headers, body: {} });
    const late = await makePerson("late");
    await call("POST", `/collections/${dinner.id}/grants`, { headers: maker.headers, body: { principal_kind: "person", principal_id: late.handle, role: "comment" } });
    await heart(late.headers, { collection: dinner.id, target: { item: dinner.items[1]! } });
    const again = ((await call("GET", "/me/notifications?attention=true", { headers: maker.headers })).json.items as Json[]).filter((n) => (n.activity as Json).verb === "liked");
    expect(again.map((n) => [((n.activity as Json).collection as Json).title, n.hearts, n.read, ((n.activity as Json).actor as Json).id])).toEqual([
      ["Dinner", { people: 4, hearts: 6 }, false, late.id],
      ["Lunch", { people: 1, hearts: 1 }, true, fans[1]!.id],
    ]);
    // A heart on someone else's item in the collection tells them, not the owner twice.
    expect((await env.DB.prepare("SELECT count(*) AS n FROM notification n JOIN activity a ON a.seq = n.activity_seq WHERE n.person_id = ? AND a.verb = 'liked'").bind(fans[0]!.id).first<{ n: number }>())?.n).toBe(0);
  });
});

describe("everyone's rank", () => {
  it("is not offered on a collection that isn't shared: the owner's order answers", async () => {
    const a = await makePerson("ranker");
    const things = [await book(a, "A"), await book(a, "B")];
    const mine = await list(a, "Private", "private", things);
    const res = await call("GET", `/collections/${mine.id}?sort=rank_everyone`, { headers: a.headers });
    expect(res.status).toBe(200);
    expect(res.json.sort).toBe("rank_owner");
  });
});
