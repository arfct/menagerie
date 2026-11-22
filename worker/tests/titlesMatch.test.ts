import { describe, expect, it } from "vitest";
import { editDistance, normalizeTitle, titleByPattern, titlesMatch } from "../src/entities/titles-match";
import { SEED_SOURCES } from "../src/entities/link-sources";

// Plan 69, decision 11: a join on a source's own id needs the link's title to
// name the thing, with small errors allowed; short names match only exactly.

const pattern = (kind: string) => SEED_SOURCES.find((s) => s.kind === kind)!.title_pattern;

describe("titlesMatch", () => {
  it("normalizes both names the same way", () => {
    expect(normalizeTitle("That's Dancing! (1985)")).toBe("thats dancing");
    expect(normalizeTitle("  The Café & Bar  ")).toBe("cafe and bar");
    expect(normalizeTitle("A Star Is Born [2018]")).toBe("star is born");
    expect(normalizeTitle("Thats   Dancing")).toBe("thats dancing");
    expect(normalizeTitle("Zoë’s Kitchen")).toBe("zoes kitchen");
  });

  it("counts a swap of neighbours as one edit", () => {
    expect(editDistance("dancing", "dacning")).toBe(1);
    expect(editDistance("dancing", "dancin")).toBe(1);
    expect(editDistance("", "abc")).toBe(3);
  });

  it("passes the film's titles from Rotten Tomatoes and TCM after their patterns", () => {
    const rt = titleByPattern("That's Dancing! | Rotten Tomatoes", pattern("rottentomatoes"));
    const tcm = titleByPattern("Watch That's Dancing! | TCM", pattern("tcm"));
    expect(rt).toBe("That's Dancing!");
    expect(tcm).toBe("That's Dancing!");
    expect(titlesMatch("That's Dancing!", rt!)).toBe(true);
    expect(titlesMatch("That's Dancing!", tcm!)).toBe(true);
  });

  it("passes small differences and a name inside a longer title", () => {
    expect(titlesMatch("That's Dancing!", "That's Dancing! (1985)")).toBe(true);
    expect(titlesMatch("That's Dancing!", "Thats Dancing")).toBe(true);
    expect(titlesMatch("That's Dancing!", "That's Dancin!")).toBe(true);
    expect(titlesMatch("That's Dancing!", "Watch That's Dancing!")).toBe(true);
    expect(titlesMatch("Tartine Bakery", "Tartine Bakery & Cafe")).toBe(true);
  });

  it("fails another name, and a short name that isn't the same", () => {
    expect(titlesMatch("That's Dancing!", "That's Entertainment!")).toBe(false);
    expect(titlesMatch("Mud", "Mud Bay")).toBe(false);
    expect(titlesMatch("Mud Bay", "Mud")).toBe(false);
    expect(titlesMatch("Mud", "mud")).toBe(true);
    expect(titlesMatch("Lucali", "Lucoli")).toBe(false);
    expect(titlesMatch("That's Dancing!", "")).toBe(false);
  });

  it("reads a Yelp title by its pattern, and leaves a title the pattern doesn't fit as it is", () => {
    expect(titleByPattern("Shukette - New York, NY", pattern("yelp"))).toBe("Shukette");
    expect(titleByPattern("Shukette - Yelp", pattern("yelp"))).toBe("Shukette");
    expect(titleByPattern("Mud Bay", pattern("yelp"))).toBe("Mud Bay");
    expect(titleByPattern("Anything", "(unclosed")).toBe("Anything");
    expect(titleByPattern("   ", null)).toBeNull();
  });
});
