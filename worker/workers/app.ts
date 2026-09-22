import { createRequestHandler, RouterContextProvider } from "react-router";
import { cloudflareContext } from "../app/lib/cloudflare.server";
import { api } from "../src/api";
import { mcpApp } from "../src/mcp/server";

export { CollectionCoordinator } from "../src/collections/coordinator";
export { TokenRateLimiter } from "../src/auth/ratelimit";
import { oauthApp } from "../src/oauth/server";
import type { Env } from "./env";

const mcp = mcpApp();
const oauth = oauthApp();

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      return api.fetch(request, env, ctx);
    }
    if (pathname.startsWith("/oauth/") || pathname.startsWith("/.well-known/oauth-")) {
      return oauth.fetch(request, env, ctx);
    }
    if (pathname === "/robots.txt") {
      return new Response("User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /settings\nDisallow: /import\nDisallow: /lab/\n", { headers: { "content-type": "text/plain" } });
    }
    if (pathname === "/mcp" || pathname === "/mcp/") {
      return mcp.fetch(new Request(new URL("/", request.url), request), env, ctx);
    }
    const context = new RouterContextProvider();
    context.set(cloudflareContext, { env, ctx });
    return requestHandler(request, context);
  },
} satisfies ExportedHandler<Env>;
