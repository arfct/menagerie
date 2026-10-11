import { test } from "node:test";
import assert from "node:assert/strict";
import { languageOf, splitLines } from "../src/code.js";

// The config renderer's two readings (plans/42): the language's word from
// the media type, and the body as numbered lines.

test("the language word comes from the media type", () => {
  assert.equal(languageOf("text/x-shellscript"), "Shell");
  assert.equal(languageOf("application/x-sh"), "Shell");
  assert.equal(languageOf("application/toml; charset=utf-8"), "TOML");
  assert.equal(languageOf("application/yaml"), "YAML");
  assert.equal(languageOf("text/x-yaml"), "YAML");
  assert.equal(languageOf("application/x-ini"), "INI");
  assert.equal(languageOf("text/css"), "CSS");
  assert.equal(languageOf("application/x-fish"), "FISH");
  assert.equal(languageOf("application/vnd.acme.rc+json"), "ACME.RC");
  assert.equal(languageOf(""), "Code");
});

test("lines are counted without a phantom last line, with Windows line ends made plain", () => {
  assert.deepEqual(splitLines("a\nb\n"), ["a", "b"]);
  assert.deepEqual(splitLines("a\r\nb"), ["a", "b"]);
  assert.deepEqual(splitLines(""), [""]);
  assert.deepEqual(splitLines("a\n\n"), ["a", ""]);
});
