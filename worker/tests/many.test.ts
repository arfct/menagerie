import { describe, expect, it } from "vitest";
import { manyEntryFor } from "../app/lib/many";

// What draws every item at once (plans/13, 30, 42): the declared type decides
// first, so an empty Places collection opens on a map; else the one type every
// item with bytes shares; per section as for the page.

const LD = "application/ld+json";
const thing = (type: string, name: string) => ({ entity: { media_type: LD, subtype: type, body: JSON.stringify({ "@context": "https://schema.org", "@type": type, name, geo: { latitude: 51.5, longitude: -0.1 } }) } });
const declaredPlaces = { item_type: LD, item_subtype: "Place" };

describe("manyEntryFor", () => {
  it("is the map for places, and nothing for a mix", () => {
    const places = [thing("Place", "Tate"), thing("Place", "St John")];
    expect(manyEntryFor(places)?.many?.label).toBe("Map");
    expect(manyEntryFor([...places, thing("Recipe", "Soda bread")])).toBeNull();
    // Recipes have their own many view, so a recipe section is not drawn on the map.
    expect(manyEntryFor([thing("Recipe", "Soda bread")])?.many?.label).toBe("Recipes");
  });

  it("is nothing for an empty collection with no declared type", () => {
    expect(manyEntryFor([])).toBeNull();
    expect(manyEntryFor([], { item_type: null })).toBeNull();
  });

  it("is the declared type's for an empty collection declared as Places", () => {
    expect(manyEntryFor([], declaredPlaces)?.many?.label).toBe("Map");
    // Items that do not draw on it still keep it off.
    expect(manyEntryFor([thing("Recipe", "Soda bread")], declaredPlaces)).toBeNull();
    // A type with no many view has none, declared or not.
    expect(manyEntryFor([], { item_type: LD, item_subtype: "Book" })).toBeNull();
  });

  it("decides each section from its own things", () => {
    const places = [thing("Place", "Tate")];
    const recipes = [thing("Recipe", "Soda bread")];
    // One page with both has no many; the sections do on their own.
    expect(manyEntryFor([...places, ...recipes])).toBeNull();
    expect(manyEntryFor(places)?.many?.label).toBe("Map");
    expect(manyEntryFor(recipes)?.many?.label).toBe("Recipes");
    expect(manyEntryFor([thing("Book", "Tigana")])).toBeNull();
  });
});
