import { describe, expect, it } from "vitest";
import { parseCsv, parseTakeout, takeoutItems } from "../app/lib/takeout";

describe("Google Takeout CSV", () => {
  const csv = '﻿Title,Note,URL,Comment\n"Sey Coffee","get the bun","https://www.google.com/maps/place/Sey+Coffee/data=!4m2!3m1!1s0x89c25bd6e6d1c4e3:0x7f2b6a1d2c3e4f50",\n"Devoción, Williamsburg",,"https://maps.google.com/?cid=123","big room"\n,,,\n';
  it("parses quoted fields, embedded commas, and the BOM", () => {
    expect(parseCsv('a,"b,c","d""e"\n1,2,3')).toEqual([["a", "b,c", 'd"e'], ["1", "2", "3"]]);
    const rows = parseTakeout(csv);
    expect(rows).toEqual([
      { title: "Sey Coffee", note: "get the bun", url: "https://www.google.com/maps/place/Sey+Coffee/data=!4m2!3m1!1s0x89c25bd6e6d1c4e3:0x7f2b6a1d2c3e4f50" },
      { title: "Devoción, Williamsburg", note: "big room", url: "https://maps.google.com/?cid=123" },
    ]);
  });
  it("turns rows into add_items inputs that resolve by name and URL", () => {
    const items = takeoutItems(parseTakeout(csv));
    expect(items[0]).toEqual({ resolve: { type: "application/ld+json", subtype: "Place", hint: { text: "Sey Coffee", url: "https://www.google.com/maps/place/Sey+Coffee/data=!4m2!3m1!1s0x89c25bd6e6d1c4e3:0x7f2b6a1d2c3e4f50" } }, note: "get the bun" });
    expect(parseTakeout("nope,header\n1,2")).toEqual([]);
  });
});
