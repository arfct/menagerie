// The render origin (plans/02, Renderers). Serves the frame page, the
// registry, and renderer scripts, and nothing else. It is a separate
// registrable domain from the product, so no cookie or same-site request
// from content rendered here can reach the API. The frame is embedded with
// sandbox="allow-scripts allow-forms allow-popups" and no allow-same-origin.
import { serveTile } from "./tiles";

interface Env {
  ASSETS: Fetcher;
  /** R2 bucket holding tiles/basemap.pmtiles. */
  TILES?: R2Bucket;
  /** Origins allowed to embed the frame, space separated. Empty allows any. */
  FRAME_ANCESTORS?: string;
}

// `self` is this origin, named explicitly in connect-src alongside 'self':
// inside the product's sandboxed frame, MapLibre's worker runs from a blob:
// URL with an opaque origin, where 'self' matches nothing, and it fetches
// the basemap tiles.
const CSP = (ancestors: string, self: string) =>
  [
    "default-src 'self'",
    // Renderers are modules from this origin; user HTML runs inside a nested sandboxed srcdoc frame and needs inline scripts.
    "script-src 'self' 'unsafe-inline' blob:",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src * data: blob:",
    "media-src * data: blob:",
    "font-src * data:",
    // Glyphs and sprites for the basemap come from Protomaps' asset host.
    // blob: because MapLibre reads its worker back from a blob URL (scripts/map.js).
    `connect-src 'self' ${self} data: blob: https://protomaps.github.io`,
    "worker-src 'self' blob:",
    "frame-src 'self' data: blob: about:",
    "form-action *",
    "base-uri 'self'",
    `frame-ancestors ${ancestors || "*"}`,
  ].join("; ");

// The gallery page (renderers/src/README.md, The gallery page) draws one known
// scene and no one's content, so it gets less than the frame page. The one
// thing it needs that the frame page is not given is 'wasm-unsafe-eval': its
// models are compressed, and their decoder is WebAssembly inside its own
// script. blob: is the models' textures, unpacked in the page. Nothing may frame it.
const GALLERY_CSP = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src blob:",
  "connect-src 'self' blob:",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join("; ");

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    const tile = /^\/tiles\/(\d+)\/(\d+)\/(\d+)\.mvt$/.exec(url.pathname);
    if (tile) {
      // CORS on every tile response, not only hits: the sandboxed frame's
      // fetches are cross-origin, and a 204 or 404 without the header
      // reaches MapLibre as a network error instead of an empty tile.
      const res = await serveTile(env.TILES, Number(tile[1]), Number(tile[2]), Number(tile[3]));
      const headers = new Headers(res.headers);
      headers.set("Access-Control-Allow-Origin", "*");
      return new Response(res.body, { status: res.status, headers });
    }
    const res = await env.ASSETS.fetch(request);
    const headers = new Headers(res.headers);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("Cross-Origin-Resource-Policy", "cross-origin");
    // The sandboxed frame has an opaque origin, so its module scripts and
    // fetches are CORS requests from Origin: null. Everything here is public.
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Cross-Origin-Opener-Policy", "same-origin");
    if (url.pathname === "/gallery") {
      headers.set("Content-Security-Policy", GALLERY_CSP);
      headers.set("Cache-Control", "no-cache");
    } else if (url.pathname.startsWith("/gallery-files/") && res.ok) {
      // Named by their contents (renderers/build.mjs).
      headers.set("Cache-Control", "public, max-age=31536000, immutable");
    } else if (url.pathname === "/" || url.pathname.endsWith(".html")) {
      headers.set("Content-Security-Policy", CSP(env.FRAME_ANCESTORS ?? "", url.origin));
      headers.set("Cache-Control", "no-cache");
    } else {
      headers.set("Cache-Control", "public, max-age=3600");
    }
    return new Response(res.body, { status: res.status, headers });
  },
} satisfies ExportedHandler<Env>;
