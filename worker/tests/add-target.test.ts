import { describe, expect, it } from "vitest";
import { ADD_PATTERN, addTarget } from "../app/lib/addTarget";

describe("the Share dialog's add line", () => {
  it("reads a handle, with or without its @", () => {
    expect(addTarget("ada")).toEqual({ kind: "handle", handle: "ada" });
    expect(addTarget(" @ada-l ")).toEqual({ kind: "handle", handle: "ada-l" });
  });

  it("reads an email address, trimmed and in lower case", () => {
    expect(addTarget(" Ada.L+lists@Example.co.uk ")).toEqual({ kind: "email", email: "ada.l+lists@example.co.uk" });
  });

  it("reads neither from half an address, two addresses, or nothing", () => {
    for (const t of ["", "ada@", "ada@example", "@ada@example", "ada@example.com bo@example.com", "a b"]) expect(addTarget(t)).toBeNull();
  });

  it("compiles as an input's pattern, which browsers read with the v flag", () => {
    const re = new RegExp(`^(?:${ADD_PATTERN})$`, "v");
    expect(re.test("@ada")).toBe(true);
    expect(re.test("ada@example.com")).toBe(true);
    expect(re.test("ada@")).toBe(false);
  });
});
