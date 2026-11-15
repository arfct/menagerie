import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import tools from "@menagerie/spec/tools.json";
import operations from "@menagerie/spec/operations.json";
import { mcpApp } from "../src/mcp/server";
import { LD_JSON } from "../src/entities/types";
import { call, makeAgentToken, makePerson, type Json } from "./helpers";

// Issue #221's exit test (plans/62, decision 4): agents cannot do permanent
// operations, and with nothing left to confirm the gate is gone. No tool's
// operation is permanent; revoke's `all` is not the tool's; a delete over MCP
// goes to Recently deleted, and restore brings it back.

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const mcp = mcpApp();

let nextId = 1;
async function rpc(headers: Record<string, string>, method: string, params?: Record<string, unknown>) {
  const res = await mcp.request("http://x/", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }) }, env, ctx);
  return (await res.json()) as { result?: Json; error?: Json };
}
const tool = async (headers: Record<string, string>, name: string, args: Json) => (await rpc(headers, "tools/call", { name, arguments: args })).result!;

// Every tool that deletes, removes, or revokes, and why it may be one: it can be undone.
const ALLOWED: Record<string, string> = {
  delete_collection: "goes to Recently deleted",
  remove_item: "goes to Recently deleted",
  remove_items: "goes to Recently deleted",
  remove_anchor: "add_anchor puts it back",
  unfollow_collection: "follow_collection",
  rerank: "the thing is ranked again",
  undo_comparison: "compare again",
  unlike_comment: "like_comment",
  unlike_item: "like_item",
  unheart: "heart",
  revoke: "one grant; grant puts it back (all access is web only)",
  remove_friend: "add_friend",
  unblock: "block",
  remove_from_group: "add_to_group",
  // These three cannot be undone, but they are minor and stay as MCP tools by the owner's decision (2026-11-15).
  delete_comment: "stays by the owner's decision: a comment's text does not come back",
  delete_group: "stays by the owner's decision: the group's members and grants do not come back",
  revoke_link: "stays by the owner's decision: the old link's key does not come back",
};
// The operations decision 4 names as permanent: web app only.
const PERMANENT = ["deleteAccount", "emptyDeleted", "purgeDeleted"];

describe("MCP: no permanent operations, no confirmation gate (#221)", () => {
  it("lists no tool whose operation is permanent", async () => {
    const p = await makePerson("lister");
    const listed = ((await rpc(p.headers, "tools/list")).result!.tools as Json[]).map((t) => t.name as string);
    const byOp = new Map((operations as { operationId: string; method: string }[]).map((o) => [o.operationId, o]));
    const destructive = tools.filter((t) => byOp.get(t.operationId)!.method === "DELETE" || /^(delete|remove|revoke|purge|empty)/.test(t.name)).map((t) => t.name);
    expect(destructive.filter((n) => !(n in ALLOWED))).toEqual([]);
    for (const op of PERMANENT) expect(tools.some((t) => t.operationId === op), op).toBe(false);
    expect(listed).not.toContain("purge_deleted");
    expect(listed).toContain("restore");
    expect(listed).toContain("list_deleted");
    for (const t of (await rpc(p.headers, "tools/list")).result!.tools as Json[]) {
      const props = Object.keys(((t.inputSchema as Json).properties as Json) ?? {});
      expect(props, t.name as string).not.toContain("confirm");
      expect(props, t.name as string).not.toContain("requestState");
    }
  });

  it("refuses revoke with all: true as an unknown argument, and leaves the grants", async () => {
    const p = await makePerson("revoker");
    const friend = await makePerson("friend");
    const agent = await makeAgentToken(p.id, "Revoker", "read write:collections share");
    const c = (await tool(agent.headers, "create_collection", { title: "Kept shared" })).structuredContent as Json;
    expect((await tool(agent.headers, "grant", { id: c.id, principal_kind: "person", principal_id: friend.handle, role: "view" })).isError).toBeFalsy();
    const all = await tool(agent.headers, "revoke", { id: c.id, all: true });
    expect(all.isError).toBe(true);
    expect((all.content as Json[])[0]!.text).toMatch(/doesn't take `all`/);
    expect(((await call("GET", `/collections/${c.id}/acl`, { headers: p.headers })).json.grants as Json[]).length).toBe(1);
    // The REST route keeps `all` for the web app and refuses it to an agent's token.
    expect((await call("DELETE", `/collections/${c.id}/grants`, { headers: agent.headers, body: { all: true } })).status).toBe(403);
  });

  it("refuses the old confirm and requestState arguments", async () => {
    const p = await makePerson("old-host");
    const agent = await makeAgentToken(p.id, "Old host", "read write:collections share");
    const c = (await tool(agent.headers, "create_collection", { title: "Old style" })).structuredContent as Json;
    const r = await tool(agent.headers, "delete_collection", { id: c.id, confirm: true });
    expect(r.isError).toBe(true);
    expect((r.content as Json[])[0]!.text).toMatch(/doesn't take `confirm`/);
    expect((await call("GET", `/collections/${c.id}`, { headers: p.headers })).status).toBe(200);
  });

  it("makes a collection public without asking", async () => {
    const p = await makePerson("publisher");
    const agent = await makeAgentToken(p.id, "Publisher", "read write:collections share");
    const c = (await tool(agent.headers, "create_collection", { title: "Open" })).structuredContent as Json;
    const r = await tool(agent.headers, "grant", { id: c.id, principal_kind: "public", role: "view" });
    expect(r.status).toBeUndefined();
    expect(r.structuredContent).toMatchObject({ principal_kind: "public", role: "view" });
    expect((await call("GET", `/collections/${c.id}`)).status).toBe(200);
  });

  it("deletes a collection to Recently deleted over MCP, and restore brings it back", async () => {
    const p = await makePerson("mcp-deleter");
    const agent = await makeAgentToken(p.id, "Deleter", "read write:collections share");
    const c = (await tool(agent.headers, "create_collection", { title: "Short lived" })).structuredContent as Json;
    const place = (await call("POST", "/entities", { headers: p.headers, body: { media_type: LD_JSON, subtype: "Place", body: '{"name":"Kept place"}', title: "Kept place" } })).json.id;
    await tool(agent.headers, "add_items", { id: c.id, items: [{ entity_id: place, note: "keep me" }] });
    const del = await tool(agent.headers, "delete_collection", { id: c.id });
    expect(del.status).toBeUndefined();
    expect(del.isError).toBeFalsy();
    expect((await call("GET", `/collections/${c.id}`, { headers: p.headers })).status).toBe(404);
    const listed = (await tool(agent.headers, "list_deleted", {})).structuredContent as Json;
    expect((listed.items as Json[]).map((i) => i.id)).toContain(c.id);
    const restored = await tool(agent.headers, "restore", { id: c.id });
    expect(restored.isError).toBeFalsy();
    const back = await call("GET", `/collections/${c.id}`, { headers: p.headers });
    expect(back.status).toBe(200);
    expect((back.json.items as Json[])[0]).toMatchObject({ note: "keep me" });
    // An agent cannot purge through the API either.
    await tool(agent.headers, "delete_collection", { id: c.id });
    expect((await call("DELETE", `/me/deleted/${c.id}`, { headers: agent.headers })).status).toBe(403);
    expect((await call("DELETE", "/me/deleted", { headers: agent.headers })).status).toBe(403);
  });
});
