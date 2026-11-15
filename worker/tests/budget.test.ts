import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { LD_JSON } from "../src/entities/types";
import { call, makePerson } from "./helpers";

// The read path's budget (plans/17, rule 4): each endpoint a page calls has a
// ceiling in database trips, counted through a wrapper around D1 where a
// batch of ten statements counts as one trip. A feature that needs more
// raises the ceiling here, in the same commit, and says why.

interface Count { trips: number; statements: number; rounds: number; inflight: number; log: string[] }

/** A trip that starts while none is in flight starts a new round: rounds approximate what a request waits on in sequence. */
function track<T>(count: Count, run: () => Promise<T>): Promise<T> {
  if (count.inflight === 0) count.rounds++;
  count.inflight++;
  return run().finally(() => {
    count.inflight--;
  });
}

function counted(db: D1Database, count: Count): D1Database {
  const wrap = (stmt: D1PreparedStatement, sql: string): D1PreparedStatement =>
    new Proxy(stmt, {
      get(target, prop, receiver) {
        if (prop === "__target") return target;
        if (prop === "bind") return (...args: unknown[]) => wrap(target.bind(...args), sql);
        if (prop === "first" || prop === "all" || prop === "run" || prop === "raw")
          return (...args: unknown[]) => {
            count.trips++;
            count.statements++;
            count.log.push(sql.replace(/\s+/g, " ").slice(0, 90));
            return track(count, () => (target[prop] as (...a: unknown[]) => Promise<unknown>).apply(target, args));
          };
        const v = Reflect.get(target, prop, receiver);
        return typeof v === "function" ? v.bind(target) : v;
      },
    });
  return new Proxy(db, {
    get(target, prop) {
      if (prop === "prepare") return (sql: string) => wrap(target.prepare(sql), sql);
      if (prop === "batch")
        return (stmts: D1PreparedStatement[]) => {
          count.trips++;
          count.statements += stmts.length;
          count.log.push(`batch of ${stmts.length}`);
          // Unwrap to the real statements: D1 checks their type.
          return track(count, () => target.batch(stmts.map((s) => (s as unknown as { __target?: D1PreparedStatement }).__target ?? s)));
        };
      if (prop === "withSession") return (...args: unknown[]) => counted((target as unknown as { withSession: (...a: unknown[]) => D1Database }).withSession(...args), count);
      const v = Reflect.get(target, prop);
      return typeof v === "function" ? v.bind(target) : v;
    },
  });
}

export async function measure(method: string, path: string, headers: Record<string, string>) {
  const count: Count = { trips: 0, statements: 0, rounds: 0, inflight: 0, log: [] };
  const res = await call(method, path, { headers, env: { ...env, DB: counted(env.DB, count) } });
  return { ...count, status: res.status, json: res.json };
}

let a: Awaited<ReturnType<typeof makePerson>>;
let b: Awaited<ReturnType<typeof makePerson>>;
let collectionId = "";
let entityId = "";

beforeAll(async () => {
  a = await makePerson("budget");
  b = await makePerson("friend");
  await call("POST", `/people/${a.handle}/friend`, { headers: b.headers });
  await call("POST", `/people/${b.handle}/friend`, { headers: a.headers });
  // Saved makes and adds all 24 things in one add_items call: a request each
  // made this hook slow enough to time out under a full parallel run.
  const saved = await call("GET", "/me/saved", { headers: a.headers });
  const made = await call("POST", `/collections/${saved.json.id}/items`, {
    headers: a.headers,
    body: { items: Array.from({ length: 24 }, (_, i) => ({ entity: { media_type: LD_JSON, subtype: i % 2 ? "Place" : "Book", body: JSON.stringify({ name: `Thing ${i}` }), title: `Thing ${i}` } })) },
  });
  const ids = (made.json.added as { entity: { id: string } }[]).map((i) => i.entity.id);
  for (let c = 0; c < 8; c++) {
    const r = await call("POST", "/collections", { headers: a.headers, body: { title: `List ${c}` } });
    const id = r.json.id as string;
    if (c === 0) collectionId = id;
    await call("POST", `/collections/${id}/items`, { headers: a.headers, body: { items: ids.slice(c * 3, c * 3 + 6).map((entity_id) => ({ entity_id })) } });
  }
  await call("PUT", `/entities/${ids[1]}/status`, { headers: a.headers, body: { status: "want" } });
  await call("PUT", `/collections/${collectionId}/follow`, { headers: a.headers });
  await call("POST", `/collections/${collectionId}/grants`, { headers: a.headers, body: { principal_kind: "person", principal_id: b.handle, role: "view" } });
  entityId = ids[0]!;
});

// Ceilings in rounds (what a request waits on in sequence) and trips (what
// it costs D1). The first round is the token lookup; its last-used write
// runs in the background. Raise a ceiling only with a reason beside it.
const BUDGET: [path: () => string, rounds: number, trips: number, as?: () => Record<string, string>][] = [
  [() => "/me", 2, 3],
  [() => "/me/nav", 2, 3],
  [() => "/me/types", 2, 3],
  // Items carry their likes and comment counts (plans/22): two more trips in the items' parallel round.
  [() => "/me/saved", 4, 12],
  [() => "/me/saved?limit=0", 3, 4],
  [() => "/collections", 3, 4],
  [() => "/collections?shared=true", 2, 3],
  [() => "/collections?followed=true", 3, 4],
  // 13 trips: the first page's coverage (plans/06, "is it done?") is one more batch, run alongside the others, so no more rounds.
  [() => `/collections/${collectionId}`, 4, 13],
  [() => `/collections/${collectionId}/comments`, 4, 7],
  [() => `/collections/${collectionId}/activity?limit=10`, 4, 6],
  [() => `/collections/${collectionId}/acl`, 5, 6],
  [() => `/entities/${entityId}`, 3, 4],
  [() => `/entities/${entityId}/status`, 3, 4],
  [() => `/people/${a.handle}`, 2, 3],
  [() => `/collections?owner=${a.handle}`, 4, 5],
  // The feed checks the reader's role on each collection it mentions, in parallel: one round, several trips.
  [() => "/me/feed", 7, 30, () => b.headers],
  [() => "/me/notifications", 6, 7],
];

describe("read budget", () => {
  it("keeps every read endpoint within its rounds and trips", async () => {
    const rows: string[] = [];
    const over: string[] = [];
    for (const [path, rounds, trips, as] of BUDGET) {
      const p = path();
      const m = await measure("GET", p, as ? as() : a.headers);
      expect(m.status, p).toBe(200);
      const name = p.replace(collectionId, "{c}").replace(entityId, "{e}");
      rows.push(`${String(m.rounds).padStart(4)} rounds ${String(m.trips).padStart(4)} trips ${String(m.statements).padStart(4)} stmts  ${name}`);
      if (import.meta.env.VITE_BUDGET_LOG && p.includes(import.meta.env.VITE_BUDGET_LOG)) rows.push(...m.log.map((l) => `        ${l}`));
      if (m.rounds > rounds || m.trips > trips) over.push(`${name}: ${m.rounds} rounds, ${m.trips} trips (budget ${rounds}, ${trips})`);
    }
    // VITE_BUDGET_PRINT=1 npx vitest run tests/budget.test.ts prints the table.
    if (import.meta.env.VITE_BUDGET_PRINT) throw new Error(`\n${rows.join("\n")}`);
    expect(over).toEqual([]);
  });

  it("reads a personal thing through a collection in one more trip, however many collections hold it", async () => {
    // Plans/62, 2.4 and 2.5: a note in many of its owner's collections, one shared with a friend and one by link.
    const owner = await makePerson("notes");
    const reader = await makePerson("reader");
    const noteId = (await call("POST", "/entities", { headers: owner.headers, body: { media_type: "text/markdown", body: "# a note", title: "Note" } })).json.id as string;
    let cookie = "";
    for (let c = 0; c < 30; c++) {
      const id = (await call("POST", "/collections", { headers: owner.headers, body: { title: `Notes ${c}` } })).json.id as string;
      await call("POST", `/collections/${id}/items`, { headers: owner.headers, body: { items: [{ entity_id: noteId }] } });
      if (c === 28) await call("POST", `/collections/${id}/grants`, { headers: owner.headers, body: { principal_kind: "person", principal_id: reader.handle, role: "view" } });
      if (c === 29) cookie = `lk_${id}=${new URL((await call("POST", `/collections/${id}/link`, { headers: owner.headers })).json.url as string).searchParams.get("key")}`;
    }
    const cases: [path: string, headers: Record<string, string>, rounds: number, trips: number][] = [
      [`/entities/${noteId}`, reader.headers, 4, 5],
      [`/entities/${noteId}/bytes`, reader.headers, 3, 4],
      // Signed out with the link's cookie: no token lookup, so one trip fewer.
      [`/entities/${noteId}/bytes`, { cookie }, 2, 2],
    ];
    for (const [path, headers, rounds, trips] of cases) {
      const m = await measure("GET", path, headers);
      expect(m.status, path).toBe(200);
      expect(m.rounds, path).toBeLessThanOrEqual(rounds);
      expect(m.trips, path).toBeLessThanOrEqual(trips);
    }
  });

  it("costs the same rounds for a list of one collection as for a list of eight", async () => {
    const solo = await makePerson("solo");
    await call("POST", "/collections", { headers: solo.headers, body: { title: "Only" } });
    const one = await measure("GET", "/collections", solo.headers);
    const eight = await measure("GET", "/collections", a.headers);
    expect(eight.rounds).toBe(one.rounds);
  });
});
