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

const CSP = (ancestors: string) =>
  [
    "default-src 'self'",
    // Renderers are modules from this origin; user HTML runs inside a nested sandboxed srcdoc frame and needs inline scripts.
    "script-src 'self' 'unsafe-inline' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src * data: blob:",
    "media-src * data: blob:",
    "font-src * data:",
    // Glyphs and sprites for the basemap come from Protomaps' asset host.
    "connect-src 'self' data: https://protomaps.github.io",
    "worker-src 'self' blob:",
    "frame-src 'self' data: blob: about:",
    "form-action *",
    "base-uri 'self'",
    `frame-ancestors ${ancestors || "*"}`,
  ].join("; ");

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    const tile = /^\/tiles\/(\d+)\/(\d+)\/(\d+)\.mvt$/.exec(url.pathname);
    if (tile) return serveTile(env.TILES, Number(tile[1]), Number(tile[2]), Number(tile[3]));
    const res = await env.ASSETS.fetch(request);
    const headers = new Headers(res.headers);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("Cross-Origin-Resource-Policy", "cross-origin");
    // The sandboxed frame has an opaque origin, so its module scripts and
    // fetches are CORS requests from Origin: null. Everything here is public.
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Cross-Origin-Opener-Policy", "same-origin");
    if (url.pathname === "/" || url.pathname.endsWith(".html")) {
      headers.set("Content-Security-Policy", CSP(env.FRAME_ANCESTORS ?? ""));
      headers.set("Cache-Control", "no-cache");
    } else {
      headers.set("Cache-Control", "public, max-age=3600");
    }
    return new Response(res.body, { status: res.status, headers });
  },
} satisfies ExportedHandler<Env>;
