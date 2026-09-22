// Fails when the generated files are out of date with openapi.yaml.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { generatedDir } from "./lib.mjs";

const before = Object.fromEntries(readdirSync(generatedDir).map((f) => [f, readFileSync(path.join(generatedDir, f), "utf8")]));
execFileSync(process.execPath, [new URL("./build.mjs", import.meta.url).pathname], { stdio: "inherit" });
const stale = readdirSync(generatedDir).filter((f) => before[f] !== readFileSync(path.join(generatedDir, f), "utf8"));
if (stale.length) {
  console.error(`spec/generated is stale: ${stale.join(", ")}. Run: npm run build -w spec`);
  process.exit(1);
}
