import { describe, expect, it } from "vitest";
import { sharedType, typeLine } from "../app/lib/listing";
import { NO_MARKS, type Item } from "../app/lib/types";

// Plan 35: a single-type list says the type once; a mixed list names it on every row.

const note = { media_type: "text/markdown", subtype: null as string | null };
const recipe = { media_type: "application/ld+json", subtype: "Recipe" as string | null };
const restaurant = { media_type: "application/ld+json", subtype: "Restaurant" as string | null };
const item = (entity: typeof note, extra: Partial<Item> = {}): Item =>
  ({ id: "m1", entity: { id: "e1", title: "Sey", ...entity }, added_by: { id: "p1", handle: "dan", display_name: "Dan" }, marks: NO_MARKS, ...extra }) as unknown as Item;

describe("sharedType", () => {
  it("is null for an empty list", () => {
    expect(sharedType([])).toBeNull();
  });
  it("is the type when every thing shares it", () => {
    expect(sharedType([note, note, note])).toEqual(note);
    expect(sharedType([restaurant])).toEqual(restaurant);
  });
  it("is null when the list is mixed, however the types are ordered", () => {
    expect(sharedType([note, note, recipe])).toBeNull();
    expect(sharedType([recipe, note])).toBeNull();
  });
});

describe("typeLine", () => {
  it("names the type in a mixed list and leaves it out in a single-type one", () => {
    const i = item(recipe, { comment_count: 2, score: 7.25 });
    expect(typeLine(i, true)).toBe("Recipe · 7.3 · 2 comments");
    expect(typeLine(i, false)).toBe("7.3 · 2 comments");
  });
  it("is empty on a plain row of a single-type list, so the row keeps its line", () => {
    expect(typeLine(item(note), false)).toBe("");
    expect(typeLine(item(note))).toBe("Note");
  });
  it("hides the type exactly when the list shares one", () => {
    const list = [item(recipe), item(recipe)];
    const shared = sharedType(list.map((i) => i.entity));
    expect(list.map((i) => typeLine(i, !shared))).toEqual(["", ""]);
    const mixed = [...list, item(note)];
    const sharedMixed = sharedType(mixed.map((i) => i.entity));
    expect(mixed.map((i) => typeLine(i, !sharedMixed))).toEqual(["Recipe", "Recipe", "Note"]);
  });
});
