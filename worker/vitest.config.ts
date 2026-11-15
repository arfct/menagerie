import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-pool-workers";
import { defineConfig } from "vitest/config";

// Tests run inside workerd with the bindings from wrangler.test.jsonc.
// Migrations are read here and applied per test file in tests/setup.ts.
export default defineConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, "migrations"));
  return {
    plugins: [
      cloudflareTest({
        main: "./tests/worker-entry.ts",
        wrangler: { configPath: "./wrangler.test.jsonc" },
        miniflare: { bindings: { TEST_MIGRATIONS: migrations } },
      }),
    ],
    // App components import server functions; the Start plugin that
    // resolves them is not loaded here, so tests that render a component
    // get a stand-in (tests/stubs/react-start.ts).
    resolve: {
      alias: [
        { find: /^@tanstack\/react-start(\/server)?$/, replacement: path.join(import.meta.dirname, "tests/stubs/react-start.ts") },
      ],
    },
    test: {
      include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
      // CSS imports are emptied in tests unless named here; the contrast test reads the token file as text.
      css: { include: [/app\.css/] },
      setupFiles: ["./tests/setup.ts"],
      // The default 5s has been observed to trip on an unrelated test when
      // the CI runner is under load (two workflow runs racing on one
      // commit); each test here does real work inside workerd, not a
      // network call, so a generous ceiling costs nothing on the common
      // path and only matters when the runner is slow.
      testTimeout: 20_000,
      // Setup hooks do the same kind of work, so they get the same ceiling
      // in place of vitest's 10s.
      hookTimeout: 20_000,
    },
  };
});
