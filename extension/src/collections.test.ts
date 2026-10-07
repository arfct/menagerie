import { describe, expect, it } from "vitest";
import { addTargets, panelCollections } from "./collections";
import { collectionUrl } from "./config";
import type { CollectionSummary } from "./types";

const c = (id: string, updated_at: string, over: Partial<CollectionSummary> = {}): CollectionSummary => ({
  id,
  title: id,
  role: "admin",
  kind: "list",
  slug: id,
  owner: { handle: "ada" },
  item_count: 0,
  updated_at,
  ...over,
});

const saved = c("saved", "2026-01-01T00:00:00Z", { kind: "saved", title: "Saved" });

describe("panelCollections", () => {
  it("puts Saved first, then the rest by most recently updated", () => {
    const mine = [c("old", "2026-03-01T00:00:00Z"), c("new", "2026-10-01T00:00:00Z"), c("mid", "2026-06-01T12:00:00Z")];
    expect(panelCollections(saved, mine).map((x) => x.id)).toEqual(["saved", "new", "mid", "old"]);
  });

  it("keeps Saved first even when another collection is newer", () => {
    const mine = [c("fresh", "2026-12-31T00:00:00Z")];
    expect(panelCollections(saved, mine)[0]!.id).toBe("saved");
  });

  it("drops a second copy of Saved from the list", () => {
    const mine = [c("a", "2026-02-01T00:00:00Z"), { ...saved }, c("x", "2026-02-02T00:00:00Z", { kind: "saved" })];
    expect(panelCollections(saved, mine).map((x) => x.id)).toEqual(["saved", "a"]);
  });

  it("keeps the server's order for ties and unreadable dates last", () => {
    const mine = [c("b", "not a date"), c("t1", "2026-05-05T00:00:00Z"), c("t2", "2026-05-05T00:00:00Z")];
    expect(panelCollections(saved, mine).map((x) => x.id)).toEqual(["saved", "t1", "t2", "b"]);
  });

  it("works without Saved", () => {
    expect(panelCollections(null, [c("a", "2026-01-01T00:00:00Z"), c("b", "2026-02-01T00:00:00Z")]).map((x) => x.id)).toEqual(["b", "a"]);
  });

  it("does not change the list it was given", () => {
    const mine = [c("a", "2026-01-01T00:00:00Z"), c("b", "2026-02-01T00:00:00Z")];
    panelCollections(saved, mine);
    expect(mine.map((x) => x.id)).toEqual(["a", "b"]);
  });
});

describe("addTargets", () => {
  it("keeps Saved and the collections the person can add to, in order", () => {
    const list = [saved, c("mine", "2026-01-01T00:00:00Z"), c("viewer", "2026-01-01T00:00:00Z", { role: "view" }), c("editor", "2026-01-01T00:00:00Z", { role: "edit" })];
    expect(addTargets(list).map((x) => x.id)).toEqual(["saved", "mine", "editor"]);
  });
});

describe("collectionUrl", () => {
  it("is /saved for Saved and /@handle/slug otherwise", () => {
    expect(collectionUrl(saved)).toBe("https://menagerie.fyi/saved");
    expect(collectionUrl(c("x", "", { slug: "tacos", owner: { handle: "ada" } }))).toBe("https://menagerie.fyi/@ada/tacos");
  });
});
