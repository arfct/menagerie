import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBody } from "@menagerie/spec/catalog/schema";
import { normalizeColorValue, paletteBody, paletteOf, parsePalette } from "../src/palette/body.ts";

// A palette's two bodies (plans/43): the JSON-LD Palette the mixer writes
// and the former one-color-per-line list read into the same colors, in
// order, and every body the mixer writes passes the Palette schema.

const LIST = "#1f5a3f\tForest\noklch(94% 0.02 110)  Paper\n#c2410c\n";
const COLORS = [{ color: "#1f5a3f", name: "Forest" }, { color: "oklch(94% 0.02 110)", name: "Paper" }, { color: "#c2410c", name: null }];

test("the former list and the JSON-LD body read as the same colors, in order", () => {
  assert.deepEqual(parsePalette(LIST), { name: null, colors: COLORS });
  const body = paletteBody(COLORS, "Herbarium");
  assert.deepEqual(parsePalette(JSON.stringify(body)), { name: "Herbarium", colors: COLORS });
});

test("the body is a Palette of Colors, values as given, named by its colors when it has no name", () => {
  const body = paletteBody([...COLORS, { color: "  ", name: "Blank" }, { color: " #333 ", name: "  " }]);
  assert.deepEqual(body, {
    "@context": "https://types.artifact.com/context.jsonld",
    "@type": "Palette",
    name: "Forest, Paper",
    colors: [
      { "@type": "Color", colorValue: "#1f5a3f", name: "Forest" },
      { "@type": "Color", colorValue: "oklch(94% 0.02 110)", name: "Paper" },
      { "@type": "Color", colorValue: "#c2410c" },
      { "@type": "Color", colorValue: "#333" },
    ],
  });
  assert.equal(paletteBody([{ color: "#111", name: null }, { color: "#222", name: null }]).name, "Two colors");
});

test("every body the mixer writes passes the Palette schema", () => {
  for (const body of [paletteBody(COLORS), paletteBody(COLORS, "Herbarium"), paletteBody([])]) assert.deepEqual(checkBody("Palette", body), []);
});

test("a Palette from elsewhere reads bare values, @list, and one-or-many names", () => {
  assert.deepEqual(paletteOf({ "@type": "Palette", name: ["Two"], colors: { "@list": ["#111", { colorValue: "#222", name: "B" }, { name: "no value" }] } }), {
    name: "Two",
    colors: [{ color: "#111", name: null }, { color: "#222", name: "B" }],
  });
  assert.deepEqual(parsePalette("{not json"), { name: null, colors: [] });
});

test("a color value is made regular without leaving its color space", () => {
  assert.equal(normalizeColorValue("  ABCDEF "), "#abcdef");
  assert.equal(normalizeColorValue("#FFAA00"), "#ffaa00");
  assert.equal(normalizeColorValue("OKLCH(  70%   0.1 150 )"), "oklch(70% 0.1 150)");
  assert.equal(normalizeColorValue("color(display-p3 0.2 0.4 0.3)"), "color(display-p3 0.2 0.4 0.3)");
});
