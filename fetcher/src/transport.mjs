import http from "node:http";
import https from "node:https";
import { Readable } from "node:stream";
import zlib from "node:zlib";

// One request as Node's http module makes it, so the headers go out in the
// order given, with Host first as LinkPresentation sends it (plans/39). The
// global fetch reorders headers; this doesn't. Answers a web Response, so
// the fetch logic reads it the way it would read fetch's, with the body
// already decompressed. Redirects are not followed here, and each request
// has its own connection, as a one-off fetch should.
export function nodeTransport(url, { headers, signal }) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const raw = [["Host", u.host], ...headers].flat();
    const req = (u.protocol === "https:" ? https : http).request(u, { method: "GET", headers: raw, signal, agent: false }, (res) => {
      let body = res;
      const encoding = String(res.headers["content-encoding"] ?? "").toLowerCase();
      if (encoding === "br") body = res.pipe(zlib.createBrotliDecompress());
      else if (encoding === "gzip" || encoding === "x-gzip") body = res.pipe(zlib.createGunzip());
      else if (encoding === "deflate") body = res.pipe(zlib.createInflate());
      body.on("error", () => undefined);
      const out = new Headers();
      for (const [k, v] of Object.entries(res.headers)) {
        if (v === undefined || k === "content-encoding" || k === "content-length") continue;
        for (const value of Array.isArray(v) ? v : [v]) out.append(k, value);
      }
      const status = res.statusCode ?? 502;
      const empty = status === 204 || status === 304 || status < 200;
      if (empty) res.resume();
      resolve(new Response(empty ? null : Readable.toWeb(body), { status: empty && status < 200 ? 502 : status, headers: out }));
    });
    req.on("error", reject);
    req.end();
  });
}
