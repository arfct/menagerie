import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TEXT_EXPORTS, textExport } from "../src/text-export.js";
import { RENDERERS } from "../src/index.js";
import { toText } from "../src/dream-cast.js";

// A type's text export (plans/59): the registry says which types have one,
// and each of those scripts exports the toText the Worker calls.

const registry = JSON.parse(readFileSync(new URL("../renderers.json", import.meta.url), "utf8"));
const ROPE = readFileSync(new URL("./fixtures/rope-dream-cast.json", import.meta.url), "utf8");

test("every entry that declares a text export has one, and no other script is listed", async () => {
  const declared = Object.values(registry.renderers).filter((e) => e.text).map((e) => e.script);
  assert.deepEqual([...new Set(declared)].sort(), Object.keys(TEXT_EXPORTS).sort());
  for (const script of declared) {
    const mod = await RENDERERS[script]();
    assert.equal(typeof mod.toText, "function", script);
    assert.equal(TEXT_EXPORTS[script], mod.toText, script);
  }
});

test("answers a Recast with its toText and other types with null", () => {
  assert.equal(textExport(registry, "application/ld+json", "DreamCast", ROPE), toText(ROPE));
  assert.equal(textExport(registry, "application/ld+json", "Recipe", "{}"), null);
  assert.equal(textExport(registry, "text/markdown", null, "# Hi"), null);
});
