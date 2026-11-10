import { describe, expect, it } from "vitest";
import { castSection, characterName, parseCast } from "../src/credits/cast";
import casablanca from "./fixtures/cast/casablanca.wikitext?raw";
import eeaao from "./fixtures/cast/everything-everywhere-all-at-once.wikitext?raw";
import knivesOut from "./fixtures/cast/knives-out.wikitext?raw";
import paddington from "./fixtures/cast/paddington.wikitext?raw";
import parasite from "./fixtures/cast/parasite.wikitext?raw";
import primer from "./fixtures/cast/primer.wikitext?raw";
import rearWindow from "./fixtures/cast/rear-window.wikitext?raw";
import rope from "./fixtures/cast/rope.wikitext?raw";
import godfather from "./fixtures/cast/the-godfather.wikitext?raw";
import matrix from "./fixtures/cast/the-matrix.wikitext?raw";

// Plan 58, decision 4: the Cast sections of ten English Wikipedia film
// articles, saved as they were read, parsed into actor and character rows.

const pairs = (wikitext: string) => parseCast(wikitext).map((r) => [r.character, r.name]);

describe("Cast section parser (plans/58)", () => {
  it("reads Rope's nine credited parts in order, titles and all", () => {
    expect(pairs(rope)).toEqual([
      ["Rupert Cadell", "James Stewart"],
      ["Brandon Shaw", "John Dall"],
      ["Phillip Morgan", "Farley Granger"],
      ["Mr. Henry Kentley", "Cedric Hardwicke"],
      ["Mrs. Anita Atwater", "Constance Collier"],
      ["Kenneth Lawrence", "Douglas Dick"],
      ["Mrs. Wilson", "Edith Evanson"],
      ["David Kentley", "Dick Hogan"],
      ["Janet Walker", "Joan Chandler"],
    ]);
    expect(parseCast(rope).every((r) => r.link && !r.uncredited)).toBe(true);
  });

  it("drops the prose after a name, and marks the uncredited list (Casablanca)", () => {
    const rows = parseCast(casablanca);
    expect(rows.slice(0, 4).map((r) => r.character)).toEqual(["Rick Blaine", "Ilsa Lund", "Victor Laszlo", "Captain Louis Renault"]);
    expect(rows.find((r) => r.name === "S. Z. Sakall")?.character).toBe("Carl");
    expect(rows.find((r) => r.name === "Dooley Wilson")).toMatchObject({ character: "Sam", uncredited: false });
    expect(rows.find((r) => r.name === "Marcel Dalio")).toMatchObject({ character: "Emil the croupier", uncredited: true });
    expect(rows.every((r) => !/\. [A-Z]/.test(r.character) || /^(Mr|Mrs|Dr|Lt)\./.test(r.character))).toBe(true);
    expect(rows).toHaveLength(24);
  });

  it("keeps initials and quoted nicknames, and splits a shared part (Rear Window)", () => {
    const rows = parseCast(rearWindow);
    expect(rows[0]).toMatchObject({ name: "James Stewart", character: 'L. B. "Jeff" Jefferies' });
    expect(rows.find((r) => r.name === "Wendell Corey")?.character).toBe('Lt. Thomas "Tom" J. Doyle');
    expect(rows.find((r) => r.name === "Irene Winston")?.character).toBe("Mrs. Anna Thorwald");
    expect(rows.filter((r) => r.character === "the couple living above the Thorwalds").map((r) => r.name)).toEqual(["Sara Berner", "Frank Cady"]);
    expect(rows.find((r) => r.name === "Harry Landers")?.uncredited).toBe(true);
    // Hitchcock's cameo is a note in prose with no " as ": not a row.
    expect(rows.some((r) => r.name === "Alfred Hitchcock")).toBe(false);
  });

  it("follows piped links to the actor's article (Knives Out, The Matrix)", () => {
    expect(parseCast(knivesOut)[1]).toEqual({ name: "Chris Evans", link: "Chris Evans (actor)", character: "Hugh Ransom Drysdale", uncredited: false });
    expect(parseCast(knivesOut).find((r) => r.name === "Shyrley Rodriguez")).toMatchObject({ link: null, character: 'Alicia "Alice" Cabrera' });
    expect(pairs(matrix).slice(0, 4)).toEqual([
      ["Neo", "Keanu Reeves"],
      ["Morpheus", "Laurence Fishburne"],
      ["Trinity", "Carrie-Anne Moss"],
      ["Agent Smith", "Hugo Weaving"],
    ]);
    expect(parseCast(matrix).find((r) => r.name === "Robert Taylor")?.link).toBe("Robert Taylor (Australian actor)");
  });

  it("strips glosses and descriptions from the other films", () => {
    expect(pairs(parasite)[3]).toEqual(['Kim Ki-woo / "Kevin"', "Choi Woo-shik"]);
    expect(pairs(godfather).slice(0, 3)).toEqual([
      ["Vito Corleone", "Marlon Brando"],
      ["Michael Corleone", "Al Pacino"],
      ["Sonny Corleone", "James Caan"],
    ]);
    expect(pairs(godfather)).toHaveLength(35);
    expect(pairs(primer)).toEqual([
      ["Aaron", "Shane Carruth"],
      ["Abe", "David Sullivan"],
    ]);
    expect(pairs(paddington).find(([, n]) => n === "Ben Whishaw")?.[0]).toBe("Paddington Bear");
    expect(pairs(paddington).find(([, n]) => n === "Julie Walters")?.[0]).toBe("Mrs Bird");
    expect(pairs(eeaao).slice(0, 3)).toEqual([
      ["Evelyn Quan Wang", "Michelle Yeoh"],
      ["Joy Wang", "Stephanie Hsu"],
      ["Waymond Wang", "Ke Huy Quan"],
    ]);
    expect(pairs(eeaao).find(([, n]) => n === "James Hong")?.[0]).toBe("Gong Gong");
  });

  it("cuts a role at a description, never at a title's full stop", () => {
    expect(characterName("[[Rupert Cadell]], Brandon and Phillip's former housemaster")).toBe("Rupert Cadell");
    expect(characterName("Mr. Henry Kentley \u2013 David's father")).toBe("Mr. Henry Kentley");
    expect(characterName("Ilsa Lund. Bergman's official website says she was cast late.")).toBe("Ilsa Lund");
    expect(characterName("Janet Walker; David's fiancée")).toBe("Janet Walker");
    expect(characterName("Gong Gong (Cantonese for \"grandfather\")")).toBe("Gong Gong");
    expect(characterName("Dr. Strangelove \u2014 the scientist")).toBe("Dr. Strangelove");
  });

  it("finds the Cast section among an article's sections", () => {
    expect(castSection([{ line: "Plot", index: "1" }, { line: "Cast", index: "2" }])).toBe("2");
    expect(castSection([{ line: "Cast and characters", index: "3" }])).toBe("3");
    expect(castSection([{ line: "Casting", index: "4" }])).toBeNull();
  });
});
