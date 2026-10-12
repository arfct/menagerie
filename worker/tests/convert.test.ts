import { describe, expect, it } from "vitest";
import { checkBody } from "@menagerie/spec/catalog/schema";
import { MARBLE_MEDIA_TYPE, marbleParams, readMarble } from "@menagerie/renderers/marble";
import { convertFormer, defaultTitle, marbleFromRecord, normalizeArtifact, paletteFromText, promptFromText } from "../src/vocab/convert";
import { call, makePerson, type Json } from "./helpers";

// Former media types become JSON-LD on write (plans/43, step 5): the pure
// converters, every body they make passing its class's schema, and the
// conversion through POST /entities and add_items.

const CONTEXT = "https://types.artifact.com/context.jsonld";

describe("converting former bodies", () => {
  it("turns a palette list into a Palette, in order, names kept", () => {
    expect(paletteFromText("#1F5A3F\tForest\noklch( 94%  0.02 110 )  Paper\nc2410c\n")).toEqual({
      "@context": CONTEXT,
      "@type": "Palette",
      name: "Forest, Paper",
      colors: [
        { "@type": "Color", colorValue: "#1f5a3f", name: "Forest" },
        { "@type": "Color", colorValue: "oklch(94% 0.02 110)", name: "Paper" },
        { "@type": "Color", colorValue: "#c2410c" },
      ],
    });
  });

  it("turns a marble record into a Marble that draws the same marble", () => {
    for (const old of [{ color: "#2563eb", seed: 7 }, { color: "#ABC", seed: 99, style: "ribbon", swirls: 2, second: "#f00" }]) {
      const r = marbleFromRecord(JSON.stringify(old));
      expect("body" in r).toBe(true);
      const body = (r as { body: Json }).body;
      const a = readMarble(old);
      const b = readMarble(body);
      if (!("spec" in a) || !("spec" in b)) throw new Error("not a marble");
      expect(b.spec).toEqual(a.spec);
      expect(marbleParams(b.spec)).toEqual(marbleParams(a.spec));
    }
    expect(marbleFromRecord('{"color":"blue","seed":1}')).toEqual({ error: expect.stringContaining("color must be a hex color") });
    expect(marbleFromRecord("not json")).toEqual({ error: "Body is not JSON" });
  });

  it("turns a prompt's front matter into a Prompt's terms", () => {
    expect(promptFromText("---\nname: Editor\nkind: user\nmodel: gpt-5\ntags: [a, b]\ndescription: Cuts\n---\n\nEdit this.\n")).toEqual({
      "@context": CONTEXT,
      "@type": "Prompt",
      name: "Editor",
      text: "Edit this.",
      promptKind: "UserPrompt",
      intendedModel: "gpt-5",
      keywords: ["a", "b"],
      description: "Cuts",
    });
  });

  it("makes only bodies that pass their class's schema", () => {
    const made = [
      convertFormer("text/vnd.menagerie.colors", "#111\n#222  Two\n"),
      convertFormer(MARBLE_MEDIA_TYPE, '{"color":"#2563eb","seed":7,"style":"catseye","swirls":1}'),
      convertFormer("text/vnd.menagerie.prompt", "Just a line"),
      convertFormer("text/vnd.menagerie.prompt", "---\nkind: tool\n---\n# Heading\n\nBody"),
    ];
    for (const c of made) {
      expect(c && "body" in c).toBe(true);
      const { subtype, body, mediaType } = c as { subtype: string; body: Json; mediaType: string };
      expect(mediaType).toBe("application/ld+json");
      expect(checkBody(subtype, body), subtype).toEqual([]);
    }
  });

  it("keeps a body already in its JSON-LD form, and leaves other media types alone", () => {
    const palette = { "@type": "Palette", name: "Kept", colors: [{ "@type": "Color", colorValue: "#123" }] };
    expect(convertFormer("text/vnd.menagerie.colors", JSON.stringify(palette))).toEqual({ mediaType: "application/ld+json", subtype: "Palette", body: palette });
    expect(convertFormer("text/markdown", "# Hi")).toBeNull();
  });

  it("puts a palette's and a marble's JSON-LD in one normal form, and titles them by name", () => {
    expect(normalizeArtifact("Palette", { "@type": "Palette", name: "P", colors: [{ "@type": "Color", colorValue: " #ABCDEF ", name: " Sky " }, { "@type": "Color", colorValue: "RGB( 1  2 3 )", name: " " }] })).toEqual({
      "@type": "Palette",
      name: "P",
      colors: [{ "@type": "Color", colorValue: "#abcdef", name: "Sky" }, { "@type": "Color", colorValue: "rgb(1 2 3)" }],
    });
    expect(normalizeArtifact("Marble", { "@type": "Marble", baseColor: "#ABC", seed: 1, marbleStyle: "artifact:SwirlMarble" })).toMatchObject({ baseColor: "#aabbcc", marbleStyle: "SwirlMarble", name: "Blue swirl", version: "1" });
    expect(defaultTitle("application/ld+json", "Prompt", '{"@type":"Prompt","name":"Editor","text":"x"}')).toBe("Editor");
    expect(defaultTitle("application/ld+json", "Recipe", '{"@type":"Recipe","name":"Soup"}')).toBeNull();
  });
});

describe("former media types through the API", () => {
  it("stores each as its JSON-LD class, on create and on add, and hashes it as the new form", async () => {
    const p = await makePerson("converter");
    const palette = await call("POST", "/entities", { headers: p.headers, body: { media_type: "text/vnd.menagerie.colors", body: "#ff8800\n#0088ff\tSea\n" } });
    expect(palette.status).toBe(201);
    expect(palette.json).toMatchObject({ media_type: "application/ld+json", subtype: "Palette", title: "Sea" });
    expect(palette.json.problems).toBeUndefined();
    // The same colors written as JSON-LD, keys and hex case aside, are the same palette.
    const ld = await call("POST", "/entities", { headers: p.headers, body: { media_type: "application/ld+json", subtype: "Palette", body: JSON.stringify({ colors: [{ colorValue: "#FF8800", "@type": "Color" }, { "@type": "Color", name: "Sea", colorValue: "#0088ff" }], name: "Sea", "@type": "Palette", "@context": CONTEXT }) } });
    expect(ld.json.id).toBe(palette.json.id);

    const c = await call("POST", "/collections", { headers: p.headers, body: { title: "Mixed" } });
    const added = await call("POST", `/collections/${c.json.id}/items`, { headers: p.headers, body: { items: [
      { entity: { media_type: MARBLE_MEDIA_TYPE, body: '{"color":"#7c3aed","seed":5,"style":"catseye"}' } },
      { entity: { media_type: "text/vnd.menagerie.prompt", body: "---\nname: Planner\nkind: agent\n---\nPlan, then act." } },
    ] } });
    expect(added.status).toBe(200);
    const entities = (added.json.added as { entity: Json }[]).map((i) => i.entity);
    expect(entities.map((e) => [e.media_type, e.subtype, e.title])).toEqual([
      ["application/ld+json", "Marble", "Violet cat's eye"],
      ["application/ld+json", "Prompt", "Planner"],
    ]);
    // A pasted hint of the former list finds the stored palette by its hash.
    const found = await call("POST", "/entities/resolve", { headers: p.headers, body: { type: "text/vnd.menagerie.colors", hint: { body: "FF8800\n#0088ff  Sea" } } });
    expect((found.json.candidates as Json[])[0]).toMatchObject({ entity_id: palette.json.id, confidence: 1 });
  });
});
