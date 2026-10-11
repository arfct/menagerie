import { test } from "node:test";
import assert from "node:assert/strict";
import { textOf, titleOf } from "../src/site.js";

// The site editor's title scan (plans/42, 6): the first <title>, else the
// first <h1>, read as text and never drawn.

test("the title comes from <title> first, then <h1>, with tags and entities read as text", () => {
  assert.equal(titleOf("<!doctype html><html><head><title> Hello &amp; welcome </title></head><body><h1>Other</h1></body></html>"), "Hello & welcome");
  assert.equal(titleOf("<body><p>Intro</p><h1 class=\"big\">A <em>small</em> page</h1></body>"), "A small page");
  assert.equal(titleOf("<title></title><h1>Fallback</h1>"), "Fallback");
  assert.equal(titleOf("<TITLE>Shouted</TITLE>"), "Shouted");
  assert.equal(titleOf("<p>No heading here</p>"), null);
  assert.equal(titleOf(""), null);
  assert.equal(titleOf(null), null);
});

test("an open tag or a script never leaks into the title", () => {
  assert.equal(titleOf("<h1>Unclosed"), null);
  assert.equal(titleOf("<title><script>alert(1)</script>Safe</title>"), "alert(1) Safe");
  assert.equal(titleOf(`<h1>${"x".repeat(200)}</h1>`).length, 120);
});

test("textOf drops tags, reads numeric and named entities, and collapses space", () => {
  assert.equal(textOf("a &lt;b&gt; &#169; &#x263A; &nbsp;c\n\n d"), "a <b> © ☺ c d");
  assert.equal(textOf("&bogus; &#99999999;"), "&bogus; &#99999999;");
});
