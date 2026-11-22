import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as vocab from "./index.js";
import { checkBody, catalogTypes, findType, shapeLine, typeSchema, validateAgainstVocabulary } from "../catalog/schema.js";
import { entries, isKnown, wikidataClasses } from "../catalog/index.js";

// The vocabulary (plans/43): Artifact's overlay on schema.org, one name space with media types.

describe("the vocabulary", () => {
  it("is sound: every class reaches schema.org's Thing, every domain and range resolves, no name is schema.org's, enumerations have members, no media type has two classes", () => {
    assert.deepEqual(vocab.validate(), []);
  });

  it("agrees with the catalog: parents match, shapes name real properties, examples fit, every drawn media type has a class", () => {
    assert.deepEqual(validateAgainstVocabulary(), []);
  });

  it("finds a term by name, prefixed name, or IRI, schema.org's first", () => {
    assert.equal(vocab.idOf("Recipe"), "schema:Recipe");
    assert.equal(vocab.idOf("https://schema.org/Recipe"), "schema:Recipe");
    assert.equal(vocab.idOf("http://schema.org/Recipe"), "schema:Recipe");
    assert.equal(vocab.idOf("Palette"), "artifact:Palette");
    assert.equal(vocab.idOf("https://types.artifact.com/Palette"), "artifact:Palette");
    assert.equal(vocab.idOf("artifact:Recipe"), null);
    assert.equal(vocab.term("Palette")?.url, "https://types.artifact.com/Palette");
    assert.equal(vocab.term("Recipe")?.url, "https://schema.org/Recipe");
  });

  it("extends schema.org: our classes sit in its tree", () => {
    assert.deepEqual(vocab.classChain("Marble"), ["artifact:Marble", "schema:VisualArtwork", "schema:CreativeWork", "schema:Thing"]);
    assert.deepEqual(vocab.classChain("Contact"), ["artifact:Contact", "schema:Person", "schema:Thing"]);
    assert.ok(vocab.isSubclass("Wine", "Product"));
    assert.ok(vocab.isEnumeration("MarbleStyle"));
    assert.deepEqual(vocab.membersOf("PromptKind").map((m) => m.name), ["SystemPrompt", "UserPrompt", "SkillPrompt", "AgentPrompt"]);
    // A class reads its own properties and every ancestor's.
    const palette = vocab.propertiesOf("Palette").map((p) => p.id);
    assert.ok(palette.includes("artifact:colors") && palette.includes("schema:keywords") && palette.includes("schema:name"));
  });

  it("places every media type in one class, wildcards and former types included", () => {
    assert.equal(vocab.classForMediaType("text/vcard"), "artifact:Contact");
    assert.equal(vocab.classForMediaType("application/gpx+xml"), "artifact:Route");
    assert.equal(vocab.classForMediaType("text/markdown"), "schema:TextDigitalDocument");
    assert.equal(vocab.classForMediaType("image/png"), "schema:ImageObject");
    assert.equal(vocab.classForMediaType("TEXT/URI-LIST; charset=utf-8"), "schema:WebPage");
    assert.equal(vocab.classForMediaType("text/vnd.menagerie.colors"), "artifact:Palette");
    assert.equal(vocab.classForMediaType("font/woff2"), "artifact:Typeface");
    assert.equal(vocab.classForMediaType("application/ld+json", "Book"), "schema:Book");
    assert.equal(vocab.classForMediaType("application/x-unknown"), null);
    assert.ok(vocab.isFormerMediaType("application/vnd.menagerie.marble+json"));
    assert.ok(!vocab.isFormerMediaType("text/vcard"));
  });

  it("writes a context that reads as schema.org with Artifact's words", () => {
    const ctx = vocab.context()["@context"];
    assert.equal(ctx["@vocab"], "https://schema.org/");
    assert.equal(ctx.artifact, "https://types.artifact.com/");
    assert.equal(ctx.Palette, "artifact:Palette");
    assert.deepEqual(ctx.colors, { "@id": "artifact:colors", "@container": "@list" });
    assert.deepEqual(ctx.marbleStyle, { "@id": "artifact:marbleStyle", "@type": "@vocab" });
    // schema.org's own terms come from @vocab, never redefined.
    assert.equal(ctx.name, undefined);
  });
});

describe("a type by either name", () => {
  it("answers the same type for its class and its media types", () => {
    for (const n of ["Contact", "artifact:Contact", "text/vcard", "application/ld+json;Contact", "https://types.artifact.com/Contact"]) assert.equal(findType(n)?.class, "artifact:Contact", n);
    assert.equal(findType("text/markdown")?.class, "schema:TextDigitalDocument");
    assert.deepEqual(findType("text/markdown")?.write, { media_type: "text/markdown", subtype: null });
    assert.equal(findType("Nope"), null);
    assert.equal(findType("colors"), null, "a property is not a type");
    assert.equal(findType("application/x-unknown"), null);
  });

  it("writes the form the product draws: JSON-LD once drawn, the current media type until then", () => {
    const drawsNone = () => false;
    const drawsOld = (mt, sub) => sub !== "Palette";
    assert.deepEqual(findType("Palette", { drawable: drawsOld })?.write, { media_type: "text/vnd.menagerie.colors", subtype: null });
    assert.deepEqual(findType("Palette", { drawable: () => true })?.write, { media_type: "application/ld+json", subtype: "Palette" });
    assert.deepEqual(findType("Palette", { drawable: drawsNone })?.write, { media_type: "application/ld+json", subtype: "Palette" });
    // Asking by a former media type still answers what to write now.
    assert.deepEqual(findType("text/vnd.menagerie.colors", { drawable: () => true })?.write, { media_type: "application/ld+json", subtype: "Palette" });
    const pending = typeSchema("Palette", { drawable: drawsOld });
    assert.equal(pending?.json_schema, null);
    assert.match(pending?.note ?? "", /moving to JSON-LD.*text\/vnd\.menagerie\.colors/);
  });
});

describe("a type's schema", () => {
  it("describes an Artifact type completely: chain, properties with ranges and members, JSON Schema, example, context", () => {
    const s = typeSchema("Marble");
    assert.ok(s);
    assert.equal(s.source, "artifact");
    assert.deepEqual(s.chain, ["Marble", "VisualArtwork", "CreativeWork", "Thing"]);
    assert.equal(s.context, "https://types.artifact.com/context.jsonld");
    const style = s.properties.find((p) => p.name === "marbleStyle");
    assert.deepEqual(style?.members, ["SwirlMarble", "CatseyeMarble", "RibbonMarble"]);
    assert.equal(s.properties.find((p) => p.name === "seed")?.required, true);
    assert.equal(s.properties.find((p) => p.name === "version")?.source, "schema.org");
    assert.deepEqual(s.json_schema?.required, ["@type", "baseColor", "seed"]);
    assert.deepEqual(s.example, entries.Marble.example);
  });

  it("references nested shapes by $defs, which do not require their own @type", () => {
    const s = typeSchema("Palette");
    assert.ok(s?.json_schema);
    const schema = /** @type {any} */ (s.json_schema);
    assert.deepEqual(schema.$defs.Color.required, ["colorValue"]);
    assert.deepEqual(schema.properties.colors.items, { $ref: "#/$defs/Color" });
    assert.equal(shapeLine("Palette"), "name, colors[]: {colorValue, name}, description?, creator?, keywords?, url?");
  });

  it("describes a schema.org type loosely: its common and card properties, nothing required", () => {
    const s = typeSchema("Book");
    assert.equal(s?.source, "schema.org");
    assert.equal(s?.shaped, false);
    assert.deepEqual(s?.properties.map((p) => p.name), ["name", "description", "image", "url", "author", "datePublished"]);
    assert.deepEqual(s?.json_schema?.required, []);
    assert.ok(s?.identity.some((i) => i.scheme === "isbn"));
  });

  it("answers a stored-as-bytes type with its media types and no JSON Schema", () => {
    const s = typeSchema("text/markdown");
    assert.equal(s?.class, "schema:TextDigitalDocument");
    assert.deepEqual(s?.media_types, ["text/markdown", "text/plain"]);
    assert.equal(s?.json_schema, null);
    assert.equal(s?.context, null);
  });
});

describe("checking a body", () => {
  it("passes every shaped type's own example", () => {
    for (const [name, e] of Object.entries(entries)) if (e.shape) assert.deepEqual(checkBody(name, e.example), [], name);
  });

  it("reports where a body misses, what was expected, and what was found", () => {
    const problems = checkBody("Marble", { "@type": "Marble", baseColor: "#2563eb", seed: "12", marbleStyle: "swirl" });
    assert.deepEqual(problems.map((p) => [p.path, p.expected, p.found]), [
      ["/seed", "integer", '"12"'],
      ["/marbleStyle", "one of SwirlMarble, CatseyeMarble, RibbonMarble", '"swirl"'],
    ]);
    assert.equal(problems[0]?.schema_url, "https://types.artifact.com/Marble");
    assert.match(problems[0]?.message ?? "", /^\/seed: expected integer, found "12"\.$/);
  });

  it("reports a missing required property, a wrong @type, and inside nested nodes", () => {
    const problems = checkBody("Palette", { "@type": "Book", name: "x", colors: [{ colorValue: "#fff" }, { colorValue: 3 }, "red"] });
    assert.deepEqual(problems.map((p) => p.path), ["/@type", "/colors/1/colorValue", "/colors/2"]);
    assert.deepEqual(checkBody("Palette", { "@type": ["CreativeWork", "artifact:Palette"], name: "x" }).map((p) => p.path), ["/colors"]);
  });

  it("holds a Dream Cast to its roles: the example fits, a cameo may name no character, uncredited is a boolean (plans/59)", () => {
    assert.deepEqual(checkBody("DreamCast", entries.DreamCast.example), []);
    assert.equal(/** @type {any} */ (entries.DreamCast.example).roles.length, 4);
    const problems = checkBody("DreamCast", { "@type": "DreamCast", name: "x", about: "Rope", roles: [{ "@type": "Recast", uncredited: "yes" }] });
    assert.deepEqual(problems.map((p) => p.path), ["/roles/0/uncredited"]);
    assert.deepEqual(checkBody("DreamCast", { "@type": "DreamCast", name: "x", about: "Rope", roles: { "@type": "Recast", characterName: "A" } }).map((p) => p.path), ["/roles"], "roles is ordered, so a list");
    assert.equal(shapeLine("DreamCast"), "name, about, roles[]: {characterName, originalActor, actor, uncredited}, description?, creator?");
  });

  it("takes a single value or a list wherever JSON-LD does, and leaves schema.org types alone", () => {
    assert.deepEqual(checkBody("Prompt", { "@type": "Prompt", name: "a", text: "b", keywords: "one" }), []);
    assert.deepEqual(checkBody("Prompt", { "@type": "Prompt", name: "a", text: "b", keywords: ["one", "two"] }), []);
    assert.deepEqual(checkBody("Recipe", { "@type": "Recipe", name: 3 }), []);
  });
});

describe("the catalog as agents list it", () => {
  const types = catalogTypes();

  it("lists each type once, a media type folded into the class that has its own entry", () => {
    const contact = types.filter((t) => t.class === "artifact:Contact");
    assert.equal(contact.length, 1);
    assert.deepEqual(contact[0]?.media_types, ["application/ld+json", "text/vcard"]);
    assert.ok(!types.some((t) => t.media_type === "text/vcard"));
    assert.ok(!types.some((t) => t.media_type === "text/vnd.menagerie.colors"));
    assert.ok(types.some((t) => t.media_type === "text/markdown" && t.class === "schema:TextDigitalDocument"));
  });

  it("gives every JSON-LD type a class and a schema page, and Artifact types a shape", () => {
    for (const t of types.filter((x) => x.media_type === "application/ld+json")) {
      assert.ok(t.class, `${t.subtype} has a class`);
      assert.ok(t.schema_url?.startsWith("https://"), `${t.subtype} has a schema page`);
    }
    assert.equal(types.find((t) => t.subtype === "Route")?.shape?.startsWith("name, url, activity?"), true);
  });
});

describe("Wikidata classes (plans/69, decision 4)", () => {
  it("map each class an item names to a catalog type, and agree with the catalog's own lists", () => {
    assert.equal(vocab.wikidataType(["Q11424"]), "Movie");
    assert.equal(vocab.wikidataType(["Q5"]), "Person");
    assert.equal(vocab.wikidataType(["Q999999999", "Q571"]), "Book");
    assert.equal(vocab.wikidataType(["Q999999999"]), null);
    for (const [q, { type }] of Object.entries(vocab.wikidataTypes())) {
      assert.match(q, /^Q\d+$/);
      assert.ok(isKnown(type), `${q}: ${type} is not a catalog type`);
    }
    for (const { q, type } of wikidataClasses()) assert.equal(vocab.wikidataTypes()[q]?.type, type, `${q} is ${type} in the catalog`);
  });
});
