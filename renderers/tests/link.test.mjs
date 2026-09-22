import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeLink, encodeLink, textOf } from "../scripts/link.js";

const enc = new TextEncoder();

test("round-trips a recipe as an r: short link", async () => {
  const recipe = JSON.stringify({ "@type": "Recipe", name: "Toast", recipeIngredient: ["bread"] });
  const frag = await encodeLink({ title: "Toast recipe", mediaType: "application/ld+json", bytes: enc.encode(recipe) });
  assert.match(frag, /^Toast_recipe\/r:[A-Za-z0-9+/]+$/);
  const back = await decodeLink("#" + frag);
  assert.equal(back.title, "Toast recipe");
  assert.equal(back.mediaType, "application/ld+json");
  assert.equal(textOf(back.bytes), recipe);
});

test("round-trips html as h: and other types as a data URL with subtype", async () => {
  const html = "<h1>hi</h1>".repeat(50);
  const h = await encodeLink({ title: "Site", mediaType: "text/html", bytes: enc.encode(html) });
  assert.match(h, /^Site\/h:/);
  assert.equal(textOf((await decodeLink(h)).bytes), html);
  const colors = "oklch(70% 0.1 30)\n#ff0000\tred\n";
  const c = await encodeLink({ title: "Warm", mediaType: "text/vnd.collections.colors", bytes: enc.encode(colors) });
  assert.match(c, /^Warm\/data:text\/vnd\.collections\.colors;charset=utf-8;format=gz;base64,/);
  const backC = await decodeLink(c);
  assert.equal(backC.mediaType, "text/vnd.collections.colors");
  assert.equal(textOf(backC.bytes), colors);
  const place = await encodeLink({ title: "Sey", mediaType: "application/ld+json", subtype: "Place", bytes: enc.encode('{"name":"Sey"}') });
  const backP = await decodeLink(place);
  assert.equal(backP.subtype, "Place");
  assert.equal(backP.mediaType, "application/ld+json");
});

test("decodes itty-bitty's bare and plain-text forms", async () => {
  const bare = (await encodeLink({ title: "x", mediaType: "text/html", bytes: enc.encode("<b>bare</b>") })).split("/h:")[1];
  const back = await decodeLink(`#Bare_title/${bare}`);
  assert.equal(back.mediaType, "text/html");
  assert.equal(textOf(back.bytes), "<b>bare</b>");
  const t = await decodeLink("#Note/t:" + encodeURIComponent("plain text here"));
  assert.equal(t.mediaType, "text/plain");
  assert.equal(textOf(t.bytes), "plain text here");
  const uncompressed = await decodeLink("#N/data:text/plain;charset=utf-8," + encodeURIComponent("raw"));
  assert.equal(textOf(uncompressed.bytes), "raw");
});

test("compresses: a repetitive body gets shorter", async () => {
  const body = "<p>the same line</p>\n".repeat(200);
  const frag = await encodeLink({ title: "t", mediaType: "text/html", bytes: enc.encode(body) });
  assert.ok(frag.length < body.length / 4, `${frag.length} vs ${body.length}`);
});
