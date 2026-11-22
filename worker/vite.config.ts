import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { execSync } from "node:child_process";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

// The web app is TanStack Start (plans/23), served by the same Worker as
// the API: workers/app.ts routes the API, OAuth, and MCP paths to their Hono
// apps and hands everything else to Start's handler.
// The commit a build came from, sent with feedback reports (#253).
function buildSha(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 12);
  try {
    return execSync("git rev-parse --short=12 HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "unknown";
  }
}

export default defineConfig({
  define: { __BUILD_SHA__: JSON.stringify(buildSha()) },
  plugins: [
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tailwindcss(),
    tanstackStart({ srcDirectory: "app" }),
    viteReact(),
    tsconfigPaths(),
  ],
});
