import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolve } from "./index.js";
import { partKey, partsOf } from "./parts.js";

// Heartable parts (plans/61, decision 3): a Recast's castings, keyed by the
// character and the recast actor, so order and other roles don't matter.

const spec = resolve({ media_type: "application/ld+json", subtype: "DreamCast" }).parts;
const person = (name, sameAs) => ({ "@type": "Person", name, ...(sameAs ? { sameAs } : {}) });
const role = (characterName, actor) => ({ "@type": "Recast", characterName, originalActor: person("Someone"), ...(actor ? { actor } : {}) });

describe("parts", () => {
  it("a Recast's castings come from roles, keyed by character and actor", () => {
    assert.deepEqual(spec, { path: "roles", key: ["characterName", "actor"], needs: ["actor"] });
    const body = { "@type": "DreamCast", roles: [role("Sam Spade", person("Oscar Isaac", "wikidata:Q336788")), role("Joel Cairo"), role("Brigid", person("Rebecca Ferguson"))] };
    const parts = partsOf(spec, JSON.stringify(body));
    // A role kept with the original (no actor) is no casting.
    assert.deepEqual(parts.map((p) => p.index), [0, 2]);
    assert.equal(parts[0].key, partKey(["Sam Spade", "wikidata:Q336788"]));
    // A Person with no sameAs is keyed by name.
    assert.equal(parts[1].key, partKey(["Brigid", "Rebecca Ferguson"]));
    assert.match(parts[0].key, /^[0-9a-f]{16}$/);
  });

  it("keeps a key across reorders and other edits, and ends it when the actor changes", () => {
    const a = role("Sam Spade", person("Oscar Isaac", "wikidata:Q336788"));
    const b = role("Brigid", person("Rebecca Ferguson", "wikidata:Q4947838"));
    const before = partsOf(spec, { roles: [a, b] }).map((p) => p.key);
    assert.deepEqual(partsOf(spec, { roles: [b, a] }).map((p) => p.key).sort(), [...before].sort());
    const renamed = { ...a, actor: person("Oscar Isaac (renamed)", "wikidata:Q336788") };
    assert.equal(partsOf(spec, { roles: [renamed] })[0].key, before[0]);
    const recast = { ...a, actor: person("Pedro Pascal", "wikidata:Q1277734") };
    assert.notEqual(partsOf(spec, { roles: [recast] })[0].key, before[0]);
  });

  it("has nothing for a type without parts or a body it can't read", () => {
    assert.equal(resolve({ media_type: "application/ld+json", subtype: "Book" }).parts, null);
    assert.deepEqual(partsOf(spec, "not json"), []);
    assert.deepEqual(partsOf(null, { roles: [] }), []);
  });
});
