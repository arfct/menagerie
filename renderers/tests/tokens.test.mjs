import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyTokens, colorTokens, TOKENS } from "../scripts/tokens.js";

// The product's colors handed to the frame page in `params.tokens`
// (src/README.md, The product's colors): the token file's own names, and
// values that are colors and nothing else.

const css = readFileSync(new URL("../../worker/app/app.css", import.meta.url), "utf8");
/** The color declarations of the first block a selector opens. */
const declared = (selector) => {
  const start = css.indexOf(`${selector} {`);
  const block = css.slice(start, css.indexOf("\n}", start));
  return Object.fromEntries([...block.matchAll(/^\s*(--[a-z-]+):\s*(#[0-9a-f]+|rgba?\([^)]*\));/gim)].map((m) => [m[1], m[2]]));
};

test("the names are the product's color tokens, all of them", () => {
  assert.deepEqual([...TOKENS].sort(), Object.keys(declared(":root")).sort());
});

test("the product's own values pass, light and dark", () => {
  for (const selector of [":root", ':root[data-theme="dark"]']) {
    const palette = declared(selector);
    assert.ok(Object.keys(palette).length > 30, selector);
    assert.deepEqual(colorTokens(palette), palette);
  }
});

test("a value is a hex or rgb color", () => {
  for (const v of ["#fff", "#ffff", "#1f5a3f", "#1f5a3f80", "rgb(1, 2, 3)", "rgba(0, 0, 0, 0.4)", "rgb(1 2 3 / 40%)"]) assert.deepEqual(colorTokens({ "--md-surface": v }), { "--md-surface": v }, v);
  for (const v of [
    "#12345", "#ggg", "red", "", " ", null, 7, {}, ["#fff"],
    "#fff; background: red", "#fff}body{display:none", "#fff/**/", "#fff\n", "rgb(1,2,3);x:y", "rgb(url(https://evil.example))",
    "url(https://evil.example/a.png)", "var(--x)", "env(x)", "image-set('a')", "expression(alert(1))", "\\23 fff", "rgb(1,2,3", "rgb()",
    `rgb(${"1".repeat(200)})`,
  ]) assert.deepEqual(colorTokens({ "--md-surface": v }), {}, JSON.stringify(v));
});

test("a name outside the list is dropped, and a bad value takes only itself", () => {
  assert.deepEqual(colorTokens({ "--md-primary": "#8fd2a8", "--md-surface": "nope", "--accent": "#fff", background: "#fff", "--md-shadow-1": "#fff", "--x:red;--md-surface": "#fff" }), { "--md-primary": "#8fd2a8" });
  for (const none of [undefined, null, "#fff", 3, [], ["#fff"]]) assert.deepEqual(colorTokens(none), {});
});

/** A root element as far as tokens touch it. */
const element = () => {
  const set = new Map();
  return { dataset: {}, set, style: { colorScheme: "", setProperty: (k, v) => set.set(k, v), removeProperty: (k) => set.delete(k) } };
};

test("tokens go on the root with the scheme, and the next set replaces them", () => {
  const root = element();
  applyTokens(root, { "--md-surface": "#121511", "--md-primary": "#8fd2a8" }, "dark");
  assert.deepEqual([...root.set], [["--md-primary", "#8fd2a8"], ["--md-surface", "#121511"]]);
  assert.equal(root.style.colorScheme, "dark");
  assert.ok("tokens" in root.dataset);
  applyTokens(root, { "--md-surface": "#eceee4" }, "light");
  assert.deepEqual([...root.set], [["--md-surface", "#eceee4"]]);
  assert.equal(root.style.colorScheme, "light");
});

test("with no token that holds, the root is as it was", () => {
  const root = element();
  applyTokens(root, { "--md-surface": "#121511" }, "dark");
  applyTokens(root, { "--md-surface": "url(x)" }, "dark");
  assert.equal(root.set.size, 0);
  assert.equal(root.style.colorScheme, "");
  assert.deepEqual(root.dataset, {});
});
