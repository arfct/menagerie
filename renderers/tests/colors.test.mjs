import { test } from "node:test";
import assert from "node:assert/strict";
import { hslToHex, paletteTitle, parseColors, parseLine, seededPalette, serializeColors } from "../src/colors.js";

// The palette body (plans/42, 4): one color per line, a name after a tab or
// two spaces, comments skipped; the serializer writes what the parser reads.

test("a line is a color, and a name after two spaces or a tab", () => {
  assert.deepEqual(parseLine("#1f5a3f"), { color: "#1f5a3f", name: null });
  assert.deepEqual(parseLine("#1f5a3f  Forest"), { color: "#1f5a3f", name: "Forest" });
  assert.deepEqual(parseLine("oklch(70% 0.1 150)\tMoss green"), { color: "oklch(70% 0.1 150)", name: "Moss green" });
  // One space is part of the color, not a separator.
  assert.deepEqual(parseLine("rgb(10 20 30)"), { color: "rgb(10 20 30)", name: null });
});

test("a body reads in order, skipping blanks and comments", () => {
  const colors = parseColors("#! a palette\n#111\n\n// note\n#222  Second\r\n  #333\t Third \n");
  assert.deepEqual(colors, [{ color: "#111", name: null }, { color: "#222", name: "Second" }, { color: "#333", name: "Third" }]);
  assert.deepEqual(parseColors(""), []);
  assert.deepEqual(parseColors(null), []);
});

test("the serializer writes what the parser reads, dropping empty colors", () => {
  const colors = [{ color: "#111", name: null }, { color: "#222", name: "Second" }, { color: "  ", name: "Blank" }, { color: " #333 ", name: " Third " }];
  const body = serializeColors(colors);
  assert.equal(body, "#111\n#222\tSecond\n#333\tThird\n");
  assert.deepEqual(parseColors(body), [{ color: "#111", name: null }, { color: "#222", name: "Second" }, { color: "#333", name: "Third" }]);
  assert.equal(serializeColors([]), "");
});

test("a seed gives the same five hex colors every time, and hsl converts to hex", () => {
  const a = seededPalette(42);
  assert.equal(a.length, 5);
  assert.deepEqual(a, seededPalette(42));
  assert.notDeepEqual(a, seededPalette(43));
  for (const c of a) assert.match(c.color, /^#[0-9a-f]{6}$/);
  assert.equal(seededPalette(7, 3).length, 3);
  assert.equal(hslToHex(0, 1, 0.5), "#ff0000");
  assert.equal(hslToHex(120, 1, 0.5), "#00ff00");
  assert.equal(hslToHex(0, 0, 1), "#ffffff");
});

test("a palette with no title is named by its colors' names, else their count", () => {
  assert.equal(paletteTitle([{ color: "#111", name: "Ink" }, { color: "#222", name: null }]), "Ink");
  assert.equal(paletteTitle([{ color: "#1", name: "A" }, { color: "#2", name: "B" }, { color: "#3", name: "C" }, { color: "#4", name: "D" }]), "A, B, C…");
  assert.equal(paletteTitle(seededPalette(1)), "Five colors");
  assert.equal(paletteTitle([{ color: "#111", name: null }]), "One color");
  assert.equal(paletteTitle(seededPalette(1, 12)), "12 colors");
});
