import { createRequestHandler, RouterContextProvider } from "react-router";
import { cloudflareContext } from "../app/lib/cloudflare.server";
import { AGENT_PATHS, agentsApp } from "../src/agents/routes";
import { api } from "../src/api";
import { mcpApp } from "../src/mcp/server";

export { CollectionCoordinator } from "../src/collections/coordinator";
export { TokenRateLimiter } from "../src/auth/ratelimit";
import { oauthApp } from "../src/oauth/server";
import type { Env } from "./env";

const mcp = mcpApp();
const agents = agentsApp();
const oauth = oauthApp();

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

/** Domains the product used to live at; each answers with a permanent redirect to PUBLIC_ORIGIN, path and query kept. */
const FORMER_HOSTS = new Set(["collections.fyi", "www.collections.fyi"]);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (FORMER_HOSTS.has(url.hostname)) {
      return Response.redirect(`${env.PUBLIC_ORIGIN}${url.pathname}${url.search}`, 301);
    }
    const { pathname } = url;
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      return api.fetch(request, env, ctx);
    }
    if (pathname.startsWith("/oauth/") || pathname.startsWith("/.well-known/") || pathname.startsWith("/clients/")) {
      return oauth.fetch(request, env, ctx);
    }
    if (pathname === "/robots.txt") {
      return new Response("User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /settings\nDisallow: /import\nDisallow: /lab/\n", { headers: { "content-type": "text/plain" } });
    }
    if (AGENT_PATHS.has(pathname)) {
      return agents.fetch(request, env, ctx);
    }
    if (pathname === "/mcp" || pathname === "/mcp/") {
      return mcp.fetch(new Request(new URL("/", request.url), request), env, ctx);
    }
    const context = new RouterContextProvider();
    context.set(cloudflareContext, { env, ctx });
    return requestHandler(request, context);
  },
} satisfies ExportedHandler<Env>;
