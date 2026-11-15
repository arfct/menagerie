import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { ulid } from "../src/db/ids";
import { heartCountsQuery } from "../src/hearts/store";
import { marksQuery } from "../src/marks/store";
import { call, makePerson, type Json } from "./helpers";
import { LD_JSON } from "../src/entities/types";

// The migration rule (plans/07, #232): every new index has a test that reads
// the query plan and fails when the index is not used. Migration 0028 puts
// the mark key in a column (mark_key) and the unique index on it; the
// writers conflict on the column and the reads find rows through the index.

async function plan(sql: string, binds: unknown[]): Promise<string> {
  const rows = await env.DB.prepare(`EXPLAIN QUERY PLAN ${sql}`).bind(...binds).all<{ detail: string }>();
  return rows.results.map((r) => r.detail).join("\n");
}

/** The SQL and binds of a prepared statement built by a store, read back through D1's statement object. */
function sqlOf(stmt: D1PreparedStatement): { sql: string; binds: unknown[] } {
  const s = stmt as unknown as { statement: string; params: unknown[] };
  return { sql: s.statement, binds: s.params };
}

describe("migration 0028: the mark key is a column", () => {
  it("generates mark_key from the row: the part for a casting's heart, '' for other marks, null for anything else", async () => {
    const now = new Date().toISOString();
    const from = ulid();
    const ids = [ulid(), ulid(), ulid()];
    const ins = (id: string, kind: string, attrs: Json) =>
      env.DB.prepare("INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, attrs, visibility, created_at, updated_at) VALUES (?, ?, ?, ?, 'entity', ?, ?, 'inherit', ?, ?)").bind(id, kind, from, ulid(), from, JSON.stringify(attrs), now, now);
    await env.DB.batch([ins(ids[0]!, "like", { part: "c1" }), ins(ids[1]!, "done", { times: 1 }), ins(ids[2]!, "member", {})]);
    const rows = await env.DB.prepare(`SELECT id, mark_key FROM relation WHERE id IN (?, ?, ?)`).bind(...ids).all<{ id: string; mark_key: string | null }>();
    const key = new Map(rows.results.map((r) => [r.id, r.mark_key]));
    expect([key.get(ids[0]!), key.get(ids[1]!), key.get(ids[2]!)]).toEqual(["c1", "", null]);
  });

  it("keeps one mark per person, thing, and kind through the column: a second upsert updates, a second plain insert is refused", async () => {
    const a = await makePerson("mk");
    const saved = (await call("GET", "/me/saved", { headers: a.headers })).json.id as string;
    const added = await call("POST", `/collections/${saved}/items`, { headers: a.headers, body: { items: [{ entity: { media_type: LD_JSON, subtype: "Place", body: JSON.stringify({ name: `Key ${ulid()}` }) } }] } });
    const entity = ((added.json.added as Json[])[0]!.entity as Json).id as string;
    await call("PUT", `/entities/${entity}/marks`, { headers: a.headers, body: { done: true } });
    await call("PUT", `/entities/${entity}/marks`, { headers: a.headers, body: { done: true } });
    const done = await env.DB.prepare("SELECT attrs FROM relation WHERE from_id = ? AND to_id = ? AND kind = 'done'").bind(a.id, entity).all<{ attrs: string }>();
    expect(done.results).toHaveLength(1);
    expect(JSON.parse(done.results[0]!.attrs).times).toBe(2);
    const now = new Date().toISOString();
    await expect(
      env.DB.prepare("INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, attrs, visibility, created_at, updated_at) VALUES (?, 'done', ?, ?, 'entity', ?, '{}', 'inherit', ?, ?)").bind(ulid(), a.id, entity, a.id, now, now).run(),
    ).rejects.toThrow(/UNIQUE/);
  });

  it("rebuilds the index over seeded rows without changing a row (count before and after)", async () => {
    const before = await env.DB.prepare("SELECT count(*) AS n FROM relation").first<{ n: number }>();
    await env.DB.batch([
      env.DB.prepare("DROP INDEX IF EXISTS relation_mark_unique"),
      env.DB.prepare("CREATE UNIQUE INDEX relation_mark_unique ON relation(from_id, to_id, kind, mark_key) WHERE mark_key IS NOT NULL"),
    ]);
    const after = await env.DB.prepare("SELECT count(*) AS n FROM relation").first<{ n: number }>();
    expect(after!.n).toBe(before!.n);
  });
});

describe("query plans (the migration rule: one test per index)", () => {
  it("finds a person's mark on a target and part through relation_mark_unique", async () => {
    const p = await plan("SELECT id FROM relation WHERE kind = 'like' AND from_id = ? AND to_id = ? AND mark_key = ?", ["p", "t", ""]);
    expect(p).toMatch(/USING (COVERING )?INDEX relation_mark_unique/);
  });

  it("reads one person's marks on a page of things through relation_mark_unique", async () => {
    const [stmt] = marksQuery(env, "p", ["t1", "t2"]);
    const { sql, binds } = sqlOf(stmt!);
    expect(await plan(sql, binds)).toMatch(/USING (COVERING )?INDEX relation_mark_unique/);
  });

  it("counts hearts on items through an index, never a scan of relation", async () => {
    const [stmt] = heartCountsQuery(env, "p", ["i1", "i2"]);
    const { sql, binds } = sqlOf(stmt!);
    const p = await plan(sql, binds);
    expect(p).toMatch(/INDEX relation_like_(item|target)/);
    expect(p).not.toMatch(/SCAN relation\b(?! USING)/);
  });
});
