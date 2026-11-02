import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import type { Viewer } from "../src/auth/viewer";
import { advance, boundsFor, nextStep, rankedMembers, recomputeOrder, recordComparison, scoreFor, type Comparison } from "../src/ranking";
import type { RelationRow } from "../src/collections/store";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Step 10's exit tests: inserting into an n-item list takes at most
// ceil(log2(n + 1)) comparisons, and recomputing the order from the raw
// answers equals the stored order.

const placeInput = (name: string) => ({ media_type: LD_JSON, subtype: "Place", body: JSON.stringify({ name, "@type": "Place" }), title: name });

async function place(headers: Record<string, string>, name: string) {
  const r = await call("POST", "/entities", { headers, body: placeInput(name) });
  return r.json.id as string;
}

/** Inserts entity into the ranked collection by answering with a hidden true order. Returns comparisons used. */
async function insert(headers: Record<string, string>, collectionId: string, entityId: string, rankOf: (id: string) => number): Promise<number> {
  let step = (await call("GET", `/collections/${collectionId}/ranking/next?entity_id=${entityId}`, { headers })).json;
  let n = 0;
  while (!step.done) {
    const against = (step.against as Json).id as string;
    const iWin = rankOf(entityId) < rankOf(against);
    const res = await call("POST", `/collections/${collectionId}/ranking/compare`, { headers, body: iWin ? { winner: entityId, loser: against } : { winner: against, loser: entityId } });
    expect(res.status).toBe(200);
    step = res.json;
    n++;
    if (n > 20) throw new Error("did not converge");
  }
  return n;
}

/** The same insertion through the ranking module, without the API around it. Returns comparisons used. */
async function insertDirect(viewer: Viewer, collectionId: string, entityId: string, rankOf: (id: string) => number): Promise<number> {
  let step = await advance(env, collectionId, entityId);
  let n = 0;
  while (!step.done) {
    const against = step.against!.to_id!;
    const iWin = rankOf(entityId) < rankOf(against);
    await (iWin ? recordComparison(env, viewer, collectionId, entityId, against) : recordComparison(env, viewer, collectionId, against, entityId));
    step = await advance(env, collectionId, entityId);
    n++;
    if (n > 20) throw new Error("did not converge");
  }
  return n;
}

describe("ranking", () => {
  it("slots 64 items by comparison within ceil(log2(n + 1)) questions each, and the stored order matches the answers", async () => {
    const a = await makePerson("ranker");
    const c = (await call("POST", "/collections", { headers: a.headers, body: { title: "Top coffee", kind: "ranked", item_type: LD_JSON, category: "coffee" } })).json as { id: string };
    // One add_items call makes and adds all 64, in a shuffled insertion sequence.
    const added = await call("POST", `/collections/${c.id}/items`, { headers: a.headers, body: { items: Array.from({ length: 64 }, (_, i) => ({ entity: placeInput(`Cafe ${String(i).padStart(2, "0")}`) })).sort(() => Math.random() - 0.5) } });
    expect((added.json.added as Json[]).every((i) => i.position === 0)).toBe(true);
    const order = (added.json.added as Json[]).map((i) => (i.entity as Json).id as string);
    expect(order).toHaveLength(64);
    // A hidden true order.
    const truth = [...order].sort(() => Math.random() - 0.5);
    const rankOf = (id: string) => truth.indexOf(id);
    // The first 60 go straight through the ranking module, the last 4 through
    // the API. All 64 over the API took about 460 requests, each with its
    // token lookup and rate limiter round trips, and timed out under a full
    // parallel run. The last 4 are the deepest: 6 comparisons each.
    const viewer = { personId: a.id, clientId: "personal", via: null } as Viewer;
    let worst = 0;
    let total = 0;
    for (const [k, id] of order.entries()) {
      const n = k < 60 ? await insertDirect(viewer, c.id, id, rankOf) : await insert(a.headers, c.id, id, rankOf);
      const bound = Math.ceil(Math.log2(k + 1));
      expect(n, `item ${k}`).toBeLessThanOrEqual(bound);
      worst = Math.max(worst, n);
      total += n;
    }
    expect(worst).toBeLessThanOrEqual(6);
    expect(total).toBeLessThan(64 * 6);
    const { ranked, unranked } = await rankedMembers(env, c.id);
    expect(unranked).toEqual([]);
    expect(ranked.map((r) => r.to_id)).toEqual(truth);
    expect(await recomputeOrder(env, c.id)).toEqual(truth);
    // Scores derive from position: 10.0 at the top, decreasing.
    const got = await call("GET", `/collections/${c.id}`, { headers: a.headers });
    const items = got.json.items as Json[];
    expect(items[0]!.score).toBe(10);
    expect(items[63]!.score).toBe(0.2);
    expect(items.map((i) => (i.entity as Json).id)).toEqual(truth);
  }, 60_000); // about 30 requests and 300 direct steps; the CI runner is several times slower than a laptop

  it("re-comparing two ranked items moves the winner above the loser when the order disagrees", async () => {
    const a = await makePerson("ranker");
    const c = (await call("POST", "/collections", { headers: a.headers, body: { title: "Top three", kind: "ranked", item_type: LD_JSON } })).json as { id: string };
    const ids = await Promise.all(["A", "B", "C"].map((n) => place(a.headers, n)));
    await call("POST", `/collections/${c.id}/items`, { headers: a.headers, body: { items: ids.map((id) => ({ entity_id: id })) } });
    const rankOf = (id: string) => ids.indexOf(id);
    for (const id of ids) await insert(a.headers, c.id, id, rankOf);
    const titles = async () => ((await call("GET", `/collections/${c.id}`, { headers: a.headers })).json.items as Json[]).map((i) => (i.entity as Json).title);
    expect(await titles()).toEqual(["A", "B", "C"]);
    const re = await call("POST", `/collections/${c.id}/ranking/compare`, { headers: a.headers, body: { winner: ids[2], loser: ids[0] } });
    expect(re.json).toEqual({ done: true });
    expect(await titles()).toEqual(["C", "A", "B"]);
    // Recompute honors the latest answer per pair.
    expect(await recomputeOrder(env, c.id)).toEqual([ids[2], ids[0], ids[1]]);
    // Agreeing re-compare changes nothing.
    await call("POST", `/collections/${c.id}/ranking/compare`, { headers: a.headers, body: { winner: ids[2], loser: ids[1] } });
    expect(await titles()).toEqual(["C", "A", "B"]);
  });

  it("only the owner ranks, only ranked collections rank, and members are required", async () => {
    const a = await makePerson("owner");
    const b = await makePerson("editor");
    const c = (await call("POST", "/collections", { headers: a.headers, body: { title: "Ranked", kind: "ranked", item_type: LD_JSON } })).json as { id: string };
    const plain = (await call("POST", "/collections", { headers: a.headers, body: { title: "Plain" } })).json as { id: string };
    const [x, y] = await Promise.all([place(a.headers, "X"), place(a.headers, "Y")]);
    await call("POST", `/collections/${c.id}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.id, role: "edit" } });
    await call("POST", `/collections/${c.id}/items`, { headers: b.headers, body: { items: [{ entity_id: x }] } });
    expect((await call("GET", `/collections/${c.id}/ranking/next?entity_id=${x}`, { headers: b.headers })).status).toBe(403);
    expect((await call("GET", `/collections/${plain.id}/ranking/next?entity_id=${x}`, { headers: a.headers })).status).toBe(400);
    expect((await call("POST", `/collections/${c.id}/ranking/compare`, { headers: a.headers, body: { winner: x, loser: y } })).status).toBe(404);
    expect((await call("POST", `/collections/${c.id}/ranking/compare`, { headers: a.headers, body: { winner: x, loser: x } })).status).toBe(400);
    // The first item slots with zero comparisons.
    const first = await call("GET", `/collections/${c.id}/ranking/next?entity_id=${x}`, { headers: a.headers });
    expect(first.json).toEqual({ done: true, position: 0 });
    const activity = (await call("GET", `/collections/${c.id}/activity`, { headers: a.headers })).json.items as Json[];
    expect(activity.map((x) => x.verb)).toContain("added");
  });

  it("scores map position to 0..10", () => {
    expect(scoreFor(0, 1)).toBe(10);
    expect(scoreFor(0, 10)).toBe(10);
    expect(scoreFor(9, 10)).toBe(1);
    expect(scoreFor(4, 10)).toBe(6);
    expect(scoreFor(0, 0)).toBe(0);
  });
  it("follows answers transitively through unplaced things", () => {
    const ranked = ["r0", "r1", "r2", "r3"].map((id) => ({ to_id: id }) as RelationRow);
    const at = (n: number) => `2026-11-01T00:00:0${n}Z`;
    // x beat y, and y beat r1: x belongs above r1 without being asked about it.
    const answers: Comparison[] = [{ winner: "x", loser: "y", at: at(1) }, { winner: "y", loser: "r1", at: at(2) }, { winner: "r2", loser: "y", at: at(3) }];
    expect(boundsFor(ranked, answers, "x")).toEqual({ lo: 0, hi: 1 });
    // y's own answers contradict the order (above r1, below r2): only the direct ones count, nearest trusted.
    expect(boundsFor(ranked, answers, "y")).toEqual({ lo: 3, hi: 3 });
    // z lost to w, who lost to r2: z goes below r2.
    expect(boundsFor(ranked, [{ winner: "w", loser: "z", at: at(1) }, { winner: "r2", loser: "w", at: at(2) }], "z")).toEqual({ lo: 3, hi: 4 });
    // A later answer about the same pair replaces the earlier one.
    expect(boundsFor(ranked, [{ winner: "x", loser: "r2", at: at(1) }, { winner: "r2", loser: "x", at: at(2) }], "x")).toEqual({ lo: 3, hi: 4 });
  });

  it("varies the item an insertion opens with, within the binary-search bound", () => {
    const ranked = Array.from({ length: 5 }, (_, i) => ({ to_id: `r${i}` }) as RelationRow);
    const seen = new Set<string>();
    for (const r of [0, 0.3, 0.6, 0.99]) {
      const step = nextStep(ranked, { lo: 0, hi: 5 }, () => r);
      expect(step.remaining).toBe(3);
      seen.add(step.against!.to_id!);
    }
    // Six slots in three questions: any of r1 to r3 leaves at most four slots on either side.
    expect([...seen].sort()).toEqual(["r1", "r2", "r3"]);
  });
});
