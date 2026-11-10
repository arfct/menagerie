import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkAlias, entries, madeFrom, resolve, validate, wikidataClasses } from "./index.js";
import { checkBody, typeSchema } from "./schema.js";

// Plan 58 in the catalog: a Person is a public figure found by a Wikidata or
// IMDb id, each type lists its Wikidata classes, and a type can say it is
// made from things of another class.

const ld = (subtype) => ({ media_type: "application/ld+json", subtype });

/** Runs `fn` with a fixture entry in the catalog, then takes it out. */
function withEntry(name, entry, fn) {
  entries[name] = entry;
  try {
    return fn();
  } finally {
    delete entries[name];
  }
}

describe("public people and made-from (plans/58)", () => {
  it("names a Person a public figure with Wikidata and IMDb name ids", () => {
    const person = resolve(ld("Person"));
    assert.equal(person.about, "Public figures: actors, authors, artists, with a portrait and what they are known for.");
    assert.deepEqual(person.identity.map((i) => i.scheme), ["imdb", "wikidata"]);
    assert.equal(checkAlias(ld("Person"), "imdb:nm0000071"), null);
    assert.equal(checkAlias(ld("Person"), "wikidata:Q102462"), null);
    assert.match(checkAlias(ld("Person"), "imdb:tt0040746") ?? "", /does not look like/);
  });

  it("lists Wikidata classes per type, most specific types first", () => {
    const byQ = Object.fromEntries(wikidataClasses().map((c) => [c.q, c.type]));
    assert.deepEqual(byQ, { Q5: "Person", Q11424: "Movie", Q5398426: "TVSeries", Q571: "Book", Q7725634: "Book", Q482994: "MusicAlbum", Q7366: "MusicRecording", Q7889: "VideoGame" });
    assert.equal(wikidataClasses()[0].type, "VideoGame");
  });

  it("offers a type made from a class to everything that is one", () => {
    // Dream Cast (plans/59) is the catalog's own made-from type; the fixtures below are counted beside it.
    const others = (cls) => madeFrom(cls).filter((m) => m.type !== "DreamCast");
    assert.deepEqual(madeFrom("Movie"), [{ type: "DreamCast", label: "Recast", with: ["credits"] }]);
    assert.deepEqual(others("Movie"), []);
    withEntry("CastSheet", { parent: "CreativeWork", label: "Cast sheet", from: { classes: ["Movie", "TVSeries"], with: ["credits"] } }, () => {
      assert.deepEqual(validate(), []);
      assert.deepEqual(others("Movie"), [{ type: "CastSheet", label: "Cast sheet", with: ["credits"] }]);
      assert.deepEqual(others("TVSeries").map((m) => m.type), ["CastSheet"]);
      assert.deepEqual(madeFrom("Book"), []);
    });
    // Made from any work: a film reaches CreativeWork.
    withEntry("Review", { parent: "CreativeWork", label: "Review", from: { classes: ["CreativeWork"], with: [] } }, () => {
      assert.deepEqual(others("Movie").map((m) => m.type), ["Review"]);
    });
  });

  it("holds `from` to exactly { classes, with } with known classes and reads", () => {
    const bad = (from) => withEntry("Broken", { parent: "CreativeWork", from }, () => validate());
    assert.deepEqual(bad({ classes: ["Movie"], with: ["credits"] }), []);
    assert.match(bad({ classes: ["Movie"] }).join(), /from must be/);
    assert.match(bad({ classes: ["Movie"], with: [], extra: 1 }).join(), /from must be/);
    assert.match(bad({ classes: ["Nope"], with: [] }).join(), /from class Nope is unknown/);
    assert.match(bad({ classes: ["Movie"], with: ["reviews"] }).join(), /from.with names reviews/);
    assert.match(withEntry("Broken", { parent: "CreativeWork", wikidata: ["11424"] }, () => validate()).join(), /not a Q id/);
  });
});

describe("a Recast tells an agent how to write it (plans/59)", () => {
  it("says, in its own schema, how to name the film, give the poster, keep a role, and write a cameo", () => {
    const s = typeSchema("DreamCast");
    const about = s.properties.find((p) => p.name === "about");
    assert.match(about.comment, /sameAs/);
    assert.match(about.comment, /url/);
    assert.match(s.json_schema.properties.about.description, /poster/);
    const role = s.json_schema.$defs.Recast;
    assert.match(role.properties.actor.description, /Leave actor out to keep the original/);
    assert.match(role.properties.characterName.description, /Leave it out/);
    // A Recast is a person's own; it takes none of CreativeWork's identifiers, so a save without one is not warned about.
    assert.deepEqual(resolve(ld("DreamCast")).identity, []);
    assert.ok(resolve(ld("Movie")).identity.length > 0);
    assert.deepEqual(role.required, []);
  });

  it("has an example that fits, keeps a role, and has an uncredited part, on a film other than Rope", () => {
    const ex = entries.DreamCast.example;
    assert.deepEqual(checkBody("DreamCast", ex), []);
    assert.notEqual(ex.about.name, "Rope");
    assert.ok(ex.roles.some((r) => !r.actor));
    assert.ok(ex.roles.some((r) => r.uncredited === true));
    assert.match(ex.about.url, /^https:\/\/en\.wikipedia\.org\//);
  });
});
