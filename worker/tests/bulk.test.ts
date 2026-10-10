import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { LIMITS, spend } from "../src/auth/ratelimit";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// The bulk tools (update_items, set_order, mark_things) and the budget they
// count against: things written per token per hour and per day, where a
// write costs the number of things in it.

const thing = (name: string) => ({ entity: { media_type: LD_JSON, subtype: "Product", body: JSON.stringify({ "@type": "Product", name }), title: name } });

async function listWith(names: string[]) {
  const ada = await makePerson("bulker");
  const c = (await call("POST", "/collections", { headers: ada.headers, body: { title: "Bulk" } })).json;
  await call("POST", `/collections/${c.id}/items`, { headers: ada.headers, body: { items: names.map(thing) } });
  const items = (await call("GET", `/collections/${c.id}`, { headers: ada.headers })).json.items as Json[];
  const byName = Object.fromEntries(items.map((i) => [(i.entity as Json).title as string, i]));
  return { ada, id: c.id as string, items, byName };
}

const titles = (items: Json[]) => items.map((i) => (i.entity as Json).title);

describe("the budget of things written", () => {
  it("spends by cost, and refuses past the hour or the day, saying when enough frees up", async () => {
    const real = { ...env, RATE_LIMIT_SCALE: "1" };
    const token = `budget-test-${crypto.randomUUID()}`;
    const limits = { hourly: 10, daily: 15 };
    expect(await spend(real, token, 6, limits)).toMatchObject({ allowed: true, hourRemaining: 4, dayRemaining: 9 });
    const over = await spend(real, token, 5, limits);
    expect(over).toMatchObject({ allowed: false, window: "hour", hourRemaining: 4 });
    expect(over.retryAfterMs).toBeGreaterThan(0);
    expect(over.retryAfterMs).toBeLessThanOrEqual(60 * 60_000);
    // A refused write spends nothing.
    expect(await spend(real, token, 4, limits)).toMatchObject({ allowed: true, hourRemaining: 0, dayRemaining: 5 });
    const day = await spend(real, `${token}-day`, 9, { hourly: 100, daily: 10 });
    expect(day.allowed).toBe(true);
    expect(await spend(real, `${token}-day`, 2, { hourly: 100, daily: 10 })).toMatchObject({ allowed: false, window: "day" });
    expect([LIMITS.tokenWrites, LIMITS.mcpCalls, LIMITS.hourlyThings, LIMITS.dailyThings]).toEqual([360, 360, 5_000, 20_000]);
  });

  it("charges a token's write the number of things in it, and a session nothing", async () => {
    const ada = await makePerson("spender");
    const c = (await call("POST", "/collections", { headers: ada.headers, body: { title: "Costs" } })).json;
    const before = Number((await call("PATCH", `/collections/${c.id}`, { headers: ada.headers, body: { description: "one" } })).headers.get("x-budget-hour-remaining"));
    const added = await call("POST", `/collections/${c.id}/items`, { headers: ada.headers, body: { items: ["a", "b", "c", "d"].map(thing) } });
    expect(Number(added.headers.get("x-budget-hour-remaining"))).toBe(before - 4);
  });

  it("answers 429 with when to try again once a token's budget is spent", async () => {
    const ada = await makePerson("spent");
    const c = (await call("POST", "/collections", { headers: ada.headers, body: { title: "Spent" } })).json;
    // A scale that leaves 50 things an hour.
    const tight = { ...env, RATE_LIMIT_SCALE: String(50 / LIMITS.hourlyThings) } as typeof env;
    expect((await call("POST", `/collections/${c.id}/items`, { headers: ada.headers, body: { items: Array.from({ length: 40 }, (_, i) => thing(`t${i}`)) }, env: tight })).status).toBe(200);
    const res = await call("POST", `/collections/${c.id}/items`, { headers: ada.headers, body: { items: Array.from({ length: 20 }, (_, i) => thing(`u${i}`)) }, env: tight });
    expect(res.status).toBe(429);
    expect(res.json).toMatchObject({ error: "rate_limited" });
    expect(String(res.json.message)).toMatch(/50 things an hour/);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    // The wait is in the body too, for clients that never see headers.
    expect(res.json).toMatchObject({ limit: "hour", retry_after_seconds: Number(res.headers.get("retry-after")) });
  });
});

describe("update_items", () => {
  it("adds and removes tags across items, keeping the rest, and replaces them when asked", async () => {
    const { ada, id, byName } = await listWith(["apple", "pear", "plum"]);
    const [apple, pear, plum] = [byName.apple!, byName.pear!, byName.plum!];
    await call("PATCH", `/collections/${id}/items/${apple.id}`, { headers: ada.headers, body: { tags: ["red"] } });
    const r = await call("POST", `/collections/${id}/items/update`, { headers: ada.headers, body: { item_ids: [apple.id, pear.id, "01J00000000000000000000000"], add_tags: ["Fruit"], note: "From the market" } });
    expect(r.json).toEqual({ updated: 2, skipped: ["01J00000000000000000000000"] });
    const after = Object.fromEntries(((await call("GET", `/collections/${id}`, { headers: ada.headers })).json.items as Json[]).map((i) => [(i.entity as Json).title, i]));
    expect(after.apple).toMatchObject({ tags: ["red", "fruit"], note: "From the market" });
    expect(after.pear).toMatchObject({ tags: ["fruit"], note: "From the market" });
    expect(after.plum!.tags ?? []).toEqual([]);
    await call("POST", `/collections/${id}/items/update`, { headers: ada.headers, body: { item_ids: [apple.id], remove_tags: ["red"] } });
    await call("POST", `/collections/${id}/items/update`, { headers: ada.headers, body: { item_ids: [pear.id, plum.id], tags: ["seasonal"] } });
    const last = Object.fromEntries(((await call("GET", `/collections/${id}`, { headers: ada.headers })).json.items as Json[]).map((i) => [(i.entity as Json).title, i.tags]));
    expect(last).toMatchObject({ apple: ["fruit"], pear: ["seasonal"], plum: ["seasonal"] });
  });

  it("refuses tags with add_tags, and a call that changes nothing", async () => {
    const { ada, id, items } = await listWith(["a"]);
    expect((await call("POST", `/collections/${id}/items/update`, { headers: ada.headers, body: { item_ids: [items[0]!.id], tags: ["x"], add_tags: ["y"] } })).status).toBe(400);
    expect((await call("POST", `/collections/${id}/items/update`, { headers: ada.headers, body: { item_ids: [items[0]!.id] } })).status).toBe(400);
  });
});

describe("set_order", () => {
  it("puts the items first in the order given, the rest after in their order", async () => {
    const { ada, id, byName } = await listWith(["a", "b", "c", "d"]);
    const r = await call("POST", `/collections/${id}/order`, { headers: ada.headers, body: { item_ids: [byName.d!.id, byName.b!.id] } });
    expect(r.json).toEqual({ ordered: 2, skipped: [] });
    expect(titles((await call("GET", `/collections/${id}`, { headers: ada.headers })).json.items as Json[])).toEqual(["d", "b", "a", "c"]);
    // The whole list, reversed.
    await call("POST", `/collections/${id}/order`, { headers: ada.headers, body: { item_ids: ["c", "a", "b", "d"].map((n) => byName[n]!.id) } });
    expect(titles((await call("GET", `/collections/${id}`, { headers: ada.headers })).json.items as Json[])).toEqual(["c", "a", "b", "d"]);
  });

  it("starts a named section with them, and refuses a ranked collection", async () => {
    const { ada, id, byName } = await listWith(["a", "b", "c"]);
    const c = (await call("GET", `/collections/${id}`, { headers: ada.headers })).json;
    const sections = (await call("PATCH", `/collections/${id}`, { headers: ada.headers, body: { sections: [...(c.sections as Json[]), { header: "## Later" }] } })).json.sections as Json[];
    const later = sections[1]!.id as string;
    await call("POST", `/collections/${id}/order`, { headers: ada.headers, body: { item_ids: [byName.c!.id, byName.a!.id], section: later } });
    const items = (await call("GET", `/collections/${id}`, { headers: ada.headers })).json.items as Json[];
    expect(items.filter((i) => i.section === later).map((i) => (i.entity as Json).title)).toEqual(["c", "a"]);
    expect((await call("POST", `/collections/${id}/order`, { headers: ada.headers, body: { item_ids: [byName.b!.id], section: "s-nope" } })).status).toBe(400);
    const ranked = (await call("POST", "/collections", { headers: ada.headers, body: { title: "Best", kind: "ranked", item_type: LD_JSON, item_subtype: "Product" } })).json;
    expect((await call("POST", `/collections/${ranked.id}/order`, { headers: ada.headers, body: { item_ids: [byName.b!.id] } })).status).toBe(400);
  });
});

describe("mark_things", () => {
  it("marks many things at once, keeps them in Saved, and skips what the viewer can't see", async () => {
    const { ada, items } = await listWith(["x", "y"]);
    const ids = items.map((i) => (i.entity as Json).id as string);
    const bob = await makePerson("stranger");
    const hidden = (await call("POST", "/entities", { headers: bob.headers, body: { media_type: "text/plain", body: `bob's own ${crypto.randomUUID()}` } })).json.id as string;
    const r = await call("PUT", "/me/marks", { headers: ada.headers, body: { entity_ids: [...ids, hidden], want: true, own: true } });
    expect(r.json).toEqual({ marked: 2, skipped: [hidden] });
    for (const id of ids) expect((await call("GET", `/entities/${id}/marks`, { headers: ada.headers })).json).toMatchObject({ want: true, own: true });
    const saved = (await call("GET", "/me/saved", { headers: ada.headers })).json.items as Json[];
    expect(saved.map((i) => (i.entity as Json).id)).toEqual(expect.arrayContaining(ids));
    // Clearing works the same way.
    await call("PUT", "/me/marks", { headers: ada.headers, body: { entity_ids: ids, want: false } });
    expect((await call("GET", `/entities/${ids[0]}/marks`, { headers: ada.headers })).json).toMatchObject({ want: false, own: true });
  });
});
