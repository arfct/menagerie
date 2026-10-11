import { test } from "node:test";
import assert from "node:assert/strict";
import { parseKeyboard } from "../src/keyboard.js";

// The keyboard renderer's reading of a KLE array (plans/42): x and y as
// offsets, w and h for the next key only, legends split on newlines, and
// the rest of KLE ignored.

const KLE = [
  { name: "Sixty" },
  ["Esc", "!\n1", { w: 2 }, "Backspace"],
  [{ w: 1.5 }, "Tab", "Q", { x: 0.5, c: "#777" }, "W"],
  [{ y: 0.5, x: 1 }, { h: 2 }, "Enter"],
];

test("keys take their place from x, y, w, h, row by row", () => {
  const k = parseKeyboard(JSON.stringify(KLE));
  assert.equal(k.name, null);
  assert.deepEqual(k.keys.map((x) => [x.x, x.y, x.w, x.h]), [
    [0, 0, 1, 1], [1, 0, 1, 1], [2, 0, 2, 1],
    [0, 1, 1.5, 1], [1.5, 1, 1, 1], [3, 1, 1, 1],
    [1, 2.5, 1, 2],
  ]);
  assert.deepEqual(k.keys[1].legends, ["!", "1"]);
  assert.deepEqual(k.keys[2].legends, ["Backspace"]);
  assert.equal(k.width, 4);
  assert.equal(k.height, 4.5);
});

test("the product's wrapper carries a name; anything that is not a layout reads as null", () => {
  const k = parseKeyboard(JSON.stringify({ name: "Planck", layout: [["a", "b"], ["c"]] }));
  assert.equal(k.name, "Planck");
  assert.equal(k.keys.length, 3);
  assert.equal(k.width, 2);
  assert.equal(parseKeyboard("not json"), null);
  assert.equal(parseKeyboard(JSON.stringify({ rows: 3 })), null);
  assert.deepEqual(parseKeyboard("[]").keys, []);
});
