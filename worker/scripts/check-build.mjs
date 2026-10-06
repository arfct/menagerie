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
