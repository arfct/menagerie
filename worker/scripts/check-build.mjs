// Fails the build when the route generator has scaffolded a route file in
// place of a real one: a file read as empty during a write gets the
// generator's "Hello" placeholder, and that must never ship.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(js|tsx?)$/.test(name)) out.push(p);
  }
  return out;
}

const bad = [...walk("app/routes"), ...walk("dist/server")].filter((p) => /Hello \\?"\//.test(readFileSync(p, "utf8")));
if (bad.length) {
  console.error(`Scaffolded route placeholder found in:\n${bad.join("\n")}\nRestore the file from git and build again.`);
  process.exit(1);
}

// The immutable cache rule (public/_headers) only holds if every file under
// /assets/ carries a content hash and the rules file reached the build.
const headersPath = "dist/client/_headers";
if (!readFileSync(headersPath, "utf8").includes("immutable")) {
  console.error(`${headersPath} is missing the immutable rule for /assets/*.`);
  process.exit(1);
}
const unhashed = readdirSync("dist/client/assets").filter((n) => !/-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/.test(n));
if (unhashed.length) {
  console.error(`Files under dist/client/assets without a content hash would be cached as immutable:\n${unhashed.join("\n")}`);
  process.exit(1);
}
