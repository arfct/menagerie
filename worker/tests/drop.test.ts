import { describe, expect, it } from "vitest";
import { anchorFor, arrange, dropMessage, effectFor, incoming, isApple, MENAGERIE_TYPE, outgoing } from "../app/lib/drop";
import type { Item } from "../app/lib/types";

// The drop model (plans/52): what a drop does, where it lands, and what
// things become outside the browser and are taken as coming back in.

const none = { altKey: false, metaKey: false, ctrlKey: false, shiftKey: false };
const list = { collectionId: "a", saved: false, canEdit: true };
const saved = { collectionId: "s", saved: true, canEdit: true };
const theirs = { collectionId: "t", saved: false, canEdit: false };
const other = { collectionId: "b", canEdit: true };

describe("what a drop does", () => {
  it("moves within a collection, and can't move what the person can't change", () => {
    expect(effectFor(list, { collectionId: "a", canEdit: true }, none, true)).toBe("move");
    expect(effectFor({ ...list, canEdit: false }, { collectionId: "a", canEdit: false }, none, true)).toBeNull();
  });

  it("copies between collections and moves out of Saved by default", () => {
    expect(effectFor(list, other, none, true)).toBe("copy");
    expect(effectFor(saved, other, none, true)).toBe("move");
  });

  it("follows the platform's keys: ⌥ copies and ⌘ moves on a Mac, Ctrl and Shift elsewhere", () => {
    expect(effectFor(list, other, { ...none, metaKey: true }, true)).toBe("move");
    expect(effectFor(saved, other, { ...none, altKey: true }, true)).toBe("copy");
    expect(effectFor(list, other, { ...none, shiftKey: true }, false)).toBe("move");
    expect(effectFor(saved, other, { ...none, ctrlKey: true }, false)).toBe("copy");
    // ⌘ means nothing on Windows, and Shift nothing on a Mac.
    expect(effectFor(list, other, { ...none, metaKey: true }, false)).toBe("copy");
    expect(effectFor(list, other, { ...none, shiftKey: true }, true)).toBe("copy");
  });

  it("only copies from a collection the person can only view, and never into one", () => {
    expect(effectFor(theirs, other, { ...none, metaKey: true }, true)).toBe("copy");
    expect(effectFor(list, { collectionId: "b", canEdit: false }, none, true)).toBeNull();
  });

  it("knows Apple platforms", () => {
    expect(isApple("MacIntel")).toBe(true);
    expect(isApple("iPad")).toBe(true);
    expect(isApple("Win32")).toBe(false);
    expect(isApple("Linux x86_64")).toBe(false);
  });
});

describe("where a drop lands", () => {
  const order = ["a", "b", "c", "d"];
  it("lands after the item, or after the one before it", () => {
    expect(anchorFor(order, "b", "after", ["d"])).toBe("b");
    expect(anchorFor(order, "b", "before", ["d"])).toBe("a");
    expect(anchorFor(order, "a", "before", ["d"])).toBeNull();
  });

  it("skips the dragged items when finding the one before", () => {
    expect(anchorFor(order, "c", "before", ["b"])).toBe("a");
    expect(anchorFor(order, "b", "after", ["b", "a"])).toBeNull();
  });

  it("arranges the list as the drop will leave it", () => {
    const rows = ["a", "b", "c", "d"].map((id) => ({ id, section: id === "d" ? "s2" : null }));
    const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
    expect(ids(arrange(rows, ["d"], "a", null, (i) => i.section === null))).toEqual(["a", "d", "b", "c"]);
    expect(ids(arrange(rows, ["a", "b"], null, "s2", (i) => i.section === "s2"))).toEqual(["c", "a", "b", "d"]);
    expect(arrange(rows, ["a"], "d", "s2", () => false).find((r) => r.id === "a")!.section).toBe("s2");
    // An empty section takes them at the end, where its things will be drawn.
    expect(ids(arrange(rows, ["b"], null, "s3", (i) => i.section === "s3"))).toEqual(["a", "c", "d", "b"]);
  });
});

const item = (entity: Partial<Item["entity"]>, id = "i1"): Item =>
  ({ id, entity: { id: "e1", media_type: "application/ld+json", subtype: "Book", title: "Tigana", body: null, preview_url: "https://covers.example/1.jpg", ...entity }, position: 1, added_by: { id: "p", handle: "ada", display_name: "Ada" }, created_at: "" }) as unknown as Item;

describe("what things become outside", () => {
  const at = { origin: "https://menagerie.fyi", pathFor: (i: Item) => `/@ada/books/e/${i.entity.id}`, source: { collectionId: "c1", saved: false, canEdit: true } };

  it("gives each thing's address, a line of text, an HTML card, and Menagerie's own data", () => {
    const out = outgoing([item({}), item({ id: "e2", title: "Ysabel" }, "i2")], at);
    expect(out["text/uri-list"]).toBe("https://menagerie.fyi/@ada/books/e/e1\r\nhttps://menagerie.fyi/@ada/books/e/e2");
    expect(out["text/plain"]).toContain("Tigana\nhttps://menagerie.fyi/@ada/books/e/e1");
    expect(out["text/html"]).toContain('<img src="https://covers.example/1.jpg"');
    expect(out["text/html"]).toContain("<b>Tigana</b>");
    expect(JSON.parse(out[MENAGERIE_TYPE])).toMatchObject({ type: "menagerie-items", collectionId: "c1", itemIds: ["i1", "i2"], titles: ["Tigana", "Ysabel"], origin: "https://menagerie.fyi" });
  });

  it("gives a web page's own address, and a note's own words", () => {
    const page = outgoing([item({ media_type: "text/uri-list", body: "https://example.com/post", title: "A post" })], at);
    expect(page["text/uri-list"]).toBe("https://example.com/post");
    const note = outgoing([item({ media_type: "text/markdown", body: "Buy *eggs*", title: "Buy eggs" })], at);
    expect(note["text/plain"]).toBe("Buy *eggs*");
  });

  it("escapes names in the HTML", () => {
    const out = outgoing([item({ title: '<script>"x"</script>' })], at);
    expect(out["text/html"]).not.toContain("<script>");
    expect(out["text/html"]).toContain("&lt;script&gt;");
  });
});

describe("what comes in", () => {
  const reader = (data: Record<string, string>) => (type: string) => data[type] ?? null;
  const origin = "https://menagerie.fyi";

  it("takes Menagerie's own data first, from this deployment only", () => {
    const own = JSON.stringify({ type: "menagerie-items", collectionId: "c1", saved: false, canEdit: true, itemIds: ["i1"], entityIds: ["e1"], origin });
    expect(incoming(reader({ [MENAGERIE_TYPE]: own, "text/uri-list": "https://x.test" }), [], origin)).toMatchObject({ kind: "menagerie", dragged: { itemIds: ["i1"] } });
    const elsewhere = JSON.stringify({ type: "menagerie-items", itemIds: ["i1"], origin: "http://localhost:5173" });
    expect(incoming(reader({ [MENAGERIE_TYPE]: elsewhere, "text/uri-list": "https://x.test/a" }), [], origin)).toEqual({ kind: "urls", urls: ["https://x.test/a"] });
  });

  it("takes files next, then links, then text", () => {
    const file = new File(["x"], "a.png", { type: "image/png" });
    expect(incoming(reader({ "text/uri-list": "https://x.test" }), [file], origin)).toMatchObject({ kind: "files" });
    expect(incoming(reader({ "text/uri-list": "# comment\r\nhttps://a.test/1\r\nhttps://a.test/2", "text/plain": "hi" }), [], origin)).toEqual({ kind: "urls", urls: ["https://a.test/1", "https://a.test/2"] });
    expect(incoming(reader({ "text/html": '<p><a href="https://b.test/?a=1&amp;b=2">B</a></p>' }), [], origin)).toEqual({ kind: "urls", urls: ["https://b.test/?a=1&b=2"] });
    expect(incoming(reader({ "text/plain": "  https://c.test/page  " }), [], origin)).toEqual({ kind: "urls", urls: ["https://c.test/page"] });
    expect(incoming(reader({ "text/plain": "Ramiro, Lisbon" }), [], origin)).toEqual({ kind: "text", text: "Ramiro, Lisbon" });
    expect(incoming(reader({}), [], origin)).toBeNull();
  });
});

describe("what a drop says", () => {
  it("names one thing, or counts several", () => {
    expect(dropMessage("move", ["Tigana"], "Dinner")).toBe("Moved Tigana to Dinner");
    expect(dropMessage("copy", ["a", "b", "c"], "Books")).toBe("Copied 3 things to Books");
  });
});
