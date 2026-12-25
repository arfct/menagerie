import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import tools from "@menagerie/spec/tools.json";
import { operationById } from "../src/api/spec";
import { REACH } from "../src/access/reach";
import { LIST_MEDIA_TYPE } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// GET /me/changes (plan 76, row 8): what a client that keeps a copy of a
// person's collections asks to bring it up to date. `changed` names what to
// read again; `collections`, on the last page, is everything the copy should
// hold, so what left it is dropped without being named.

type Headers = Record<string, string>;
type Changes = { changed: string[]; collections: string[] | null; cursor: string; more: boolean };
type Person = Awaited<ReturnType<typeof makePerson>>;

async function changes(headers: Headers, cursor?: string, limit?: number): Promise<Changes> {
  const q = new URLSearchParams({ ...(cursor ? { cursor } : {}), ...(limit ? { limit: String(limit) } : {}) });
  const r = await call("GET", `/me/changes?${q}`, { headers });
  expect(r.status, r.text).toBe(200);
  return r.json as unknown as Changes;
}
async function list(p: Person, title: string, extra: Json = {}) {
  const r = await call("POST", "/collections", { headers: p.headers, body: { title, visibility: "private", ...extra } });
  expect(r.status).toBe(201);
  return r.json.id as string;
}
async function ok(method: string, path: string, p: Person, body?: unknown) {
  const r = await call(method, path, { headers: p.headers, ...(body === undefined ? {} : { body }) });
  expect(r.status, `${method} ${path} ${r.text}`).toBeLessThan(300);
  return r.json;
}
const rename = (p: Person, id: string, title: string) => ok("PATCH", `/collections/${id}`, p, { title });
async function addNote(p: Person, id: string, text: string) {
  const r = await ok("POST", `/collections/${id}/items`, p, { items: [{ entity: { media_type: "text/markdown", body: text, title: text } }] });
  return (r.added as { id: string }[])[0]!.id;
}

describe("GET /me/changes", () => {
  it("needs sign-in, takes a read token, and is not an MCP tool", async () => {
    expect((await call("GET", "/me/changes")).status).toBe(401);
    const reader = await makePerson("reader", "read");
    await changes(reader.headers);
    const op = operationById.get("listChanges")!;
    expect(op).toMatchObject({ scope: "read", tool: null });
    expect(tools.map((t) => t.name).filter((n) => n.includes("change"))).toEqual([]);
  });

  it("answers a first call with everything to hold, nothing changed, and a cursor", async () => {
    const a = await makePerson("ada");
    const one = await list(a, "One");
    const two = await list(a, "Two");
    const first = await changes(a.headers);
    expect(first.changed).toEqual([]);
    expect(first.collections!.sort()).toEqual([one, two].sort());
    expect(first.more).toBe(false);
    expect(await changes(a.headers, first.cursor)).toMatchObject({ changed: [], more: false });
  });

  it("gives a person with no collections a cursor that works", async () => {
    const a = await makePerson("empty");
    const first = await changes(a.headers);
    expect(first.collections).toEqual([]);
    const id = await list(a, "First");
    expect((await changes(a.headers, first.cursor)).changed).toEqual([id]);
  });

  it("names a collection once however often it changed, least recently changed first", async () => {
    const a = await makePerson("ada");
    const [x, y, z] = [await list(a, "X"), await list(a, "Y"), await list(a, "Z")];
    const { cursor } = await changes(a.headers);
    await rename(a, x!, "X1");
    await rename(a, y!, "Y1");
    await rename(a, x!, "X2");
    const next = await changes(a.headers, cursor);
    expect(next.changed).toEqual([y, x]);
    expect(next.collections!.sort()).toEqual([x, y, z].sort());
    expect((await changes(a.headers, next.cursor)).changed).toEqual([]);
  });

  it("pages without a skip or a repeat, and lists what to hold on the last page only", async () => {
    const a = await makePerson("pager");
    const { cursor } = await changes(a.headers);
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push(await list(a, `L${i}`));
    // The first made also changed last, so its rows straddle every page.
    await rename(a, ids[0]!, "again");
    const seen: string[] = [];
    let at = cursor;
    for (let page = 0; page < 3; page++) {
      const r = await changes(a.headers, at, 2);
      seen.push(...r.changed);
      expect(r.more).toBe(page < 2);
      expect(r.collections === null).toBe(page < 2);
      at = r.cursor;
    }
    expect(seen).toEqual([...ids.slice(1), ids[0]]);
  });

  it("does not lose a collection that changes between two pages", async () => {
    const a = await makePerson("mover");
    const { cursor } = await changes(a.headers);
    const ids = [await list(a, "A"), await list(a, "B"), await list(a, "C")];
    const p1 = await changes(a.headers, cursor, 1);
    expect(p1.changed).toEqual([ids[0]]);
    await rename(a, ids[1]!, "B again"); // not sent yet: moves to the end
    await rename(a, ids[0]!, "A again"); // sent already: due once more
    const rest = await changes(a.headers, p1.cursor);
    expect(rest.changed).toEqual([ids[2], ids[1], ids[0]]);
  });

  it("ignores other people's changes, public ones included", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const { cursor } = await changes(a.headers);
    const secret = await list(b, "Secret");
    const open = await list(b, "Open", { visibility: "public" });
    const r = await changes(a.headers, cursor);
    expect(r.changed).toEqual([]);
    expect(r.collections).not.toContain(secret);
    expect(r.collections).not.toContain(open);
  });

  it("brings in a collection when it is shared, and drops it unnamed when access ends", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const id = await list(b, "Shared");
    const start = await changes(a.headers);
    expect(start.collections).toEqual([]);
    await ok("POST", `/collections/${id}/grants`, b, { principal_kind: "person", principal_id: a.id, role: "view" });
    const shared = await changes(a.headers, start.cursor);
    expect(shared).toMatchObject({ changed: [id], collections: [id] });
    await rename(b, id, "Renamed");
    await ok("DELETE", `/collections/${id}/grants`, b, { principal_kind: "person", principal_id: a.id });
    const gone = await changes(a.headers, shared.cursor);
    expect(gone).toMatchObject({ changed: [], collections: [] });
    expect(JSON.stringify(gone)).not.toContain(id);
  });

  it("follows access that no activity row records: a group joined and left, a friend, a block", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const grouped = await list(b, "Grouped");
    const friendly = await list(b, "Friendly", { visibility: "friends" });
    const group = (await ok("POST", "/groups", b, { name: "Crew" })).id as string;
    await ok("POST", `/collections/${grouped}/grants`, b, { principal_kind: "group", principal_id: group, role: "view" });
    let at = await changes(a.headers);
    expect(at.collections).toEqual([]);
    await env.DB.prepare("INSERT INTO group_member (group_id, person_id, added_by, created_at) VALUES (?, ?, ?, '')").bind(group, a.id, b.id).run();
    at = await changes(a.headers, at.cursor);
    expect(at).toMatchObject({ changed: [], collections: [grouped] });
    await env.DB.prepare("INSERT INTO edge (from_id, to_id, kind, created_at) VALUES (?, ?, 'friend', '')").bind(b.id, a.id).run();
    at = await changes(a.headers, at.cursor);
    expect(at.collections!.sort()).toEqual([grouped, friendly].sort());
    await env.DB.prepare("DELETE FROM group_member WHERE group_id = ? AND person_id = ?").bind(group, a.id).run();
    expect((await changes(a.headers, at.cursor)).collections).toEqual([friendly]);
    await env.DB.prepare("INSERT INTO edge (from_id, to_id, kind, created_at) VALUES (?, ?, 'block', '')").bind(b.id, a.id).run();
    expect((await changes(a.headers, at.cursor)).collections).toEqual([]);
  });

  it("holds a followed public collection until it is unfollowed or made private", async () => {
    const a = await makePerson("ada");
    const b = await makePerson("bob");
    const id = await list(b, "Open", { visibility: "public" });
    await ok("PUT", `/collections/${id}/follow`, a);
    let at = await changes(a.headers);
    expect(at.collections).toContain(id);
    await rename(b, id, "Open again");
    at = await changes(a.headers, at.cursor);
    expect(at.changed).toEqual([id]);
    await ok("DELETE", `/collections/${id}/grants`, b, { principal_kind: "public" });
    at = await changes(a.headers, at.cursor);
    expect(at.changed).toEqual([]);
    expect(at.collections).not.toContain(id);
  });

  it("drops a deleted collection and brings a restored one back as changed", async () => {
    const a = await makePerson("ada");
    const id = await list(a, "Going");
    const start = await changes(a.headers);
    await ok("DELETE", `/collections/${id}`, a);
    const gone = await changes(a.headers, start.cursor);
    expect(gone).toMatchObject({ changed: [], collections: [] });
    await ok("POST", `/me/deleted/${id}/restore`, a);
    expect(await changes(a.headers, gone.cursor)).toMatchObject({ changed: [id], collections: [id] });
  });

  it("never moves the cursor back, and refuses one it did not give", async () => {
    const a = await makePerson("ada");
    await list(a, "One");
    // Account deletion drops activity rows, so the newest seq can fall below a cursor already given.
    expect((await changes(a.headers, "999999999")).cursor).toBe("999999999");
    for (const bad of ["abc", "-1", "1.5", "1e3"]) expect((await call("GET", `/me/changes?cursor=${bad}`, { headers: a.headers })).status, bad).toBe(400);
    for (const bad of ["0", "501"]) expect((await call("GET", `/me/changes?limit=${bad}`, { headers: a.headers })).status, bad).toBe(400);
  });

  it("finds a person's collections and their changes by index, reading no whole table", async () => {
    const plan = await env.DB.prepare(`EXPLAIN QUERY PLAN WITH ${REACH} SELECT id, (SELECT max(seq) FROM activity WHERE resource_kind = 'entity' AND resource_id = reach.id AND seq > ?3) FROM reach`)
      .bind("p", LIST_MEDIA_TYPE, 0)
      .all<{ detail: string }>();
    const steps = plan.results.map((r) => r.detail);
    expect(steps.filter((d) => /^SCAN (?!reach\b|x\b|\()/.test(d))).toEqual([]);
    // Grants are reached from the person or from one collection, never by kind alone.
    expect(steps.filter((d) => /\(resource_kind=\?\)|\(principal_kind=\?\)/.test(d))).toEqual([]);
  });
});

describe("edits to an item that wrote no activity row", () => {
  it.each([
    ["its source", { source: { name: "A friend" } }],
    ["its picture", { image: "https://images.example.com/a.jpg" }],
    ["back to the thing's own picture", { link: null }],
  ])("reports the collection when an item changes %s", async (_what, body) => {
    const a = await makePerson("ada");
    const id = await list(a, "Items");
    const item = await addNote(a, id, "thing");
    const { cursor } = await changes(a.headers);
    await ok("PATCH", `/collections/${id}/items/${item}`, a, body);
    expect((await changes(a.headers, cursor)).changed).toEqual([id]);
  });

  it("reports the collection when an item changes section", async () => {
    const a = await makePerson("ada");
    const id = await list(a, "Items", { sections: [{ id: "one" }, { id: "two" }] });
    const item = await addNote(a, id, "thing");
    const { cursor } = await changes(a.headers);
    await ok("PATCH", `/collections/${id}/items/${item}`, a, { section: "two" });
    const next = await changes(a.headers, cursor);
    expect(next.changed).toEqual([id]);
    // The section it is already in moves nothing.
    await ok("PATCH", `/collections/${id}/items/${item}`, a, { section: "two" });
    expect((await changes(a.headers, next.cursor)).changed).toEqual([]);
  });

  it("reports the collection when many items change source", async () => {
    const a = await makePerson("ada");
    const id = await list(a, "Items");
    const item = await addNote(a, id, "thing");
    const { cursor } = await changes(a.headers);
    await ok("POST", `/collections/${id}/items/update`, a, { item_ids: [item], source: { name: "A friend" } });
    expect((await changes(a.headers, cursor)).changed).toEqual([id]);
  });
});
