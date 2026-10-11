import { describe, expect, it } from "vitest";
import { typeFor } from "../src/entities/types";
import { call, makePerson } from "./helpers";

// Fonts (plans/42, 8): a font is its file, stored as bytes, global by hash,
// served back whole from the bytes route for the specimen to load.

// A TrueType directory with no tables: enough to be bytes that are not text.
const SFNT = [0, 1, 0, 0, 0, 0, 0, 0x10, 0, 0, 0, 0, 0xff, 0xfe, 0x80, 0x00];
const b64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes));

describe("fonts", () => {
  it("knows the four font types as global, identified by hash", () => {
    for (const mt of ["font/ttf", "font/otf", "font/woff", "font/woff2"]) expect(typeFor(mt)).toMatchObject({ key: "font", mode: "global", publicRecord: false });
  });

  it("stores a font file as bytes, one thing for two people, and serves it back as its type", async () => {
    const ada = await makePerson("ada");
    const bob = await makePerson("bob");
    const mine = await call("POST", "/entities", { headers: ada.headers, body: { media_type: "font/ttf", bytes_base64: b64(SFNT), title: "Glass Sans" } });
    expect(mine.status).toBe(201);
    expect(mine.json.body).toBeNull();
    const theirs = await call("POST", "/entities", { headers: bob.headers, body: { media_type: "font/ttf", bytes_base64: b64(SFNT) } });
    expect(theirs.json.id).toBe(mine.json.id);

    const bytes = await call("GET", `/entities/${mine.json.id}/bytes`, { headers: bob.headers });
    expect(bytes.status).toBe(200);
    expect(bytes.headers.get("content-type")).toBe("font/ttf");
    expect([...bytes.bytes]).toEqual(SFNT);
  });
});
