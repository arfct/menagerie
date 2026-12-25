import { createStartHandler, defaultRenderHandler, defaultStreamHandler, defineHandlerCallback } from "@tanstack/react-start/server";
import { isbot } from "isbot";
import { runWithWorker } from "../app/lib/cloudflare.server";
import { ADMIN_PREFIX, adminApp } from "../src/admin/routes";
import { AGENT_PATHS, agentsApp } from "../src/agents/routes";
import { api } from "../src/api";
import { isLoginFormPost, loginFormPost } from "../src/auth/loginForm";
import { mcpApp } from "../src/mcp/server";
import { scheduled } from "../src/cron/daily";
import { secret } from "../src/db/ids";
import { TYPES_HOSTS, typesSite } from "../src/vocab/site";
import { isWorkersDevHost, withHsts, workersDevResponse } from "../src/hosts";

export { TokenRateLimiter } from "../src/auth/ratelimit";
import { APP_IDS } from "../src/oauth/firstparty";
import { crossSiteWrite, frameAncestors, sessionUpgrade, withoutAmbientCookies } from "../src/framing";
import { SESSION_DAYS } from "../src/auth/session";
import { oauthApp } from "../src/oauth/server";
import type { Env } from "./env";

const mcp = mcpApp();
const agents = agentsApp();
const oauth = oauthApp();
const admin = adminApp();

// The web app (plans/23): bots get the whole document, browsers stream.
const start = createStartHandler(defineHandlerCallback((ctx) => (isbot(ctx.request.headers.get("user-agent")) ? defaultRenderHandler(ctx) : defaultStreamHandler(ctx))));

/**
 * Hosts that answer with a permanent redirect to PUBLIC_ORIGIN, path and
 * query kept: the domains the product used to live at, and `www`, which
 * the Primer has 301 to the bare domain.
 */
const FORMER_HOSTS = new Set(["collections.fyi", "www.collections.fyi", "www.menagerie.fyi"]);

/** The document's security headers, as plans/13 set them for page-trusted renderers. */
function secure(res: Response, env: Env, nonce: string): Response {
  if (!(res.headers.get("content-type") ?? "").includes("text/html")) return res;
  const out = new Response(res.body, res);
  out.headers.set(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      // wasm-unsafe-eval lets the gallery's meshopt decoder compile its
      // WebAssembly; it does not allow eval() of JavaScript.
      // Inline scripts run only with this request's nonce (#226). The dev
      // server writes its own without one, so it keeps the allowance.
      `script-src 'self' ${import.meta.env.DEV ? "'unsafe-inline'" : `'nonce-${nonce}'`} 'wasm-unsafe-eval'`,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      // GLTFLoader decodes a model's embedded textures through blob: URLs.
      "img-src 'self' https: data: blob:",
      // Page-trusted renderers (plans/13) fetch the map's basemap and tiles
      // from the render origin and its glyphs and sprites from Protomaps, and
      // MapLibre starts its worker from a blob.
      // The feedback sheet (#253) posts reports to the feedback relay.
      `connect-src 'self' blob: ${env.RENDER_ORIGIN} https://protomaps.github.io${env.FEEDBACK_RELAY ? ` ${env.FEEDBACK_RELAY}` : ""}`,
      "worker-src 'self' blob:",
      // The render origin's sandboxed frames, and any https page a reader
      // asks to see in place (plans/42): the page renderer frames the live
      // site only on a click, sandboxed, with no referrer.
      `frame-src ${env.RENDER_ORIGIN} https:`,
      // A Google Fonts typeface's live specimen (plans/43): its stylesheet from googleapis, its faces from gstatic.
      "font-src 'self' https://fonts.gstatic.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self' https://accounts.google.com https://appleid.apple.com",
      frameAncestors(APP_IDS.chromeExtension),
    ].join("; "),
  );
  out.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  out.headers.set("X-Content-Type-Options", "nosniff");
  return out;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // The workers.dev address is outside the zone's rules (#226); wrangler.jsonc turns it off, and this holds if it comes back.
    if (isWorkersDevHost(url.hostname)) return workersDevResponse();
    // The session cookie is SameSite=None so a framed page keeps it (plans/66), so a write from another site goes in without it.
    const req = crossSiteWrite(request, env.PUBLIC_ORIGIN) ? withoutAmbientCookies(request) : request;
    const res = withHsts(await route(req, env, ctx, url), url);
    // A session cookie from before plan 66 is Lax; a first-party page load re-sets it as None, once.
    const upgrade = sessionUpgrade(req, SESSION_DAYS);
    // A response that sets the session itself (a magic link's sign-in) wins over the old one.
    if (!upgrade || res.headers.getSetCookie().some((c) => c.startsWith("session="))) return res;
    const out = new Response(res.body, res);
    for (const c of upgrade) out.headers.append("set-cookie", c);
    return out;
  },
  // The daily cron (wrangler.jsonc triggers.crons): Recently deleted past 30 days, expired sign-in rows.
  scheduled,
} satisfies ExportedHandler<Env>;

async function route(request: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  // The shared vocabulary's home (plans/43): its own small site, https only.
  if (TYPES_HOSTS.has(url.hostname)) return typesSite(request);
  if (FORMER_HOSTS.has(url.hostname)) {
    return Response.redirect(`${env.PUBLIC_ORIGIN}${url.pathname}${url.search}`, 301);
  }
  const { pathname } = url;
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    return api.fetch(request, env, ctx);
  }
  // A magic link's short form (plans/03): /l/<token> is /api/auth/email/verify?token=<token>.
  const magic = /^\/l\/([A-Za-z0-9_-]{16,64})$/.exec(pathname);
  if (magic) {
    return api.fetch(new Request(new URL(`/api/auth/email/verify?token=${magic[1]}`, request.url), request), env, ctx);
  }
  // Email sign-in without JavaScript (plans/23): the login form's plain post.
  if (isLoginFormPost(request, pathname)) {
    return loginFormPost(request, env.PUBLIC_ORIGIN, (r) => Promise.resolve(api.fetch(r, env, ctx)));
  }
  if (pathname.startsWith("/oauth/") || pathname.startsWith("/.well-known/") || pathname.startsWith("/clients/")) {
    return oauth.fetch(request, env, ctx);
  }
  if (pathname === "/robots.txt") {
    return new Response("User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /l/\nDisallow: /unsubscribe/\nDisallow: /settings\nDisallow: /import\nDisallow: /lab/\nDisallow: /admin/\n", { headers: { "content-type": "text/plain" } });
  }
  // Operator routes (the anchors backfill), answered only to the ADMIN_TOKEN secret.
  if (pathname.startsWith(ADMIN_PREFIX)) {
    return admin.fetch(request, env, ctx);
  }
  if (AGENT_PATHS.has(pathname)) {
    return agents.fetch(request, env, ctx);
  }
  if (pathname === "/mcp" || pathname === "/mcp/") {
    return mcp.fetch(new Request(new URL("/", request.url), request), env, ctx);
  }
  // Loaders and server functions read the Worker's env, context, and the
  // request from this store (app/lib/cloudflare.server.ts).
  const nonce = secret();
  const res = await runWithWorker({ env, ctx, request, nonce }, () => start(request));
  return secure(res, env, nonce);
}
