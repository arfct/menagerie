import { createExecutionContext, createScheduledController, env, waitOnExecutionContext } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import tools from "@menagerie/spec/tools.json";
import { createSession } from "../src/auth/session";
import { scheduled } from "../src/cron/daily";
import { nowIso, ulid } from "../src/db/ids";
import { LD_JSON } from "../src/entities/types";
import { RECENTLY_DELETED_DAYS } from "../src/trash/store";
import { call, makeAgentToken, makePerson, type Json } from "./helpers";

// Recently deleted (plans/62, decision 4 and item 2.7) and the daily cron
// (item 6.2): a delete hides the collection or item from everyone, the
// person or an agent restores it, purging is the web app's alone, and the
// cron purges past 30 days and prunes expired sign-in rows.

const DAY = 86_400_000;

async function place(headers: Record<string, string>, name: string) {
  return (await call("POST", "/entities", { headers, body: { media_type: LD_JSON, subtype: "Place", body: JSON.stringify({ name }), title: name } })).json.id as string;
}
async function setup(title: string) {
  const owner = await makePerson("owner");
  const viewer = await makePerson("viewer");
  const c = (await call("POST", "/collections", { headers: owner.headers, body: { title } })).json;
  const a = await place(owner.headers, `${title} one`);
  const b = await place(owner.headers, `${title} two`);
  const added = (await call("POST", `/collections/${c.id}/items`, { headers: owner.headers, body: { items: [{ entity_id: a, note: "first" }, { entity_id: b }] } })).json.added as Json[];
  expect((await call("POST", `/collections/${c.id}/grants`, { headers: owner.headers, body: { principal_kind: "person", principal_id: viewer.handle, role: "comment" } })).status).toBe(200);
  return { owner, viewer, c, items: added, things: [a, b] };
}
const session = async (personId: string) => ({ cookie: `session=${(await createSession(env.DB, personId)).cookieValue}` });
const deletedList = async (headers: Record<string, string>) => (await call("GET", "/me/deleted", { headers })).json.items as Json[];

describe("Recently deleted", () => {
  it("deletes a collection out of every read, for the owner and a shared viewer, until it is restored", async () => {
    const { owner, viewer, c } = await setup("Gone soon");
    const link = await call("POST", `/collections/${c.id}/link`, { headers: owner.headers });
    const key = new URL(link.json.url as string).searchParams.get("key")!;
    expect((await call("DELETE", `/collections/${c.id}`, { headers: owner.headers })).status).toBe(204);

    for (const h of [owner.headers, viewer.headers]) expect((await call("GET", `/collections/${c.id}`, { headers: h })).status).toBe(404);
    expect((await call("GET", `/collections/${c.id}?token=${key}`)).status).toBe(404);
    const mine = (await call("GET", "/collections", { headers: owner.headers })).json.items as Json[];
    expect(mine.map((x) => x.id)).not.toContain(c.id);
    const shared = (await call("GET", "/collections?shared=true", { headers: viewer.headers })).json.items as Json[];
    expect(shared.map((x) => x.id)).not.toContain(c.id);
    // The viewer has nothing to restore; the owner does.
    expect(await deletedList(viewer.headers)).toEqual([]);
    const entry = (await deletedList(owner.headers)).find((x) => x.id === c.id)!;
    expect(entry).toMatchObject({ kind: "collection", title: "Gone soon", count: 2, collection: { id: c.id, deleted: true } });
    expect(Date.parse(entry.purge_at as string) - Date.parse(entry.deleted_at as string)).toBe(RECENTLY_DELETED_DAYS * DAY);
    expect((await call("POST", `/me/deleted/${c.id}/restore`, { headers: viewer.headers })).status).toBe(404);

    expect((await call("POST", `/me/deleted/${c.id}/restore`, { headers: owner.headers })).status).toBe(200);
    const back = await call("GET", `/collections/${c.id}`, { headers: viewer.headers });
    expect(back.status).toBe(200);
    expect(back.json.role).toBe("comment");
    expect((back.json.items as Json[]).map((i) => i.note)).toContain("first");
    expect((await call("GET", `/collections/${c.id}?token=${key}`)).status).toBe(200);
    expect((await deletedList(owner.headers)).map((x) => x.id)).not.toContain(c.id);
  });

  it("gives a restored collection a new address when its own was taken meanwhile", async () => {
    const owner = await makePerson("slugger");
    const c = (await call("POST", "/collections", { headers: owner.headers, body: { title: "Coffee" } })).json;
    await call("DELETE", `/collections/${c.id}`, { headers: owner.headers });
    const again = (await call("POST", "/collections", { headers: owner.headers, body: { title: "Coffee" } })).json;
    expect(again.slug).toBe("coffee");
    const r = await call("POST", `/me/deleted/${c.id}/restore`, { headers: owner.headers });
    expect(r.status, r.text).toBe(200);
    const got = await call("GET", `/collections/${c.id}`, { headers: owner.headers });
    expect(got.json.slug).toBe("coffee-2");
  });

  it("removes an item from a shared collection out of the viewer's reads and counts, and restores it with its comment", async () => {
    const { owner, viewer, c, items } = await setup("Shared list");
    const item = items[0]!;
    const comment = await call("POST", "/comments", { headers: viewer.headers, body: { target_kind: "item", target_id: item.id, body: "nice" } });
    expect(comment.status).toBe(201);
    expect((await call("DELETE", `/collections/${c.id}/items/${item.id}`, { headers: owner.headers })).status).toBe(204);

    const seen = await call("GET", `/collections/${c.id}`, { headers: viewer.headers });
    expect((seen.json.items as Json[]).map((i) => i.id)).not.toContain(item.id);
    expect(seen.json.item_count).toBe(1);
    expect((await call("GET", `/collections/${c.id}/comments?item_id=${item.id}`, { headers: viewer.headers })).json.threads ?? []).toEqual([]);
    const entry = (await deletedList(owner.headers)).find((x) => x.id === item.id)!;
    expect(entry).toMatchObject({ kind: "item", title: "Shared list one", collection: { id: c.id, title: "Shared list", deleted: false } });

    // The collection's owner sees what someone else removed, and either can restore.
    const editor = await makePerson("editor");
    await call("POST", `/collections/${c.id}/grants`, { headers: owner.headers, body: { principal_kind: "person", principal_id: editor.handle, role: "edit" } });
    const other = items[1]!;
    expect((await call("POST", `/collections/${c.id}/items/remove`, { headers: editor.headers, body: { item_ids: [other.id] } })).json.removed).toBe(1);
    expect((await deletedList(editor.headers)).map((x) => x.id)).toEqual([other.id]);
    expect((await deletedList(owner.headers)).map((x) => x.id)).toContain(other.id);

    expect((await call("POST", `/me/deleted/${item.id}/restore`, { headers: owner.headers })).status).toBe(200);
    const back = await call("GET", `/collections/${c.id}`, { headers: viewer.headers });
    expect(back.json.item_count).toBe(1);
    expect((back.json.items as Json[])[0]).toMatchObject({ id: item.id, note: "first" });
    const thread = await call("GET", `/collections/${c.id}/comments?item_id=${item.id}`, { headers: viewer.headers });
    expect(JSON.stringify(thread.json)).toContain("nice");
  });

  it("asks for the collection back before an item removed from it", async () => {
    const { owner, c, items } = await setup("Nested");
    await call("DELETE", `/collections/${c.id}/items/${items[0]!.id}`, { headers: owner.headers });
    await call("DELETE", `/collections/${c.id}`, { headers: owner.headers });
    expect((await call("POST", `/me/deleted/${items[0]!.id}/restore`, { headers: owner.headers })).status).toBe(409);
    await call("POST", `/me/deleted/${c.id}/restore`, { headers: owner.headers });
    expect((await call("POST", `/me/deleted/${items[0]!.id}/restore`, { headers: owner.headers })).status).toBe(200);
    expect((await call("GET", `/collections/${c.id}`, { headers: owner.headers })).json.item_count).toBe(2);
  });

  it("purges only from the web app: no MCP tool, a token is refused, a session may", async () => {
    const { owner, c, items } = await setup("Purged");
    const agent = await makeAgentToken(owner.id, "Purger", "read write:collections share");
    expect(tools.map((t) => t.operationId)).not.toContain("purgeDeleted");
    expect(tools.map((t) => t.operationId)).not.toContain("emptyDeleted");
    await call("DELETE", `/collections/${c.id}/items/${items[0]!.id}`, { headers: owner.headers });
    await call("DELETE", `/collections/${c.id}`, { headers: owner.headers });
    for (const h of [owner.headers, agent.headers]) {
      expect((await call("DELETE", `/me/deleted/${c.id}`, { headers: h })).status).toBe(403);
      expect((await call("DELETE", "/me/deleted", { headers: h })).status).toBe(403);
    }
    const browser = await session(owner.id);
    expect((await call("DELETE", `/me/deleted/${c.id}`, { headers: browser })).status).toBe(204);
    // The collection takes the item removed from it.
    expect(await deletedList(owner.headers)).toEqual([]);
    expect((await call("POST", `/me/deleted/${c.id}/restore`, { headers: owner.headers })).status).toBe(404);
    const n = await env.DB.prepare("SELECT count(*) AS n FROM trash_row WHERE trash_id IN (?, ?)").bind(c.id, items[0]!.id).first<{ n: number }>();
    expect(n!.n).toBe(0);
  });

  it("takes the hearts on a deleted collection's items with it, brings them back on restore, and leaves none behind on purge", async () => {
    const { owner, viewer, c, items } = await setup("Hearted");
    const item = items[0]!.id as string;
    expect((await call("PUT", "/hearts", { headers: viewer.headers, body: { collection: c.id, target: { item } } })).status).toBe(200);
    const hearts = async () => (await env.DB.prepare("SELECT count(*) AS n FROM relation WHERE kind = 'like' AND to_kind = 'relation' AND to_id = ?").bind(item).first<{ n: number }>())!.n;
    expect(await hearts()).toBe(1);

    expect((await call("DELETE", `/collections/${c.id}`, { headers: owner.headers })).status).toBe(204);
    expect(await hearts()).toBe(0);
    expect((await call("POST", `/me/deleted/${c.id}/restore`, { headers: owner.headers })).status).toBe(200);
    expect(await hearts()).toBe(1);
    const back = (await call("GET", `/collections/${c.id}`, { headers: viewer.headers })).json.items as Json[];
    expect(back.find((x) => x.id === item)).toMatchObject({ reactions: { total: 1 } });

    expect((await call("DELETE", `/collections/${c.id}`, { headers: owner.headers })).status).toBe(204);
    expect((await call("DELETE", `/me/deleted/${c.id}`, { headers: await session(owner.id) })).status).toBe(204);
    // The item is gone for good, and no heart is left pointing at it.
    expect(await hearts()).toBe(0);
    expect(await env.DB.prepare("SELECT 1 AS x FROM relation WHERE id = ?").bind(item).first()).toBeNull();
  });

  it("empties Recently deleted from a session", async () => {
    const { owner, c } = await setup("Emptied");
    await call("DELETE", `/collections/${c.id}`, { headers: owner.headers });
    expect((await call("DELETE", "/me/deleted", { headers: await session(owner.id) })).status).toBe(204);
    expect(await deletedList(owner.headers)).toEqual([]);
  });
});

describe("the daily cron", () => {
  it("purges Recently deleted past 30 days and prunes expired sessions, sign-in tokens, and OAuth codes", async () => {
    const { owner, c, items } = await setup("Cron");
    await call("DELETE", `/collections/${c.id}/items/${items[0]!.id}`, { headers: owner.headers });
    const fresh = (await call("POST", "/collections", { headers: owner.headers, body: { title: "Fresh" } })).json;
    await call("DELETE", `/collections/${fresh.id}`, { headers: owner.headers });
    // The collection went 31 days ago; the fresh one went just now.
    await env.DB.prepare("UPDATE trash SET deleted_at = ? WHERE id = ?").bind(new Date(Date.now() - 31 * DAY).toISOString(), items[0]!.id).run();

    const past = new Date(Date.now() - DAY).toISOString();
    const future = new Date(Date.now() + DAY).toISOString();
    const now = nowIso();
    const [oldSession, newSession, oldLogin, newLogin, oldCode, newCode] = [ulid(), ulid(), ulid(), ulid(), ulid(), ulid()];
    await env.DB.batch([
      env.DB.prepare("INSERT INTO session (id, person_id, created_at, expires_at) VALUES (?, ?, ?, ?), (?, ?, ?, ?)").bind(oldSession, owner.id, now, past, newSession, owner.id, now, future),
      env.DB.prepare("INSERT INTO login_token (id, email, created_at, expires_at) VALUES (?, 'a@example.com', ?, ?), (?, 'a@example.com', ?, ?)").bind(oldLogin, now, past, newLogin, now, future),
      env.DB.prepare(
        "INSERT INTO oauth_code (id, client_id, person_id, scopes, redirect_uri, code_challenge, created_at, expires_at) VALUES (?, 'personal', ?, 'read', 'x', 'x', ?, ?), (?, 'personal', ?, 'read', 'x', 'x', ?, ?)",
      ).bind(oldCode, owner.id, now, past, newCode, owner.id, now, future),
    ]);

    const ctx = createExecutionContext();
    await scheduled(createScheduledController({ scheduledTime: Date.now(), cron: "17 4 * * *" }), env, ctx);
    await waitOnExecutionContext(ctx);

    const ids = (await deletedList(owner.headers)).map((x) => x.id);
    expect(ids).not.toContain(items[0]!.id);
    expect(ids).toContain(fresh.id);
    const left = await env.DB.prepare("SELECT count(*) AS n FROM trash_row WHERE trash_id = ?").bind(items[0]!.id).first<{ n: number }>();
    expect(left!.n).toBe(0);
    const exists = async (table: string, id: string) => (await env.DB.prepare(`SELECT 1 AS x FROM ${table} WHERE id = ?`).bind(id).first()) !== null;
    expect(await exists("session", oldSession)).toBe(false);
    expect(await exists("session", newSession)).toBe(true);
    expect(await exists("login_token", oldLogin)).toBe(false);
    expect(await exists("login_token", newLogin)).toBe(true);
    expect(await exists("oauth_code", oldCode)).toBe(false);
    expect(await exists("oauth_code", newCode)).toBe(true);

    // Thirty-one days on, the fresh one goes too.
    const later = createExecutionContext();
    await scheduled(createScheduledController({ scheduledTime: Date.now() + 31 * DAY, cron: "17 4 * * *" }), env, later);
    await waitOnExecutionContext(later);
    const gone = await env.DB.prepare("SELECT count(*) AS n FROM trash WHERE id = ?").bind(fresh.id).first<{ n: number }>();
    expect(gone!.n).toBe(0);
  });
});
