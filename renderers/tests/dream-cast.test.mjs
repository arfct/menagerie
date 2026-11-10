import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkBody } from "@menagerie/spec/catalog/schema";
import { entries } from "@menagerie/spec/catalog";
import { aboutFromEntity, castBody, draftFromCredits, initials, portraitOf, PORTRAIT_WIDTH, rolesOf, toText, workOf } from "../src/dream-cast.js";

// Dream Cast (plans/59): the text export is the plan's block byte for byte,
// the first draft comes from a work's credits with every role kept, and an
// empty recast keeps the original.

const ROPE = JSON.parse(readFileSync(new URL("./fixtures/rope-dream-cast.json", import.meta.url), "utf8"));
const CREDITS = JSON.parse(readFileSync(new URL("./fixtures/rope-credits.json", import.meta.url), "utf8"));

const EXPECTED = `Recast of Rope (1948), directed by Alfred Hitchcock.

Character — Original actor → My recast
Rupert Cadell — James Stewart → Bradley Whitford
Brandon Shaw — John Dall → Armie Hammer
Phillip Morgan — Farley Granger → Josh O'Connor
Mr. Henry Kentley — Cedric Hardwicke → William H. Macy
Mrs. Anita Atwater — Constance Collier → Meryl Streep
Kenneth Lawrence — Douglas Dick → Timothée Chalamet
Mrs. Wilson — Edith Evanson → Carol Kane
David Kentley — Dick Hogan → Ryan Phillippe
Janet Walker — Joan Chandler → Margaret Qualley
Man Walking in Street (uncredited) — Alfred Hitchcock → (not recast — original kept)`;

test("the text export is the plan's block, byte for byte", () => {
  assert.equal(toText(ROPE), EXPECTED);
  assert.equal(toText(JSON.stringify(ROPE)), EXPECTED, "the body as stored, as text");
  // The catalog's example is another film (an agent's request is often Rope; the example should not answer it).
  assert.match(toText(entries.DreamCast.example).split("\n")[0], /^Recast of The Maltese Falcon \(1941\), directed by John Huston\.$/);
  assert.deepEqual(Buffer.from(toText(ROPE), "utf8"), Buffer.from(EXPECTED, "utf8"));
  const plan = readFileSync(new URL("../../plans/59-dreamcast.md", import.meta.url), "utf8");
  assert.ok(plan.includes("```\n" + EXPECTED + "\n```"), "the plan's summary holds the same block");
});

test("the fixture and the catalog's example pass the DreamCast schema", () => {
  assert.deepEqual(checkBody("DreamCast", ROPE), []);
  assert.deepEqual(checkBody("DreamCast", entries.DreamCast.example), []);
});

test("the export reads a work with no year or director, and several directors", () => {
  assert.equal(toText({ "@type": "DreamCast", about: { name: "Primer" }, roles: [] }).split("\n")[0], "Recast of Primer.");
  const two = { "@type": "DreamCast", about: { name: "Fargo", datePublished: "1996-03-08", director: [{ name: "Joel Coen" }, { name: "Ethan Coen" }] }, roles: [] };
  assert.equal(toText(two).split("\n")[0], "Recast of Fargo (1996), directed by Joel Coen and Ethan Coen.");
});

test("the first draft comes from the credits: actors only, in credit order, every role kept", () => {
  const shuffled = { ...CREDITS, credits: [...CREDITS.credits].reverse() };
  const body = draftFromCredits(shuffled);
  assert.deepEqual(checkBody("DreamCast", body), []);
  assert.equal(body["@type"], "DreamCast");
  assert.equal(body.name, "Rope, recast");
  assert.deepEqual(body.about, { "@type": "Movie", sameAs: "imdb:tt0040746", name: "Rope", datePublished: "1948", director: { "@type": "Person", sameAs: "wikidata:Q7374", name: "Alfred Hitchcock" } });
  const roles = rolesOf(body);
  assert.equal(roles.length, 10, "the director is not a role");
  assert.deepEqual(roles.map((r) => r.characterName), rolesOf(ROPE).map((r) => r.characterName));
  assert.deepEqual(roles.map((r) => r.original?.sameAs), rolesOf(ROPE).map((r) => r.original?.sameAs));
  assert.ok(roles.every((r) => r.actor === null), "nothing is recast yet");
  assert.deepEqual(roles.map((r) => r.uncredited), [false, false, false, false, false, false, false, false, false, true]);
  assert.ok(body.roles.every((r) => !("actor" in r)), "a kept role has no actor");
  assert.equal(toText(body).split("\n")[3], "Rupert Cadell — James Stewart → (not recast — original kept)");
  assert.deepEqual(workOf(body), { name: "Rope", year: "1948", directors: ["Alfred Hitchcock"], sameAs: "imdb:tt0040746", type: "Movie", image: null });
});

test("the work's poster is its image: read from the body, and carried from the film it is made from", () => {
  assert.equal(workOf(ROPE).image, "https://commons.wikimedia.org/wiki/Special:FilePath/Rope_Film_Poster.jpg");
  const film = { subtype: "Movie", title: "Rope", aliases: ["imdb:tt0040746"], preview_url: null, body: JSON.stringify({ "@type": "Movie", name: "Rope", image: { "@type": "ImageObject", url: "https://example.com/rope.jpg" } }) };
  assert.equal(aboutFromEntity(film).image, "https://example.com/rope.jpg");
  assert.equal(aboutFromEntity({ ...film, body: JSON.stringify({ "@type": "Movie", name: "Rope" }), preview_url: "https://example.com/p.jpg" }).image, "https://example.com/p.jpg", "with no image in the body, the thing's picture");
  assert.equal("image" in aboutFromEntity({ ...film, body: JSON.stringify({ "@type": "Movie", name: "Rope" }) }), false, "no poster, no image key");
});

test("recasting the draft's roles gives back the Rope body", () => {
  const draft = rolesOf(draftFromCredits(CREDITS));
  const wanted = rolesOf(ROPE);
  const roles = draft.map((r, i) => ({ ...r, actor: wanted[i].actor ? { ...wanted[i].actor, image: null } : null }));
  const body = castBody({ about: draftFromCredits(CREDITS).about, roles });
  assert.equal(toText(body), EXPECTED);
  assert.deepEqual(body.roles[0].actor, { "@type": "Person", sameAs: "wikidata:Q352180", name: "Bradley Whitford" });
});

test("an empty recast keeps the original; a typed name with no pick stays a name only", () => {
  const roles = [
    { characterName: "Rupert Cadell", original: { name: "James Stewart", sameAs: "wikidata:Q102462", image: null }, actor: null, uncredited: false },
    { characterName: "Brandon Shaw", original: { name: "John Dall", sameAs: null, image: null }, actor: { name: "Someone New", sameAs: null, image: null }, uncredited: false },
    { characterName: "", original: null, actor: null, uncredited: false },
  ];
  const body = castBody({ about: { "@type": "Movie", name: "Rope" }, roles });
  assert.equal(body.roles.length, 2, "a role that names no one is dropped");
  assert.deepEqual(body.roles[0], { "@type": "Recast", characterName: "Rupert Cadell", originalActor: { "@type": "Person", sameAs: "wikidata:Q102462", name: "James Stewart" } });
  assert.deepEqual(body.roles[1].actor, { "@type": "Person", name: "Someone New" });
  assert.equal(rolesOf(body)[0].actor, null);
  assert.equal(toText(body).split("\n").slice(3).join("\n"), "Rupert Cadell — James Stewart → (not recast — original kept)\nBrandon Shaw — John Dall → Someone New");
  assert.deepEqual(checkBody("DreamCast", body), []);
});

test("roles read from JSON-LD's other shapes: @list, a bare name, one value or a list", () => {
  const body = { "@type": "DreamCast", about: "Rope", roles: { "@list": [{ characterName: ["Mrs. Wilson"], originalActor: "Edith Evanson", actor: [{ name: "Carol Kane", image: { url: "https://example.com/k.jpg" } }] }] } };
  assert.deepEqual(rolesOf(body), [{ characterName: "Mrs. Wilson", original: { name: "Edith Evanson", sameAs: null, image: null }, actor: { name: "Carol Kane", sameAs: null, image: "https://example.com/k.jpg" }, uncredited: false }]);
  assert.deepEqual(rolesOf("{not json"), []);
});

test("initials are the first and last words' first letters", () => {
  assert.equal(initials("James Stewart"), "JS");
  assert.equal(initials("Josh O'Connor"), "JO");
  assert.equal(initials("William H. Macy"), "WM");
  assert.equal(initials("Timothée Chalamet"), "TC");
  assert.equal(initials("Cher"), "C");
  assert.equal(initials(""), "?");
});

test("the registry draws a Dream Cast with this module, in one, preview and edit", async () => {
  const { lookup } = await import("../src/registry.js");
  const registry = JSON.parse(readFileSync(new URL("../renderers.json", import.meta.url), "utf8"));
  const e = lookup(registry, "application/ld+json", "DreamCast");
  assert.equal(e.matched, "application/ld+json;DreamCast");
  assert.equal(e.script, "/r/dream-cast.js");
  assert.deepEqual(e.modes, ["one", "preview", "edit"]);
  const { RENDERERS } = await import("../src/index.js");
  assert.ok("/r/dream-cast.js" in RENDERERS);
});

test("a portrait is asked of Wikimedia at a size; a record's preview, with its hash, outranks the body's image (plans/60)", () => {
  const stewart = rolesOf(ROPE)[0].original;
  const sized = portraitOf(stewart, undefined);
  assert.equal(new URL(sized.src).searchParams.get("width"), String(PORTRAIT_WIDTH));
  assert.equal(sized.hash, null);
  // Every portrait the Rope body names is asked at a width, none as the original file.
  for (const r of rolesOf(ROPE)) for (const person of [r.original, r.actor]) if (person?.image) assert.ok(new URL(portraitOf(person, undefined).src).searchParams.has("width"), person.name);
  const people = { [stewart.sameAs]: { id: "01REC", preview: { url: "https://commons.wikimedia.org/wiki/Special:FilePath/Stewart.jpg?width=500", hash: "AbCd", width: 40, height: 50 } } };
  assert.deepEqual(portraitOf(stewart, people), { src: `https://commons.wikimedia.org/wiki/Special:FilePath/Stewart.jpg?width=${PORTRAIT_WIDTH}`, hash: "AbCd" });
  assert.equal(portraitOf({ name: "No Picture", sameAs: null, image: null }, people), null);
  // A source that takes no size is left as given.
  assert.equal(portraitOf({ name: "X", image: "https://example.org/x.jpg" }, undefined).src, "https://example.org/x.jpg");
});

test("each recast role is a casting keyed as the catalog keys it; a kept role is none (plans/61)", async () => {
  const { castingsOf, PARTS } = await import("../src/dream-cast.js");
  const { partKey } = await import("@menagerie/spec/catalog/parts");
  // The renderer's parts are the catalog's, so the keys it posts are the ones the API checks.
  assert.deepEqual(entries.DreamCast.parts, PARTS);
  const body = { "@type": "DreamCast", roles: [
    { characterName: "Brandon Shaw", originalActor: { name: "John Dall" }, actor: { name: "Paul Mescal", sameAs: "wikidata:Q63242040" } },
    { characterName: "Rupert Cadell", originalActor: { name: "James Stewart" } },
    { characterName: "Phillip Morgan", originalActor: { name: "Farley Granger" }, actor: { name: "Josh O'Connor" } },
  ] };
  const parts = castingsOf(body).map((r) => r.part);
  assert.deepEqual(parts, [partKey(["Brandon Shaw", "wikidata:Q63242040"]), null, partKey(["Phillip Morgan", "Josh O'Connor"])]);
  // Reordered, each casting keeps its key.
  const reordered = castingsOf({ ...body, roles: [body.roles[2], body.roles[0]] }).map((r) => r.part);
  assert.deepEqual(reordered, [parts[2], parts[0]]);
});
