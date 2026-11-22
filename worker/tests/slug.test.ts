import { describe, expect, it } from "vitest";
import { canonicalThingPath, collectionBase, entityPath, itemPathIn } from "../app/lib/urls";
import { slugify } from "../src/collections/store";
import { collectionIdPath, idOfSegment, thingSegment, titleSlug } from "../src/slug";

// Title slugs (plans/68): a thing's address carries its title before its id,
// and every older form (the bare id, an earlier title) still finds it.

const ID = "01M7GWKVZS2SMXARPND7YV3FEJ";
const id = ID.toLowerCase();

describe("titleSlug", () => {
  it("folds accents and punctuation into hyphenated words", () => {
    expect(titleSlug("Café de Flore, Paris")).toBe("cafe-de-flore-paris");
    expect(titleSlug("  Ichiran — Shibuya!  ")).toBe("ichiran-shibuya");
  });

  it("cuts a long title at a word, not inside one", () => {
    expect(titleSlug("The quick brown fox jumps over the lazy dog", 20)).toBe("the-quick-brown-fox");
    expect(titleSlug("Supercalifragilisticexpialidocious", 10)).toBe("supercalif");
  });

  it("is empty when nothing Latin is left", () => {
    expect(titleSlug("一蘭 渋谷")).toBe("");
  });

  it("keeps a list's fallback", () => {
    expect(slugify("一蘭")).toBe("list");
    expect(slugify("Tokyo ramen")).toBe("tokyo-ramen");
  });
});

describe("thingSegment and idOfSegment", () => {
  it("puts the title before the id, in lowercase", () => {
    expect(thingSegment({ id: ID, title: "Ichiran Shibuya" })).toBe(`ichiran-shibuya-${id}`);
    expect(entityPath({ id: ID, title: "Ichiran Shibuya" })).toBe(`/e/ichiran-shibuya-${id}`);
  });

  it("is the id alone with no usable title", () => {
    expect(thingSegment({ id: ID, title: null })).toBe(id);
    expect(thingSegment({ id: ID, title: "一蘭" })).toBe(id);
  });

  it("reads the id back from any form", () => {
    expect(idOfSegment(`ichiran-shibuya-${id}`)).toBe(ID);
    expect(idOfSegment(ID)).toBe(ID);
    expect(idOfSegment(id)).toBe(ID);
    expect(idOfSegment(`an-old-title-${ID}`)).toBe(ID);
    // A title that ends in 26 letters is not mistaken for an id without the id after it.
    expect(idOfSegment("e1")).toBe("e1");
  });

  it("names the canonical address only when the one asked for differs", () => {
    const e = { id: ID, title: "Ichiran Shibuya" };
    expect(canonicalThingPath(`/e/${ID}`, e)).toBe(`/e/ichiran-shibuya-${id}`);
    expect(canonicalThingPath(`/@ty/ramen/e/old-name-${id}`, e)).toBe(`/@ty/ramen/e/ichiran-shibuya-${id}`);
    expect(canonicalThingPath(`/e/ichiran-shibuya-${id}`, e)).toBeNull();
  });

  it("opens an item under its collection and closes back to it", () => {
    const path = itemPathIn("/@ty/ramen", { id: ID, title: "Ichiran Shibuya" });
    expect(path).toBe(`/@ty/ramen/e/ichiran-shibuya-${id}`);
    expect(collectionBase(path)).toBe("/@ty/ramen");
    expect(collectionBase(`/saved/e/${ID}`)).toBe("/saved");
  });

  it("gives a collection's permanent address its title before its id", () => {
    expect(collectionIdPath({ id: ID, title: "Tokyo ramen" })).toBe(`/c/tokyo-ramen-${id}`);
    expect(collectionIdPath({ id: ID, title: "一蘭" })).toBe(`/c/${id}`);
    // A guessed slug with no id stays a slug, for /c/{slug}.
    expect(idOfSegment("tokyo-ramen")).toBe("tokyo-ramen");
  });
});
