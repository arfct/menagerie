import assert from "node:assert/strict";
import { test } from "node:test";
import { defineRenderer } from "../src/harness.js";

// Plan 58, decision 6: an editor asks the host for shared records by name;
// the host answers through update, and the harness hands the answer to the
// drawing without redrawing it, so what was typed stays. A type made from a
// thing gets the thing and its credits as params.from, with no body.

const host = () => ({ replaceChildren() {}, firstElementChild: null });
const tick = () => new Promise((r) => setTimeout(r, 0));

test("a lookup posts its question and resolves with the host's answer, without a redraw", async () => {
  const posted = [];
  const answers = [];
  let draws = 0;
  let asked;
  const mount = defineRenderer({
    edit(_host, p, port) {
      draws++;
      asked = port.lookup("Person", "James Stewart");
      return { lookup: (a) => answers.push(a) };
    },
  });
  const params = { mode: "edit", media_type: "application/ld+json", subtype: "CastSheet", title: null, theme: "light", base: "" };
  const handle = mount(host(), params, { post: (m) => posted.push(m) });
  assert.deepEqual(posted.filter((m) => m.lookup), [{ lookup: { class: "Person", q: "James Stewart" } }]);
  const results = [{ name: "James Stewart", sameAs: "wikidata:Q102462", image: null, description: "American actor" }];
  handle.update({ ...params, lookup: { q: "James Stewart", results } });
  assert.deepEqual(await asked, results);
  assert.deepEqual(answers, [{ q: "James Stewart", results }]);
  assert.equal(draws, 1);
  // Params without a lookup draw again, as before.
  handle.update({ ...params, theme: "dark" });
  await tick();
  assert.equal(draws, 2);
});

test("a type made from a thing gets the thing and its credits, with no body", () => {
  let seen;
  const mount = defineRenderer({ edit: (_h, p) => void (seen = p) });
  const from = { entity: { id: "e1", media_type: "application/ld+json", subtype: "Movie", title: "Rope" }, credits: [{ role: "actor", characterName: "Rupert Cadell", person: { name: "James Stewart", sameAs: "wikidata:Q102462" }, order: 1, source: "https://en.wikipedia.org/wiki/Rope_(film)#Cast" }] };
  mount(host(), { mode: "edit", media_type: "application/ld+json", subtype: "CastSheet", title: null, theme: "light", base: "", from }, { post() {} });
  assert.equal(seen.body, undefined);
  assert.equal(seen.from.credits[0].characterName, "Rupert Cadell");
});

test("a readonly drawing may still look things up", () => {
  const posted = [];
  const mount = defineRenderer({ edit: (_h, _p, port) => void port.lookup("Movie", "Rope") });
  mount(host(), { mode: "edit", readonly: true, media_type: "x", subtype: null, title: null, theme: "light", base: "" }, { post: (m) => posted.push(m) });
  assert.deepEqual(posted.filter((m) => m.lookup), [{ lookup: { class: "Movie", q: "Rope" } }]);
});
