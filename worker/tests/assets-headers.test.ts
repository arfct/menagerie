import { describe, expect, it } from "vitest";
import headersFile from "../public/_headers?raw";

/** Parses a Workers Assets _headers file into path pattern -> header map. */
function parse(text: string): Map<string, Record<string, string>> {
  const rules = new Map<string, Record<string, string>>();
  let current: Record<string, string> | null = null;
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      current = {};
      rules.set(line.trim(), current);
    } else if (current) {
      const i = line.indexOf(":");
      current[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
    }
  }
  return rules;
}

describe("static asset caching", () => {
  const rules = parse(headersFile);

  it("marks hashed build assets immutable for a year", () => {
    expect(rules.get("/assets/*")?.["cache-control"]).toBe("public, max-age=31536000, immutable");
  });

  it("sets no long cache on anything else, so HTML revalidates", () => {
    expect([...rules.keys()]).toEqual(["/assets/*"]);
  });
});
