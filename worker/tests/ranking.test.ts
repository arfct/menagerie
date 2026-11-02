import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import migration from "../migrations/0020_rank_rows.sql?raw";
import { advance, boundsFor, nextStep, rankingOf, scoreIn, type Comparison } from "../src/ranking";
import { aggregate } from "../src/ranking/core";
import { getCollection } from "../src/collections/store";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Plan 54: rank as a sort with each person's placement in their own rows.
// Plan 07 step 10's exit test still holds within a tier: inserting into an
// n-item tier takes at most ceil(log2(n + 1)) comparisons.

const placeInput = (name: string) => ({ media_type: LD_JSON, subtype: "Place", body: JSON.stringify({ name, "@type": "Place" }), title: name });

async function place(headers: Record<string, string>, name: string) {
  const r = await call("POST", "/entities", { headers, body: placeInput(name) });
  return r.json.id as string;
}

async function collection(headers: Record<string, string>, names: string[], extra: Record<string, unknown> = {}) {
  const c = (await call("POST", "/collections", { headers, body: { title: `Coffee ${Math.random()}`, item_type: LD_JSON, item_subtype: "Place", ...extra } })).json as { id: string };
  const ids: string[] = [];
  for (const n of names) ids.push(await place(headers, n));
  await call("POST", `/collections/${c.id}/items`, { headers, body: { items: ids.map((id) => ({ entity_id: id })) } });
  return { id: c.id, ids };
}

/** Places one thing over the API by answering from a hidden true order; returns comparisons used. */
async function insert(headers: Record<string, string>, collectionId: string, entityId: string, rankOf: (id: string) => number, tier = "liked"): Promise<number> {
  let step = (await call("GET", `/collections/${collectionId}/ranking/next?entity_id=${entityId}`, { headers })).json;
  if (step.ask === "tier") step = (await call("POST", `/collections/${collectionId}/ranking/tier`, { headers, body: { entity_id: entityId, tier } })).json;
  let n = 0;
  while (!step.done) {
    const against = (step.against as Json).id as string;
    const iWin = rankOf(entityId) < rankOf(against);
    const res = await call("POST", `/collections/${collectionId}/ranking/compare`, { headers, body: iWin ? { winner: entityId, loser: against } : { winner: against, loser: entityId } });
    expect(res.status).toBe(200);
    step = res.json;
    if (++n > 20) throw new Error("did not converge");
  }
  return n;
}

const titles = async (headers: Record<string, string>, id: string, sort: string, ranker?: string) =>
  ((await call("GET", `/collections/${id}?sort=${sort}${ranker ? `&ranker=${ranker}` : ""}`, { headers })).json.items as Json[]).map((i) => [(i.entity as Json).title, i.score]);

describe("ranking", () => {
  it("places 64 things within ceil(log2(n + 1)) questions each and leaves hand order alone", async () => {
    const a = await makePerson("ranker");
    const names = Array.from({ length: 64 }, (_, i) => `Cafe ${String(i).padStart(2, "0")}`);
    const c = await collection(a.headers, names, { rank_tier: "liked" });
    const truth = [...c.ids].sort(() => Math.random() - 0.5);
    const rankOf = (id: string) => truth.indexOf(id);
    const row = (await getCollection(env, c.id))!;
    const answer = async (entityId: string): Promise<number> => {
      let n = 0;
      for (;;) {
        const step = await advance(env, row, a.id, entityId);
        if ("ask" in step) throw new Error("asked a tier the collection implies");
        if (step.done) return n;
        const against = step.against!;
        const [winner, loser] = rankOf(entityId) < rankOf(against) ? [entityId, against] : [against, entityId];
        await env.DB.prepare("INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, attrs, visibility, created_at, updated_at) VALUES (?, 'beats', ?, ?, 'entity', ?, ?, 'me', ?, ?)")
          .bind(crypto.randomUUID(), winner, loser, a.id, JSON.stringify({ collection_id: c.id, at: new Date(Date.now() + n).toISOString() }), new Date().toISOString(), new Date().toISOString())
          .run();
        if (++n > 20) throw new Error("did not converge");
      }
    };
    // The first 60 through the module, the last 4 (the deepest) through the API.
    for (const [k, id] of c.ids.entries()) {
      const n = k < 60 ? await answer(id) : await insert(a.headers, c.id, id, rankOf);
      expect(n, `item ${k}`).toBeLessThanOrEqual(Math.ceil(Math.log2(k + 1)));
    }
    const ranked = await call("GET", `/collections/${c.id}?sort=rank_mine`, { headers: a.headers });
    const items = ranked.json.items as Json[];
    expect(items.map((i) => (i.entity as Json).id)).toEqual(truth);
    expect(items[0]!.score).toBe(scoreIn("liked", 0, 64));
    expect(items[63]!.score).toBe(6.7);
    expect(items[0]!.my_score).toBe(items[0]!.score);
    const hand = await call("GET", `/collections/${c.id}?sort=position`, { headers: a.headers });
    expect((hand.json.items as Json[]).map((i) => (i.entity as Json).title)).toEqual(names);
  }, 60_000);

  it("asks the tier first unless the collection implies one, and scores within the tier's band", async () => {
    const a = await makePerson("tiers");
    const c = await collection(a.headers, ["Great", "Good", "Meh", "Bad"]);
    const first = await call("GET", `/collections/${c.id}/ranking/next?entity_id=${c.ids[0]}`, { headers: a.headers });
    expect(first.json).toEqual({ done: false, ask: "tier" });
    const tierOf = ["liked", "liked", "fine", "disliked"];
    for (const [i, id] of c.ids.entries()) await insert(a.headers, c.id, id, (x) => c.ids.indexOf(x), tierOf[i]);
    const got = await titles(a.headers, c.id, "rank_mine");
    expect(got.map(([t]) => t)).toEqual(["Great", "Good", "Meh", "Bad"]);
    const [great, good, meh, bad] = got.map(([, s]) => s as number);
    expect(great).toBeGreaterThan(good!);
    expect(good).toBeGreaterThanOrEqual(6.7);
    expect(meh).toBe(scoreIn("fine", 0, 1));
    expect(bad).toBe(scoreIn("disliked", 0, 1));
    expect(bad).toBeLessThanOrEqual(3.3);
    // Only Great and Good were compared: a thing is only asked about within its tier.
    const r = await rankingOf(env, c.id, a.id);
    expect(r.answers).toHaveLength(1);
  });

  it("too close places the thing right after the other, and undo takes back the last answer", async () => {
    const a = await makePerson("close");
    const c = await collection(a.headers, ["A", "B", "C"], { rank_tier: "liked" });
    await insert(a.headers, c.id, c.ids[0]!, () => 0);
    await insert(a.headers, c.id, c.ids[2]!, (x) => (x === c.ids[0] ? 0 : 1));
    const step = (await call("GET", `/collections/${c.id}/ranking/next?entity_id=${c.ids[1]}`, { headers: a.headers })).json;
    const against = (step.against as Json).id as string;
    const tied = await call("POST", `/collections/${c.id}/ranking/compare`, { headers: a.headers, body: { winner: c.ids[1], loser: against, tie: true } });
    expect(tied.json.done).toBe(true);
    const order = (await titles(a.headers, c.id, "rank_mine")).map(([t]) => t);
    expect(order.indexOf("B")).toBe(order.indexOf(against === c.ids[0] ? "A" : "C") + 1);
    const undone = await call("DELETE", `/collections/${c.id}/ranking/last`, { headers: a.headers });
    expect(undone.status).toBe(200);
    const again = (await call("GET", `/collections/${c.id}/ranking/next?entity_id=${c.ids[1]}`, { headers: a.headers })).json;
    expect(again.done).toBe(false);
    expect((await titles(a.headers, c.id, "rank_mine")).map(([, s]) => s)).toContain(null);
  });

  it("rerank takes a thing out of the viewer's ranking and forgets their answers about it", async () => {
    const a = await makePerson("rerank");
    const b = await makePerson("other");
    const c = await collection(a.headers, ["A", "B", "C"], { rank_tier: "liked" });
    await call("POST", `/collections/${c.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.id, role: "comment" } });
    for (const id of c.ids) await insert(a.headers, c.id, id, (x) => c.ids.indexOf(x));
    for (const id of c.ids) await insert(b.headers, c.id, id, (x) => c.ids.indexOf(x));
    expect((await call("DELETE", `/collections/${c.id}/ranking/items/${c.ids[1]}`, { headers: a.headers })).status).toBe(204);
    const mine = await rankingOf(env, c.id, a.id);
    expect(mine.tiers.liked.map((x) => x.entity)).toEqual([c.ids[0], c.ids[2]]);
    expect(mine.answers.some((x) => x.winner === c.ids[1] || x.loser === c.ids[1])).toBe(false);
    // Asked again, not placed from the old answers; the other person's ranking is untouched.
    expect((await call("GET", `/collections/${c.id}/ranking/next?entity_id=${c.ids[1]}`, { headers: a.headers })).json.done).toBe(false);
    expect((await rankingOf(env, c.id, b.id)).tiers.liked).toHaveLength(3);
  });

  it("an admin sets an item as the thumbnail", async () => {
    const a = await makePerson("thumb");
    const c = await collection(a.headers, ["A", "B"]);
    const items = (await call("GET", `/collections/${c.id}`, { headers: a.headers })).json.items as Json[];
    const set = await call("PATCH", `/collections/${c.id}/items/${items[1]!.id}`, { headers: a.headers, body: { cover: true } });
    expect(set.status).toBe(200);
    expect((await call("GET", `/collections/${c.id}`, { headers: a.headers })).json.cover_item_id).toBe(items[1]!.id);
  });

  it("re-comparing two placed things moves the winner above the loser", async () => {
    const a = await makePerson("recompare");
    const c = await collection(a.headers, ["A", "B", "C"], { rank_tier: "liked" });
    for (const id of c.ids) await insert(a.headers, c.id, id, (x) => c.ids.indexOf(x));
    const order = async () => (await titles(a.headers, c.id, "rank_mine")).map(([t]) => t);
    expect(await order()).toEqual(["A", "B", "C"]);
    const re = await call("POST", `/collections/${c.id}/ranking/compare`, { headers: a.headers, body: { winner: c.ids[2], loser: c.ids[0] } });
    expect(re.json).toEqual({ done: true });
    expect(await order()).toEqual(["C", "A", "B"]);
  });

  it("each person ranks for themselves; the sort reads mine, the owner's, someone's, or everyone's", async () => {
    const ada = await makePerson("ada");
    const bob = await makePerson("bob");
    const eve = await makePerson("eve");
    const c = await collection(ada.headers, ["A", "B", "C"], { rank_tier: "liked" });
    await call("POST", `/collections/${c.id}/grants`, { headers: ada.headers, body: { principal_kind: "person", principal_id: bob.id, role: "comment" } });
    await call("POST", `/collections/${c.id}/grants`, { headers: ada.headers, body: { principal_kind: "person", principal_id: eve.id, role: "view" } });
    for (const id of c.ids) await insert(ada.headers, c.id, id, (x) => c.ids.indexOf(x));
    const bobs = [c.ids[1]!, c.ids[2]!, c.ids[0]!];
    for (const id of c.ids) await insert(bob.headers, c.id, id, (x) => bobs.indexOf(x));
    expect((await call("GET", `/collections/${c.id}/ranking/next?entity_id=${c.ids[0]}`, { headers: eve.headers })).status).toBe(403);
    const t = async (h: Record<string, string>, sort: string, ranker?: string) => (await titles(h, c.id, sort, ranker)).map(([x]) => x);
    expect(await t(ada.headers, "rank_mine")).toEqual(["A", "B", "C"]);
    expect(await t(bob.headers, "rank_mine")).toEqual(["B", "C", "A"]);
    expect(await t(bob.headers, "rank_owner")).toEqual(["A", "B", "C"]);
    expect(await t(eve.headers, "rank", bob.handle)).toEqual(["B", "C", "A"]);
    // Everyone's: each score is the shrunk mean, so B (second and first) passes A (first and last).
    const all = await call("GET", `/collections/${c.id}?sort=rank_everyone`, { headers: eve.headers });
    const items = all.json.items as Json[];
    expect(items.map((i) => (i.entity as Json).title)).toEqual(["B", "A", "C"]);
    const want = aggregate([new Map(c.ids.map((id, i) => [id, scoreIn("liked", i, 3)])), new Map(bobs.map((id, i) => [id, scoreIn("liked", i, 3)]))]);
    expect(items[0]!.score).toBe(Math.round(want.get(c.ids[1]!)!.score * 10) / 10);
    expect(items[0]!.ranked_by).toBe(2);
    expect((all.json.rankers as Json[]).map((p) => p.handle).sort()).toEqual([ada.handle, bob.handle].sort());
  });

  it("a collection made ranked opens in the owner's rank; the old kind turns into a list", async () => {
    const a = await makePerson("legacy");
    const made = await call("POST", "/collections", { headers: a.headers, body: { title: "Old style", kind: "ranked", item_type: LD_JSON } });
    expect(made.json).toMatchObject({ kind: "list", default_sort: "rank_owner" });
    // A collection as the old kind left it: placed members with positions, one unplaced.
    const c = await collection(a.headers, ["X", "Y", "Z"]);
    await env.DB.batch([
      env.DB.prepare("UPDATE entity SET subtype = 'ranked', body = json_set(body, '$.default_view', 'ranked') WHERE id = ?").bind(c.id),
      env.DB.prepare("UPDATE relation SET position = CASE to_id WHEN ? THEN 2 WHEN ? THEN 1 ELSE NULL END WHERE kind = 'member' AND from_id = ?").bind(c.ids[0], c.ids[1], c.id),
    ]);
    const stmts = migration.replace(/--.*$/gm, "").split(";").map((x) => x.trim()).filter((x) => x && !x.startsWith("CREATE"));
    expect(stmts).toHaveLength(3);
    for (const stmt of stmts) await env.DB.prepare(stmt).run();
    const got = (await call("GET", `/collections/${c.id}`, { headers: a.headers })).json;
    expect(got).toMatchObject({ kind: "list", default_sort: "rank_owner", rank_tier: "liked", default_view: null, sort: "rank_owner" });
    expect((got.items as Json[]).map((i) => (i.entity as Json).title)).toEqual(["Y", "X", "Z"]);
    const hand = (await call("GET", `/collections/${c.id}?sort=position`, { headers: a.headers })).json.items as Json[];
    expect(hand.map((i) => (i.entity as Json).title)).toEqual(["Y", "X", "Z"]);
  });

  it("follows answers transitively through unplaced things", () => {
    const ranked = ["r0", "r1", "r2", "r3"];
    const at = (n: number) => `2026-11-01T00:00:0${n}Z`;
    const answers: Comparison[] = [{ winner: "x", loser: "y", at: at(1) }, { winner: "y", loser: "r1", at: at(2) }, { winner: "r2", loser: "y", at: at(3) }];
    // x beat y, and y beat r1: x belongs above r1 without being asked about it.
    expect(boundsFor(ranked, answers, "x")).toEqual({ lo: 0, hi: 1 });
    // y's own answers contradict the order (above r1, below r2): only the direct ones count, nearest trusted.
    expect(boundsFor(ranked, answers, "y")).toEqual({ lo: 3, hi: 3 });
    expect(boundsFor(ranked, [{ winner: "w", loser: "z", at: at(1) }, { winner: "r2", loser: "w", at: at(2) }], "z")).toEqual({ lo: 3, hi: 4 });
    // A later answer about the same pair replaces the earlier one.
    expect(boundsFor(ranked, [{ winner: "x", loser: "r2", at: at(1) }, { winner: "r2", loser: "x", at: at(2) }], "x")).toEqual({ lo: 3, hi: 4 });
    // A thing placed in another tier isn't walked through.
    expect(boundsFor(ranked, [{ winner: "x", loser: "o", at: at(1) }, { winner: "o", loser: "r1", at: at(2) }], "x", new Set(["o"]))).toEqual({ lo: 0, hi: 4 });
  });

  it("varies the item an insertion opens with, within the binary-search bound", () => {
    const ranked = ["r0", "r1", "r2", "r3", "r4"];
    const seen = new Set<string>();
    for (const r of [0, 0.3, 0.6, 0.99]) {
      const step = nextStep(ranked, { lo: 0, hi: 5 }, () => r);
      expect(step.remaining).toBe(3);
      seen.add(step.against!);
    }
    // Six slots in three questions: any of r1 to r3 leaves at most four slots on either side.
    expect([...seen].sort()).toEqual(["r1", "r2", "r3"]);
  });

  it("scores spread over the tier's band and everyone's is the shrunk mean", () => {
    // Alone in its tier, a thing sits at the band's middle; the first of many near its top, the last near its bottom.
    expect(scoreIn("liked", 0, 1)).toBeCloseTo(8.35, 0);
    expect(scoreIn("fine", 0, 1)).toBe(5);
    expect(scoreIn("disliked", 0, 1)).toBeCloseTo(1.65, 0);
    expect(scoreIn("liked", 0, 100)).toBe(10);
    expect(scoreIn("liked", 99, 100)).toBe(6.7);
    const got = aggregate([new Map([["a", 10], ["b", 6]]), new Map([["b", 6]])]);
    // m = (10 + 6 + 6) / 3; a: (2m + 10) / 3; b: (2m + 12) / 4.
    const m = 22 / 3;
    expect(got.get("a")!.score).toBeCloseTo((2 * m + 10) / 3);
    expect(got.get("b")).toEqual({ score: (2 * m + 12) / 4, count: 2 });
  });
});
