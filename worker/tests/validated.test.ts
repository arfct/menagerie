import { env } from "cloudflare:test";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { ApiEnv } from "../src/api";
import { validated } from "../src/api/spec";

// Exercises the middleware against real operations in the spec.
const app = new Hono<ApiEnv>();
app.post("/entities/resolve", validated("resolveEntity"), (c) => c.json(c.var.validated.body));
app.get("/entities/search", validated("searchEntities"), (c) => c.json(c.var.validated.query));
app.get("/collections/:id", validated("getCollection"), (c) => c.json(c.var.validated.params));
app.get("/friends/map", validated("friendsMap"), (c) => c.json(c.var.validated.query));

const json = (body: unknown) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const ULID = "01J8Z3A9K7QWERTYUIOPASDFGH".replace(/[ILOU]/g, "7");

describe("validated()", () => {
  it("throws at startup for an unknown operationId", () => {
    expect(() => validated("nope")).toThrow(/No operation nope/);
  });

  it("passes a valid body through", async () => {
    const res = await app.request("/entities/resolve", json({ type: "application/ld+json", hint: { text: "Sey Coffee" } }), env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ type: "application/ld+json", hint: { text: "Sey Coffee" } });
  });

  it("rejects a body missing a required field", async () => {
    const res = await app.request("/entities/resolve", json({ type: "application/ld+json" }), env);
    expect(res.status).toBe(400);
    const body = await res.json<{ error: string }>();
    expect(body.error).toBe("invalid");
  });

  it("rejects a missing required body", async () => {
    const res = await app.request("/entities/resolve", { method: "POST" }, env);
    expect(res.status).toBe(400);
  });

  it("rejects malformed JSON", async () => {
    const res = await app.request("/entities/resolve", { method: "POST", headers: { "content-type": "application/json" }, body: "{" }, env);
    expect(res.status).toBe(400);
  });

  it("requires q on search and coerces query types", async () => {
    expect((await app.request("/entities/search", {}, env)).status).toBe(400);
    const res = await app.request("/friends/map?radius_m=500&include_me=false&near=40.68,-73.97", {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ radius_m: 500, include_me: false, near: "40.68,-73.97" });
  });

  it("rejects a query value outside its schema", async () => {
    expect((await app.request("/friends/map?radius_m=10", {}, env)).status).toBe(400);
    expect((await app.request("/friends/map?near=brooklyn", {}, env)).status).toBe(400);
  });

  it("answers 404 for a path param that is not an id", async () => {
    expect((await app.request("/collections/not-a-ulid", {}, env)).status).toBe(404);
    expect((await app.request(`/collections/${ULID}`, {}, env)).status).toBe(200);
  });
});
