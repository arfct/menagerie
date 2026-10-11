import { test } from "node:test";
import assert from "node:assert/strict";
import { safeHref, safeSrc } from "../src/el.js";

// The schemes a renderer's link may carry (plans/13, plans/42): web
// addresses, mail, and now telephone; anything else is dropped.

test("a link keeps web, mail, and tel addresses and drops the rest", () => {
  assert.equal(safeHref("https://example.com/a"), "https://example.com/a");
  assert.equal(safeHref(" http://example.com "), "http://example.com");
  assert.equal(safeHref("mailto:ada@example.com"), "mailto:ada@example.com");
  assert.equal(safeHref("tel:+442079460958"), "tel:+442079460958");
  assert.equal(safeHref("TEL:123"), "TEL:123");
  assert.equal(safeHref("javascript:alert(1)"), null);
  assert.equal(safeHref("data:text/html,hi"), null);
  assert.equal(safeHref("blob:https://example.com/x"), null);
  assert.equal(safeHref(null), null);
});

test("an image source keeps web, data image, and blob addresses only", () => {
  assert.equal(safeSrc("https://example.com/a.png"), "https://example.com/a.png");
  assert.equal(safeSrc("data:image/png;base64,AAAA"), "data:image/png;base64,AAAA");
  assert.equal(safeSrc("blob:https://example.com/x"), "blob:https://example.com/x");
  assert.equal(safeSrc("tel:123"), null);
  assert.equal(safeSrc("data:text/html,hi"), null);
});
