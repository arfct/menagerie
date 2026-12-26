import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

// The render origin's headers (render/src/index.ts): the gallery page's
// policy is its own, and the frame page's is as it was.

const { buildSync } = createRequire(import.meta.url)("esbuild");
const { outputFiles } = buildSync({ entryPoints: [fileURLToPath(new URL("../../render/src/index.ts", import.meta.url))], bundle: true, format: "esm", write: false });
const worker = (await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`)).default;

const get = (path, { status = 200, method = "GET" } = {}) =>
  worker.fetch(new Request(`https://render.example${path}`, { method }), { ASSETS: { fetch: async () => new Response("x", { status }) }, FRAME_ANCESTORS: "https://menagerie.fyi" });

test("the gallery page may run its own script and WebAssembly and reach nothing else", async () => {
  const res = await get("/gallery");
  assert.equal(
    res.headers.get("Content-Security-Policy"),
    "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src blob:; connect-src 'self' blob:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
  );
  assert.equal(res.headers.get("Cache-Control"), "no-cache");
  assert.equal((await get("/gallery", { method: "POST" })).status, 405);
});

test("its files are kept for good, and a missing one is not", async () => {
  assert.match((await get("/gallery-files/page-0123.js")).headers.get("Cache-Control"), /immutable/);
  assert.doesNotMatch((await get("/gallery-files/gone.js", { status: 404 })).headers.get("Cache-Control"), /immutable/);
});

test("the frame page gains nothing from it", async () => {
  const csp = (await get("/")).headers.get("Content-Security-Policy");
  assert.match(csp, /script-src 'self' 'unsafe-inline' blob:;/);
  assert.doesNotMatch(csp, /wasm/);
  assert.match(csp, /frame-ancestors https:\/\/menagerie\.fyi$/);
});
