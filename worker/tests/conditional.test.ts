import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { call } from "./helpers";

// Conditional requests on the two registries an app keeps a copy of
// (plans/76, row 4): the ETag is of the body, so it changes when the body does.

describe.each(["/types", "/renderers"])("GET %s", (path) => {
  it("answers 304 with no body to the ETag it gave, and 200 to any other", async () => {
    const first = await call("GET", path);
    expect(first.status).toBe(200);
    const etag = first.headers.get("etag")!;
    expect(etag).toMatch(/^(W\/)?"[^"]+"$/);
    const again = await call("GET", path, { headers: { "if-none-match": etag } });
    expect(again.status).toBe(304);
    expect(again.text).toBe("");
    expect(again.headers.get("etag")).toBe(etag);
    expect(again.headers.get("cache-control")).toBe(first.headers.get("cache-control"));
    // A list, and the weak form an intermediary that compressed the body sends back.
    expect((await call("GET", path, { headers: { "if-none-match": `"other", W/${etag.replace(/^W\//, "")}` } })).status).toBe(304);
    const stale = await call("GET", path, { headers: { "if-none-match": '"other"' } });
    expect(stale.status).toBe(200);
    expect(stale.text).toBe(first.text);
  });
});

it("gives each render origin's registry its own ETag", async () => {
  const other = { ...env, RENDER_ORIGIN: "https://render.other.test" } as unknown as typeof env;
  const here = (await call("GET", "/renderers")).headers.get("etag")!;
  expect(here).toBeTruthy();
  const there = await call("GET", "/renderers", { env: other, headers: { "if-none-match": here } });
  expect(there.status).toBe(200);
  expect(there.text).toContain("https://render.other.test");
  expect(there.headers.get("etag")).not.toBe(here);
});
