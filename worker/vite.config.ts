import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import tsconfigPaths from "vite-tsconfig-paths";

// The web app is TanStack Start (plans/23), served by the same Worker as
// the API: workers/app.ts routes the API, OAuth, and MCP paths to their Hono
// apps and hands everything else to Start's handler.
export default defineConfig({
  plugins: [
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    tailwindcss(),
    tanstackStart({ srcDirectory: "app" }),
    viteReact(),
    tsconfigPaths(),
  ],
});
