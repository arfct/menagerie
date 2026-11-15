import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import tools from "@menagerie/spec/tools.json";
import { mcpApp } from "../src/mcp/server";
import { pathForUri } from "../src/mcp/resources";
import { LD_JSON } from "../src/entities/types";
import { call, makeAgentToken, makePerson, type Json } from "./helpers";

// Step 6's exit test: a host connects, calls resolve_entity then add_items,
// and the activity log shows the write "via" the client. Plus confirmation,
// scopes, resources, prompts, and a listen stream that reports a change.

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const withSecret = { ...env, SESSION_SECRET: "mcp-test" };
const mcp = mcpApp({ listen: { pollMs: 50, maxMs: 2000 } });

let nextId = 1;
async function rpc(headers: Record<string, string>, method: string, params?: Record<string, unknown>, e: typeof env = withSecret) {
  const res = await mcp.request("http://x/", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }) }, e, ctx);
  return { status: res.status, headers: res.headers, body: (await res.json()) as { result?: Json; error?: Json } };
}

describe("MCP server", () => {
  it("refuses without a token and points at the protected resource metadata", async () => {
    const res = await mcp.request("http://x/", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }, withSecret, ctx);
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toMatch(/resource_metadata=".*\/\.well-known\/oauth-protected-resource"/);
  });

  it("negotiates the protocol version and lists the spec's tools", async () => {
    const p = await makePerson("host");
    const init = await rpc(p.headers, "initialize", { protocolVersion: "2026-07-28", capabilities: {}, clientInfo: { name: "test", version: "0" } });
    expect(init.body.result).toMatchObject({ protocolVersion: "2026-07-28", serverInfo: { name: "menagerie", title: "Menagerie" } });
    const older = await rpc(p.headers, "initialize", { protocolVersion: "2025-11-25" });
    expect(older.body.result!.protocolVersion).toBe("2025-11-25");
    const unknown = await rpc(p.headers, "initialize", { protocolVersion: "2019-01-01" });
    expect(unknown.body.result!.protocolVersion).toBe("2026-07-28");
    const list = await rpc(p.headers, "tools/list");
    const names = (list.body.result!.tools as Json[]).map((t) => t.name).sort();
    expect(names).toEqual(tools.map((t) => t.name).sort());
    expect((await rpc(p.headers, "ping")).body.result).toEqual({});
    expect((await rpc(p.headers, "nope/method")).body.error!.code).toBe(-32601);
  });

  it("answers a standalone SSE GET with 405 and a plain GET with the info document", async () => {
    const p = await makePerson("sse");
    const sse = await mcp.request("http://x/", { headers: { ...p.headers, accept: "text/event-stream" } }, withSecret, ctx);
    expect(sse.status).toBe(405);
    const info = await mcp.request("http://x/", { headers: p.headers }, withSecret, ctx);
    expect(await info.json()).toMatchObject({ transport: "streamable-http" });
  });

  it("an agent resolves, adds, and shows up as via in the log", async () => {
    const p = await makePerson("owner");
    const agent = await makeAgentToken(p.id, "Assistant", "read write:collections");
    await call("POST", "/entities", { headers: p.headers, body: { media_type: LD_JSON, subtype: "Place", body: '{"name":"Ramen spot"}', title: "Ramen Spot", aliases: ["google-place:RAMEN"] } });
    const created = await rpc(agent.headers, "tools/call", { name: "create_collection", arguments: { title: "Tokyo" } });
    expect(created.body.result!.isError).toBeUndefined();
    const collection = created.body.result!.structuredContent as Json;
    expect(collection.url).toBe(`http://localhost:5173/@${p.handle}/tokyo`);
    const resolved = await rpc(agent.headers, "tools/call", { name: "resolve_entity", arguments: { type: LD_JSON, hint: { uri: "google-place:RAMEN" } } });
    const candidates = (resolved.body.result!.structuredContent as Json).candidates as Json[];
    expect(candidates[0]!.confidence).toBe(1);
    const added = await rpc(agent.headers, "tools/call", { name: "add_items", arguments: { id: collection.id, items: [{ entity_id: candidates[0]!.entity_id, note: "from the group chat" }] } });
    const result = added.body.result!.structuredContent as Json;
    expect((result.added as Json[])[0]).toMatchObject({ note: "from the group chat", via: "Assistant" });
    const activity = await call("GET", `/collections/${collection.id}/activity`, { headers: p.headers });
    expect((activity.json.items as Json[])[0]).toMatchObject({ verb: "added", via: "Assistant", actor: { id: p.id } });
  });

  it("hides tools the token cannot use and refuses to call them", async () => {
    const p = await makePerson("scoped");
    const reader = await makeAgentToken(p.id, "Reader", "read");
    const list = await rpc(reader.headers, "tools/list");
    const names = (list.body.result!.tools as Json[]).map((t) => t.name);
    expect(names).toContain("get_collection");
    expect(names).not.toContain("create_collection");
    const attempt = await rpc(reader.headers, "tools/call", { name: "create_collection", arguments: { title: "x" } });
    expect(attempt.body.result!.isError).toBe(true);
    expect((attempt.body.result!.content as Json[])[0]!.text).toMatch(/write:collections/);
  });

  it("returns input_required for a public grant and completes on retry with requestState", async () => {
    const p = await makePerson("sharer");
    const agent = await makeAgentToken(p.id, "Sharer", "read write:collections share");
    const collection = (await rpc(agent.headers, "tools/call", { name: "create_collection", arguments: { title: "Soon public" } })).body.result!.structuredContent as Json;
    const first = await rpc(agent.headers, "tools/call", { name: "grant", arguments: { id: collection.id, principal_kind: "public", role: "view" } });
    expect(first.body.result!.status).toBe("input_required");
    const state = first.body.result!.requestState as string;
    expect(typeof state).toBe("string");
    // Nothing changed yet.
    expect((await call("GET", `/collections/${collection.id}`)).status).toBe(404);
    // A tampered or mismatched state is refused again.
    const tampered = await rpc(agent.headers, "tools/call", { name: "grant", arguments: { id: collection.id, principal_kind: "public", role: "edit", requestState: state } });
    expect(tampered.body.result!.status).toBe("input_required");
    const second = await rpc(agent.headers, "tools/call", { name: "grant", arguments: { id: collection.id, principal_kind: "public", role: "view", requestState: state } });
    expect(second.body.result!.status).toBeUndefined();
    expect(second.body.result!.structuredContent).toMatchObject({ principal_kind: "public", role: "view" });
    expect((await call("GET", `/collections/${collection.id}`)).status).toBe(200);
    // A friends grant needs no confirmation; delete_collection always does.
    const friends = await rpc(agent.headers, "tools/call", { name: "grant", arguments: { id: collection.id, principal_kind: "friends", role: "comment" } });
    expect(friends.body.result!.status).toBeUndefined();
    const del = await rpc(agent.headers, "tools/call", { name: "delete_collection", arguments: { id: collection.id } });
    expect(del.body.result!.status).toBe("input_required");
    const revokeAll = await rpc(agent.headers, "tools/call", { name: "revoke", arguments: { id: collection.id, all: true } });
    expect(revokeAll.body.result!.status).toBe("input_required");
    const revokeOne = await rpc(agent.headers, "tools/call", { name: "revoke", arguments: { id: collection.id, principal_kind: "friends" } });
    expect(revokeOne.body.result!.status).toBeUndefined();
  });

  it("asks before removing an item from a shared collection but not a private one", async () => {
    const p = await makePerson("remover");
    const agent = await makeAgentToken(p.id, "Remover", "read write:collections share");
    const mk = async (title: string) => (await rpc(agent.headers, "tools/call", { name: "create_collection", arguments: { title } })).body.result!.structuredContent as Json;
    const priv = await mk("Private");
    const shared = await mk("Shared");
    await rpc(agent.headers, "tools/call", { name: "create_link", arguments: { id: shared.id } });
    const place = (await call("POST", "/entities", { headers: p.headers, body: { media_type: LD_JSON, subtype: "Place", body: '{"name":"Rm"}', title: "Rm" } })).json.id;
    const a1 = ((await rpc(agent.headers, "tools/call", { name: "add_items", arguments: { id: priv.id, items: [{ entity_id: place }] } })).body.result!.structuredContent as Json).added as Json[];
    const a2 = ((await rpc(agent.headers, "tools/call", { name: "add_items", arguments: { id: shared.id, items: [{ entity_id: place }] } })).body.result!.structuredContent as Json).added as Json[];
    expect((await rpc(agent.headers, "tools/call", { name: "remove_item", arguments: { id: priv.id, item_id: a1[0]!.id } })).body.result!.status).toBeUndefined();
    expect((await rpc(agent.headers, "tools/call", { name: "remove_item", arguments: { id: shared.id, item_id: a2[0]!.id } })).body.result!.status).toBe("input_required");
    // A host without elicitation passes the person's agreement as confirm: true.
    const confirmed = await rpc(agent.headers, "tools/call", { name: "remove_item", arguments: { id: shared.id, item_id: a2[0]!.id, confirm: true } });
    expect(confirmed.body.result!.status).toBeUndefined();
    expect(confirmed.body.result!.isError).toBeFalsy();
    expect(((await call("GET", `/collections/${shared.id}`, { headers: p.headers })).json.items as Json[]).length).toBe(0);
  });

  it("revokes a person's grant by handle through the tool, with flat arguments", async () => {
    const p = await makePerson("granter");
    const other = await makePerson("grantee");
    const agent = await makeAgentToken(p.id, "Granter", "read write:collections share");
    const c = (await rpc(agent.headers, "tools/call", { name: "create_collection", arguments: { title: "Lent" } })).body.result!.structuredContent as Json;
    expect((await rpc(agent.headers, "tools/call", { name: "grant", arguments: { id: c.id, principal_kind: "person", principal_id: other.handle, role: "view" } })).body.result!.isError).toBeFalsy();
    expect(((await call("GET", `/collections/${c.id}/acl`, { headers: p.headers })).json.grants as Json[]).length).toBe(1);
    const revoked = await rpc(agent.headers, "tools/call", { name: "revoke", arguments: { id: c.id, principal_kind: "person", principal_id: other.handle } });
    expect(revoked.body.result!.isError).toBeFalsy();
    expect(revoked.body.result!.status).toBeUndefined();
    expect(((await call("GET", `/collections/${c.id}/acl`, { headers: p.headers })).json.grants as Json[]).length).toBe(0);
    // A grant that is not there is a 404, not an invalid body.
    const again = await rpc(agent.headers, "tools/call", { name: "revoke", arguments: { id: c.id, principal_kind: "person", principal_id: other.id } });
    expect(JSON.stringify(again.body.result)).toContain("not_found");
  });

  it("maps resource URIs and reads them through the API", async () => {
    expect(pathForUri("menagerie://me/saved")).toBe("/me/saved");
    expect(pathForUri("menagerie://collection/01J8Z3A9K7QWERTYASDFGH1234")).toBe("/collections/01J8Z3A9K7QWERTYASDFGH1234");
    expect(pathForUri("menagerie://person/ada")).toBe("/people/ada");
    expect(pathForUri("https://example.com/x")).toBeNull();
    // The scheme before it followed the domain is still read (plans/06).
    expect(pathForUri("collections://collection/01J8Z3A9K7QWERTYASDFGH1234")).toBe("/collections/01J8Z3A9K7QWERTYASDFGH1234");
    expect(pathForUri("collections://types")).toBe("/types");
    const p = await makePerson("reader");
    const c = (await call("POST", "/collections", { headers: p.headers, body: { title: "Readable" } })).json;
    const list = await rpc(p.headers, "resources/list");
    const uris = (list.body.result!.resources as Json[]).map((r) => r.uri);
    expect(uris).toContain("menagerie://me/saved");
    expect(uris).toContain(`menagerie://collection/${c.id}`);
    const read = await rpc(p.headers, "resources/read", { uri: `menagerie://collection/${c.id}` });
    const contents = (read.body.result!.contents as Json[])[0]!;
    expect(JSON.parse(contents.text as string).title).toBe("Readable");
    expect(uris.every((u) => String(u).startsWith("menagerie://"))).toBe(true);
    const old = await rpc(p.headers, "resources/read", { uri: `collections://collection/${c.id}` });
    expect(JSON.parse(((old.body.result!.contents as Json[])[0]!).text as string).title).toBe("Readable");
    const missing = await rpc(p.headers, "resources/read", { uri: "menagerie://collection/01J8Z3A9K7QWERTYASDFGH1234" });
    expect(missing.body.error!.code).toBe(-32002);
    const templates = await rpc(p.headers, "resources/templates/list");
    expect((templates.body.result!.resourceTemplates as { uriTemplate: string }[]).map((t) => t.uriTemplate)).toEqual(["menagerie://collection/{id}", "menagerie://entity/{id}", "menagerie://person/{handle}", "menagerie://types/{type}"]);
    expect((await rpc(p.headers, "resources/subscribe", { uri: "x" })).body.error!.code).toBe(-32601);
  });

  it("serves prompts", async () => {
    const p = await makePerson("prompter");
    const list = await rpc(p.headers, "prompts/list");
    expect((list.body.result!.prompts as Json[]).map((x) => x.name)).toEqual(["import_from", "rank_my", "plan_trip"]);
    const got = await rpc(p.headers, "prompts/get", { name: "rank_my", arguments: { category: "coffee" } });
    expect(((got.body.result!.messages as Json[])[0]!.content as Json).text).toMatch(/rank my coffee/);
    expect((await rpc(p.headers, "prompts/get", { name: "nope" })).body.error!.code).toBe(-32602);
  });

  it("streams a resources/updated notification when a subscribed collection changes", async () => {
    const p = await makePerson("listener");
    const c = (await call("POST", "/collections", { headers: p.headers, body: { title: "Watched" } })).json;
    const res = await mcp.request("http://x/", {
      method: "POST",
      headers: { ...p.headers, "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 99, method: "subscriptions/listen", params: { uris: [`menagerie://collection/${c.id}`, "menagerie://collection/01J8Z3A9K7QWERTYASDFGH1234"] } }),
    }, withSecret, ctx);
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buffer = "";
    const readUntil = async (pattern: RegExp) => {
      const deadline = Date.now() + 1500;
      while (!pattern.test(buffer) && Date.now() < deadline) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += dec.decode(value);
      }
      return pattern.test(buffer);
    };
    expect(await readUntil(/"id":99/)).toBe(true);
    expect(buffer).toContain(`"subscriptions":[{"uri":"menagerie://collection/${c.id}"}]`);
    await call("PATCH", `/collections/${c.id}`, { headers: p.headers, body: { title: "Watched, renamed" } });
    expect(await readUntil(/notifications\/resources\/updated/)).toBe(true);
    expect(buffer).toContain(`"uri":"menagerie://collection/${c.id}"`);
    await reader.cancel();
  });

  it("answers batches and ignores notifications", async () => {
    const p = await makePerson("batcher");
    const res = await mcp.request("http://x/", {
      method: "POST",
      headers: { ...p.headers, "content-type": "application/json" },
      body: JSON.stringify([{ jsonrpc: "2.0", method: "notifications/initialized" }, { jsonrpc: "2.0", id: 1, method: "ping" }, { jsonrpc: "2.0", id: 2, method: "prompts/list" }]),
    }, withSecret, ctx);
    const body = (await res.json()) as Json[];
    expect(body.map((r) => r.id)).toEqual([1, 2]);
    const onlyNotification = await mcp.request("http://x/", { method: "POST", headers: { ...p.headers, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) }, withSecret, ctx);
    expect(onlyNotification.status).toBe(202);
  });
});
