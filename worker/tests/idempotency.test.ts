import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { mcpApp } from "../src/mcp/server";
import { LIST_MEDIA_TYPE } from "../src/entities/types";
import { call, makePerson, type Json } from "./helpers";

// Idempotency-Key on creates (plans/62 decision 8, phase 6 item 6.1): a
// retry with the same key from the same person within 24 hours returns the
// first answer and writes nothing.

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const mcp = mcpApp({ listen: { pollMs: 50, maxMs: 2000 } });
let nextId = 1;
async function tool(headers: Record<string, string>, name: string, args: Json) {
  const res = await mcp.request("http://x/", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method: "tools/call", params: { name, arguments: args } }) }, { ...env, SESSION_SECRET: "idem-test" }, ctx);
  return ((await res.json()) as { result: { structuredContent?: Json; isError?: boolean; content: { text: string }[] } }).result;
}

async function collectionsTitled(ownerId: string, title: string) {
  const row = await env.DB.prepare("SELECT count(*) AS n FROM entity WHERE media_type = ? AND owner_id = ? AND json_extract(body, '$.title') = ?").bind(LIST_MEDIA_TYPE, ownerId, title).first<{ n: number }>();
  return row!.n;
}

describe("Idempotency-Key", () => {
  it("two create_collection calls over MCP with one key make one row", async () => {
    const p = await makePerson("idem-mcp");
    const first = await tool(p.headers, "create_collection", { title: "Retried", idempotency_key: "k-mcp-1" });
    const second = await tool(p.headers, "create_collection", { title: "Retried", idempotency_key: "k-mcp-1" });
    expect(first.isError).toBeFalsy();
    expect(second.structuredContent!.id).toBe(first.structuredContent!.id);
    expect(await collectionsTitled(p.id, "Retried")).toBe(1);
    // Without a key, a second call is a second collection.
    await tool(p.headers, "create_collection", { title: "Retried" });
    expect(await collectionsTitled(p.id, "Retried")).toBe(2);
  });

  it("replays the first answer over HTTP and marks it", async () => {
    const p = await makePerson("idem-http");
    const headers = { ...p.headers, "Idempotency-Key": "k-http-1" };
    const a = await call("POST", "/collections", { headers, body: { title: "Once" } });
    const b = await call("POST", "/collections", { headers, body: { title: "Once" } });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(b.json.id).toBe(a.json.id);
    expect(b.headers.get("idempotent-replayed")).toBe("true");
    expect(a.headers.get("idempotent-replayed")).toBeNull();
    expect(await collectionsTitled(p.id, "Once")).toBe(1);
  });

  it("refuses the same key on a different request, and keys belong to one person", async () => {
    const p = await makePerson("idem-diff");
    const q = await makePerson("idem-other");
    await call("POST", "/collections", { headers: { ...p.headers, "Idempotency-Key": "shared" }, body: { title: "First" } });
    const reused = await call("POST", "/collections", { headers: { ...p.headers, "Idempotency-Key": "shared" }, body: { title: "Second" } });
    expect(reused.status).toBe(422);
    expect(reused.json.error).toBe("idempotency_key_reused");
    expect(await collectionsTitled(p.id, "Second")).toBe(0);
    const other = await call("POST", "/collections", { headers: { ...q.headers, "Idempotency-Key": "shared" }, body: { title: "First" } });
    expect(other.status).toBe(201);
    expect(await collectionsTitled(q.id, "First")).toBe(1);
  });

  it("frees the key when the first request fails, and forgets it after 24 hours", async () => {
    const p = await makePerson("idem-fail");
    const headers = { ...p.headers, "Idempotency-Key": "k-fail" };
    const failed = await call("POST", "/comments", { headers, body: { target_kind: "collection", target_id: "01HZZZZZZZZZZZZZZZZZZZZZZZ", body: "hello" } });
    expect(failed.status).toBe(404);
    const col = await call("POST", "/collections", { headers, body: { title: "After a failure" } });
    expect(col.status).toBe(201);

    await env.DB.prepare("UPDATE idempotency_key SET created_at = ? WHERE person_id = ?").bind(new Date(Date.now() - 25 * 3600_000).toISOString(), p.id).run();
    const later = await call("POST", "/collections", { headers, body: { title: "After a failure" } });
    expect(later.status).toBe(201);
    expect(later.json.id).not.toBe(col.json.id);
    expect(await collectionsTitled(p.id, "After a failure")).toBe(2);
  });

  it("covers comments: one key, one comment", async () => {
    const p = await makePerson("idem-comment");
    const col = await call("POST", "/collections", { headers: p.headers, body: { title: "Talk" } });
    const headers = { ...p.headers, "Idempotency-Key": "k-comment" };
    const body = { target_kind: "collection", target_id: col.json.id, body: "Once only" };
    const a = await call("POST", "/comments", { headers, body });
    const b = await call("POST", "/comments", { headers, body });
    expect(a.status).toBe(201);
    expect(b.json.id).toBe(a.json.id);
    const n = await env.DB.prepare("SELECT count(*) AS n FROM relation WHERE kind = 'comment' AND author_id = ?").bind(p.id).first<{ n: number }>();
    expect(n!.n).toBe(1);
  });

  it("refuses a key that is not visible ASCII", async () => {
    const p = await makePerson("idem-bad");
    const res = await call("POST", "/collections", { headers: { ...p.headers, "Idempotency-Key": "has space" }, body: { title: "x" } });
    expect(res.status).toBe(400);
  });
});

describe("limits in the spec", () => {
  it("caps a collection's title at 80 and description at 280, and a comment at 2,000", async () => {
    const p = await makePerson("limits");
    expect((await call("POST", "/collections", { headers: p.headers, body: { title: "t".repeat(81) } })).status).toBe(400);
    expect((await call("POST", "/collections", { headers: p.headers, body: { title: "ok", description: "d".repeat(281) } })).status).toBe(400);
    const col = await call("POST", "/collections", { headers: p.headers, body: { title: "t".repeat(80), description: "d".repeat(280) } });
    expect(col.status).toBe(201);
    expect((await call("PATCH", `/collections/${col.json.id}`, { headers: p.headers, body: { title: "t".repeat(81) } })).status).toBe(400);
    expect((await call("PATCH", `/collections/${col.json.id}`, { headers: p.headers, body: { description: "d".repeat(281) } })).status).toBe(400);
    expect((await call("POST", "/comments", { headers: p.headers, body: { target_kind: "collection", target_id: col.json.id, body: "c".repeat(2001) } })).status).toBe(400);
    expect((await call("POST", "/comments", { headers: p.headers, body: { target_kind: "collection", target_id: col.json.id, body: "c".repeat(2000) } })).status).toBe(201);
  });
});
