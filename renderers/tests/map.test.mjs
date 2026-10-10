import { test } from "node:test";
import assert from "node:assert/strict";
import { HIT_RADIUS, cooperative, nearest } from "../src/map.js";

// Plans/34: an inline map on a touch screen must not swallow the one-finger
// swipe that scrolls the page; a full-page map, or a mouse, keeps plain gestures.
test("cooperative gestures only for an inline map on a touch screen", () => {
  assert.equal(cooperative({ display: "inline" }, true), true);
  assert.equal(cooperative({ display: "inline" }, false), false);
  assert.equal(cooperative({ display: "full" }, true), false);
  assert.equal(cooperative({}, true), false);
});

test("a pin's tap target is at least a finger wide", () => {
  assert.ok(HIT_RADIUS * 2 >= 44);
});

test("a tap among close pins picks the nearest", () => {
  const pin = (name, x, y) => ({ geometry: { type: "Point", coordinates: [x, y] }, properties: { name } });
  const project = ([x, y]) => ({ x, y });
  const a = pin("a", 0, 0);
  const b = pin("b", 10, 0);
  const c = pin("c", 30, 0);
  assert.equal(nearest([a, b, c], { x: 7, y: 1 }, project), b);
  assert.equal(nearest([a, b, c], { x: 2, y: 0 }, project), a);
  assert.equal(nearest([], { x: 0, y: 0 }, project), null);
});
