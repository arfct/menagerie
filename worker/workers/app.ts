import { createRequestHandler, RouterContextProvider } from "react-router";
import { cloudflareContext } from "../app/lib/cloudflare.server";
import { api } from "../src/api";
import { mcpApp } from "../src/mcp/server";

export { CollectionCoordinator } from "../src/collections/coordinator";
import type { Env } from "./env";

const mcp = mcpApp();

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
    if (pathname === "/mcp" || pathname === "/mcp/") {
      return mcp.fetch(new Request(new URL("/", request.url), request), env, ctx);
    }
    const context = new RouterContextProvider();
    context.set(cloudflareContext, { env, ctx });
    return requestHandler(request, context);
  },
} satisfies ExportedHandler<Env>;
