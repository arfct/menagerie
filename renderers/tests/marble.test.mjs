import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBody } from "@menagerie/spec/catalog/schema";
import { marbleBody, marbleName, marbleParams, readMarble } from "../src/marble/params.ts";

// A marble's two records (plans/43): the former {color, seed, ...} and the
// JSON-LD Marble read into the same spec, so a record and its conversion
// draw the same marble; the maker's bodies pass the Marble schema.

const OLD = [
  { color: "#2563eb", seed: 7 },
  { color: "#ABC", seed: 1934117, style: "catseye", swirls: 2, second: "FF0000", v: 1 },
  { color: "#16a34a", seed: 0, style: "ribbon", swirls: 1 },
  { color: "#dc2626", seed: 4294967295, style: "swirl" },
];

test("an old record and its JSON-LD body are the same spec and the same drawing", () => {
  for (const old of OLD) {
    const a = readMarble(old);
    assert.ok("spec" in a);
    const body = marbleBody(a.spec);
    const b = readMarble(JSON.parse(JSON.stringify(body)));
    assert.ok("spec" in b);
    assert.deepEqual(b.spec, a.spec);
    assert.deepEqual(marbleParams(b.spec), marbleParams(a.spec));
  }
});

test("fields the seed picks stay out of the body", () => {
  const r = readMarble({ color: "#2563eb", seed: 7 });
  assert.ok("spec" in r);
  assert.deepEqual(marbleBody(r.spec), { "@context": "https://types.artifact.com/context.jsonld", "@type": "Marble", name: marbleName(r.spec), baseColor: "#2563eb", seed: 7, version: "1" });
  assert.deepEqual(marbleBody({ color: "#aabbcc", seed: 1, style: "catseye", swirls: 2, second: "#ff0000", v: 1 }, "Mine"), {
    "@context": "https://types.artifact.com/context.jsonld",
    "@type": "Marble",
    name: "Mine",
    baseColor: "#aabbcc",
    seed: 1,
    marbleStyle: "CatseyeMarble",
    swirlCount: 2,
    secondColor: "#ff0000",
    version: "1",
  });
});

test("the JSON-LD record reads prefixed members, numeric versions, and its name", () => {
  const r = readMarble({ "@type": "artifact:Marble", baseColor: "#ABC", seed: 3, marbleStyle: "https://types.artifact.com/RibbonMarble", version: 1, name: " Glass " });
  assert.deepEqual(r, { spec: { color: "#aabbcc", seed: 3, style: "ribbon", v: 1 }, name: "Glass" });
});

test("a record that is not a marble says why, in its own terms", () => {
  assert.match(readMarble({ "@type": "Marble", baseColor: "blue", seed: 1 }).error, /^baseColor/);
  assert.match(readMarble({ "@type": "Marble", baseColor: "#123456", seed: 1, marbleStyle: "Onionskin" }).error, /marbleStyle/);
  assert.match(readMarble({ "@type": "Marble", baseColor: "#123456", seed: 1, version: "2" }).error, /version/);
  assert.match(readMarble({ "@type": "Recipe" }).error, /@type/);
  assert.match(readMarble({ color: "#123456", seed: 1, size: 3 }).error, /Unknown fields/);
});

test("every body the maker writes passes the Marble schema", () => {
  for (const old of OLD) {
    const r = readMarble(old);
    assert.ok("spec" in r);
    assert.deepEqual(checkBody("Marble", marbleBody(r.spec)), []);
  }
});
