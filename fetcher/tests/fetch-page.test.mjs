import { strict as assert } from "node:assert";
import net from "node:net";
import { describe, it } from "node:test";
import zlib from "node:zlib";
import { APPLE_USER_AGENT, fetchable, fetchPage, readHtml } from "../src/fetch-page.mjs";
import { nodeTransport } from "../src/transport.mjs";

// Plan 39: the fetcher sends Apple's link-preview request, header for header
// and in order, follows redirects under the address guard, and reads the
// tags a link preview reads.

/** A bare HTTP server that records each raw request and answers from `routes`. */
function rawServer(routes) {
  const seen = [];
  const server = net.createServer((socket) => {
    // A client that stops reading at its cap resets the connection; that is expected.
    socket.on("error", () => undefined);
    let data = "";
    socket.on("data", (chunk) => {
      data += chunk.toString("latin1");
      if (!data.includes("\r\n\r\n")) return;
      const head = data.split("\r\n\r\n")[0];
      seen.push(head);
      const path = head.split(" ")[1];
      const answer = routes[path] ?? { status: 404, body: "" };
      const body = answer.body instanceof Buffer ? answer.body : Buffer.from(answer.body ?? "");
      const headers = { "Content-Length": body.length, Connection: "close", ...(answer.headers ?? {}) };
      socket.write(`HTTP/1.1 ${answer.status} X\r\n${Object.entries(headers).map(([k, v]) => `${k}: ${v}`).join("\r\n")}\r\n\r\n`);
      socket.end(body);
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, seen, base: `http://127.0.0.1:${server.address().port}` })));
}

const PAGE = `<!doctype html><html><head><title>Ignored &amp; title</title>
<meta property="og:title" content="DeLaurenti Food &amp; Wine · 4.7★(702) · Gourmet grocery store">
<meta property="og:image" content="/photo.jpg"><meta name="description" content="1435 1st Ave">
<link rel="canonical" href="/place"><link rel="apple-touch-icon" href="/icon.png">
<script type="application/ld+json">{"@type":"Store","name":"DeLaurenti"}</script></head><body></body></html>`;

describe("the request", () => {
  it("goes out with Host first, then Apple's headers in Apple's order", async () => {
    const { server, seen, base } = await rawServer({ "/": { status: 200, body: "<title>x</title>", headers: { "Content-Type": "text/html" } } });
    try {
      // The guard refuses loopback, so the transport is called as fetchPage calls it.
      await nodeTransport(`${base}/`, { headers: (await import("../src/fetch-page.mjs")).APPLE_HEADERS, signal: AbortSignal.timeout(3000) }).then((r) => r.text());
      const names = seen[0].split("\r\n").slice(1).map((l) => l.split(":")[0]);
      assert.deepEqual(names, ["Host", "Sec-Fetch-Dest", "User-Agent", "Upgrade-Insecure-Requests", "Accept", "Sec-Fetch-Site", "Sec-Fetch-Mode", "Accept-Language", "Priority", "Accept-Encoding", "Connection"]);
      assert.match(seen[0], new RegExp(`User-Agent: ${APPLE_USER_AGENT.replace(/[()./]/g, "\\$&")}`));
    } finally {
      server.close();
    }
  });
});

describe("fetchPage", () => {
  /** fetchPage with the guard passed: the transport is pointed at a local server under a public-looking name. */
  async function viaLocal(routes, url, opts = {}) {
    const { server, base } = await rawServer(routes);
    const local = (u, init) => nodeTransport(u.replace(/^https?:\/\/[^/]+/, base), init);
    try {
      return await fetchPage(url, { fetcher: local, ...opts });
    } finally {
      server.close();
    }
  }

  it("follows redirects and reads the tags a link preview reads, through gzip", async () => {
    const got = await viaLocal({
      "/short": { status: 302, headers: { Location: "https://shop.example/long" } },
      "/long": { status: 200, body: zlib.gzipSync(PAGE), headers: { "Content-Type": "text/html; charset=utf-8", "Content-Encoding": "gzip" } },
    }, "https://shop.example/short", { includeHtml: true });
    assert.equal(got.final_url, "https://shop.example/long");
    assert.equal(got.status, 200);
    assert.equal(got.title, "DeLaurenti Food & Wine · 4.7★(702) · Gourmet grocery store");
    assert.equal(got.description, "1435 1st Ave");
    assert.deepEqual(got.images, ["https://shop.example/photo.jpg"]);
    assert.equal(got.canonical_url, "https://shop.example/place");
    assert.deepEqual(got.icons, ["https://shop.example/icon.png"]);
    assert.deepEqual(got.jsonld, [{ "@type": "Store", name: "DeLaurenti" }]);
    assert.match(got.html, /og:title/);
  });

  it("refuses internal addresses, at the start and after a redirect, and long chains", async () => {
    assert.equal((await fetchPage("http://127.0.0.1/")).error, "refused");
    assert.equal((await fetchPage("http://169.254.169.254/latest/meta-data")).error, "refused");
    assert.equal((await fetchPage("ftp://example.com/")).error, "refused");
    const bounced = await viaLocal({ "/": { status: 302, headers: { Location: "http://10.0.0.1/admin" } } }, "https://public.example/");
    assert.equal(bounced.error, "refused");
    const loop = await viaLocal({ "/a": { status: 302, headers: { Location: "https://public.example/a" } } }, "https://public.example/a");
    assert.equal(loop.error, "redirects");
    assert.equal(fetchable("https://user:pw@example.com/"), false);
  });

  it("answers an image or other non-HTML without reading it as a page", async () => {
    const got = await viaLocal({ "/i.png": { status: 200, body: Buffer.from([0x89, 0x50]), headers: { "Content-Type": "image/png" } } }, "https://cdn.example/i.png");
    assert.deepEqual(got.images, ["https://cdn.example/i.png"]);
    assert.equal(got.title, null);
  });

  it("passes a JSON answer on as text only when the body is asked for (a Maps list, issue #107)", async () => {
    const json = { "/l": { status: 200, body: ")]}'\n[[[\"abc\"]]]", headers: { "Content-Type": "application/json; charset=UTF-8" } } };
    const asked = await viaLocal(json, "https://www.google.com/l", { includeHtml: true });
    assert.equal(asked.text, ")]}'\n[[[\"abc\"]]]");
    assert.equal(asked.content_type, "application/json");
    const unasked = await viaLocal(json, "https://www.google.com/l");
    assert.equal(unasked.text, undefined);
  });

  it("reads a page as far as the byte cap", async () => {
    const big = PAGE.replace("<body></body>", `<body>${"x".repeat(50_000)}</body>`);
    const got = await viaLocal({ "/": { status: 200, body: big, headers: { "Content-Type": "text/html" } } }, "https://big.example/", { maxBytes: 4096 });
    assert.equal(got.title, "DeLaurenti Food & Wine · 4.7★(702) · Gourmet grocery store");
  });
});

describe("readHtml", () => {
  it("keeps the first of each tag and drops script URLs", () => {
    const got = readHtml('<meta property="og:title" content="A"><meta property="og:title" content="B"><meta property="og:image" content="javascript:alert(1)">', "https://x.example/");
    assert.equal(got.meta["og:title"], "A");
    assert.deepEqual(got.images, []);
  });
});
