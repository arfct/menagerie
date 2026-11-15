import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { operations, type Operation } from "../src/api/spec";
import { call, makePerson } from "./helpers";

// Plan 62, decision 5 (#220): validated() enforces the spec. An operation not
// marked public in spec/openapi.yaml answers a signed-out caller 401, before
// it validates anything, so a route cannot forget its check. This walks every
// operation the API mounts, signed out, with path values that pass the
// operation's own schema.

const ULID = "01J8Z3A9K7QWERTYV7PASDFGH7";

function sample(name: string, schema: Record<string, unknown>): string {
  if (Array.isArray(schema.enum)) return String(schema.enum[0]);
  if (name === "handle") return "nobody-here";
  if (name === "slug") return "a-list";
  if (name === "token") return "abcdefghijklmnopqrstuvwx";
  if (name === "email") return "someone@example.com";
  if (name === "type") return "Place";
  return ULID;
}

function pathFor(op: Operation): string {
  let p = op.path;
  for (const prm of op.params.filter((x) => x.in === "path")) p = p.replace(`{${prm.name}}`, encodeURIComponent(sample(prm.name, prm.schema as Record<string, unknown>)));
  return p;
}

const apiOps = operations.filter((o) => o.mount === "api");

describe("scope is enforced from the spec", () => {
  it("every operation not marked public answers a signed-out caller 401", async () => {
    const wrong: string[] = [];
    for (const op of apiOps.filter((o) => !o.public)) {
      const res = await call(op.method, pathFor(op), op.method === "GET" || op.method === "DELETE" ? {} : { body: {} });
      if (res.status !== 401) wrong.push(`${op.operationId} ${op.method} ${op.path} -> ${res.status}`);
    }
    expect(wrong).toEqual([]);
  });

  it("search, people search, resolve, and lookup need sign-in", async () => {
    expect((await call("GET", "/entities/search?q=a")).status).toBe(401);
    expect((await call("GET", "/people?q=a")).status).toBe(401);
    expect((await call("GET", "/lookup?class=Person&q=a")).status).toBe(401);
    expect((await call("POST", "/entities/resolve", { body: { text: "x" } })).status).toBe(401);
    for (const id of ["searchEntities", "searchPeople", "resolveEntity", "lookupRecords"]) {
      expect(operations.find((o) => o.operationId === id)?.public, id).toBe(false);
    }
  });

  it("a token without the operation's scope answers 403, and one with it passes", async () => {
    const reader = await makePerson("scope-reader", "read");
    const denied = await call("POST", "/collections", { headers: reader.headers, body: { title: "Nope" } });
    expect(denied.status).toBe(403);
    const writer = await makePerson("scope-writer", "read write:collections");
    const ok = await call("POST", "/collections", { headers: writer.headers, body: { title: "Yes" } });
    expect(ok.status).toBe(201);
  });

  it("limits signed-out calls by address", async () => {
    const small = { ...env, RATE_LIMIT_SCALE: "0.005" } as unknown as typeof env; // 600 a minute becomes 3
    const headers = { "cf-connecting-ip": `203.0.113.${Math.floor(Math.random() * 200)}` };
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await call("GET", "/types", { headers, env: small })).status);
    expect(statuses).toEqual([200, 200, 200, 429]);
    // Another address, or a signed-in caller, is not held by that count.
    expect((await call("GET", "/types", { headers: { "cf-connecting-ip": "198.51.100.7" }, env: small })).status).toBe(200);
    const person = await makePerson("scope-limited");
    expect((await call("GET", "/types", { headers: { ...headers, ...person.headers }, env: small })).status).toBe(200);
  });

  it("signed out, a public operation does not answer 401 for want of a viewer", async () => {
    const wrong: string[] = [];
    for (const op of apiOps.filter((o) => o.public && o.method === "GET")) {
      // Listing collections signed out names an owner (a person's public page).
      const query = op.operationId === "listCollections" ? "?owner=nobody-here" : "";
      const res = await call(op.method, pathFor(op) + query);
      if (res.status === 401) wrong.push(`${op.operationId} -> 401`);
    }
    expect(wrong).toEqual([]);
  });
});
