import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const root = fileURLToPath(new URL(".", import.meta.url));
const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")) as { version: string };

// One source, one build per browser: `vite build --mode chrome|safari`.
// The bundle is the same; targets/<browser>/ supplies the manifest and icons.
export default defineConfig(({ mode }) => {
  const target = mode === "safari" ? "safari" : "chrome";
  const outDir = resolve(root, "dist", target);
  return {
    root: resolve(root, "src"),
    base: "./",
    publicDir: false,
    plugins: [
      {
        name: "copy-target-static",
        closeBundle() {
          const from = resolve(root, "targets", target);
          const manifest = JSON.parse(readFileSync(resolve(from, "manifest.json"), "utf8")) as { version: string };
          // The package version is the one version number.
          manifest.version = pkg.version;
          writeFileSync(resolve(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
          cpSync(resolve(from, "icons"), resolve(outDir, "icons"), { recursive: true });
          // The content script runs as a classic script, so a shared chunk would break it.
          if (/^\s*import\s/m.test(readFileSync(resolve(outDir, "content.js"), "utf8"))) {
            throw new Error("content.js imports a chunk; keep src/content.ts free of runtime imports");
          }
        },
      },
    ],
    build: {
      outDir,
      emptyOutDir: true,
      modulePreload: false,
      minify: false,
      target: "es2022",
      rollupOptions: {
        input: {
          popup: resolve(root, "src/popup.html"),
          options: resolve(root, "src/options.html"),
          worker: resolve(root, "src/worker.ts"),
          content: resolve(root, "src/content.ts"),
          // Chrome only: Safari has no side panel API.
          ...(target === "chrome" ? { sidepanel: resolve(root, "src/sidepanel.html") } : {}),
        },
        output: {
          entryFileNames: "[name].js",
          chunkFileNames: "chunks/[name].js",
          assetFileNames: "[name][extname]",
        },
      },
    },
  };
});
