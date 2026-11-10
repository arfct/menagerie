import { describe, expect, it } from "vitest";
import { generalAccess } from "../app/lib/access";

// The share dialog's general access reads from the grants: a link (or Friends)
// stays chosen when people are also named, where `visibility` reads "custom".
describe("a share dialog's general access", () => {
  it("keeps Anyone with the link beside people named one by one", () => {
    expect(generalAccess([{ principal_kind: "person" }, { principal_kind: "link" }])).toBe("link");
    expect(generalAccess([{ principal_kind: "group" }, { principal_kind: "friends" }, { principal_kind: "person" }])).toBe("friends");
  });

  it("is Private with no grants or only named people, and Public over everything", () => {
    expect(generalAccess([])).toBe("private");
    expect(generalAccess([{ principal_kind: "person" }, { principal_kind: "group" }])).toBe("private");
    expect(generalAccess([{ principal_kind: "link" }, { principal_kind: "public" }])).toBe("public");
  });
});
