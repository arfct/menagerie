import { test } from "node:test";
import assert from "node:assert/strict";
import { frontMatter, nameOf, parseBlocks, parseInline, plain, titleOf } from "../src/markdown.js";

// The markdown renderer's two parsers (plans/42): the block tree and the
// inline marks, the same subset the product's own markdown reads, plus
// fenced code, rules, tables, and images; and a prompt's front matter.

test("headings, paragraphs, and rules", () => {
  const b = parseBlocks("# Title\n\nOne line\nsecond line\n\n---\n\n## Sub ##\n");
  assert.deepEqual(b.map((x) => x.type), ["heading", "paragraph", "rule", "heading"]);
  assert.equal(b[0].level, 1);
  assert.deepEqual(b[0].inline, ["Title"]);
  assert.deepEqual(b[1].inline, ["One line", { type: "br" }, "second line"]);
  assert.deepEqual(b[3].inline, ["Sub"]);
  assert.equal(b[3].level, 2);
});

test("bullet and numbered lists, nested by indent, kept together across a blank line", () => {
  const b = parseBlocks("- one\n- two\n  - two b\n\n- three\n\n1. first\n2) second");
  assert.equal(b.length, 2);
  assert.equal(b[0].type, "list");
  assert.equal(b[0].ordered, false);
  assert.equal(b[0].items.length, 3);
  assert.deepEqual(b[0].items[0], [{ type: "paragraph", inline: ["one"] }]);
  assert.equal(b[0].items[1][1].type, "list");
  assert.deepEqual(b[0].items[1][1].items[0][0].inline, ["two b"]);
  assert.equal(b[1].ordered, true);
  assert.equal(b[1].start, 1);
  assert.equal(b[1].items.length, 2);
  assert.equal(parseBlocks("3. c\n4. d")[0].start, 3);
});

test("quotes hold blocks; fenced code keeps its text and language", () => {
  const b = parseBlocks("> quoted *line*\n> more\n\n```js\nconst a = 1;\n\n# not a heading\n```\n~~~\nplain\n~~~");
  assert.equal(b[0].type, "quote");
  assert.equal(b[0].blocks[0].type, "paragraph");
  assert.equal(b[0].blocks[0].inline[1].type, "em");
  assert.deepEqual(b[1], { type: "code", lang: "js", text: "const a = 1;\n\n# not a heading" });
  assert.deepEqual(b[2], { type: "code", lang: null, text: "plain" });
});

test("tables read their header, alignment, and rows; a rule after a pipe is still a rule", () => {
  const [t] = parseBlocks("| Name | Count |\n|:---|---:|\n| a | 1 |\n| b \\| c | 2 |");
  assert.equal(t.type, "table");
  assert.deepEqual(t.align, ["left", "right"]);
  assert.deepEqual(t.header.map(plain), ["Name", "Count"]);
  assert.deepEqual(t.rows.map((r) => r.map(plain)), [["a", "1"], ["b | c", "2"]]);
  const b = parseBlocks("a | b\n---");
  assert.deepEqual(b.map((x) => x.type), ["paragraph", "rule"]);
});

test("inline marks: code, strong, emphasis, links to web addresses, images, autolinks", () => {
  assert.deepEqual(parseInline("a `b` **c** *d* _e_ snake_case_word"), [
    "a ", { type: "code", text: "b" }, " ", { type: "strong", children: ["c"] }, " ", { type: "em", children: ["d"] }, " ", { type: "em", children: ["e"] }, " snake_case_word",
  ]);
  assert.deepEqual(parseInline("[site](https://a.example/x) ![pic](https://a.example/i.png) <https://b.example>"), [
    { type: "link", text: ["site"], href: "https://a.example/x" }, " ", { type: "image", alt: "pic", src: "https://a.example/i.png" }, " ", { type: "link", text: ["https://b.example"], href: "https://b.example" },
  ]);
  // A link to anything but a web address stays text, so nothing in a note can call a scheme.
  assert.deepEqual(parseInline("[x](javascript:alert(1))"), ["[x](javascript:alert(1))"]);
  assert.deepEqual(parseInline("**bold with `code`**"), [{ type: "strong", children: ["bold with ", { type: "code", text: "code" }] }]);
  assert.equal(plain(parseInline("**a** [b](https://c.example) `d`")), "a b d");
});

test("the title is the first heading, else the first line, trimmed", () => {
  assert.equal(titleOf("Some words\n\n# Later heading"), "Later heading");
  assert.equal(titleOf("Just *a* line\nmore"), "Just a line more");
  assert.equal(titleOf(""), "");
  assert.equal(titleOf(`# ${"x".repeat(100)}`).length, 80);
});

test("a prompt's front matter reads simple keys and tags, and the body follows it", () => {
  const { meta, body } = frontMatter("---\nname: Editor\nmodel: \"gpt-5\"\nkind: system\ntags: [writing, tone]\nnot a key\n---\n\nYou are an editor.\n");
  assert.deepEqual(meta, { name: "Editor", model: "gpt-5", kind: "system", tags: ["writing", "tone"] });
  assert.equal(body, "You are an editor.\n");
  assert.deepEqual(frontMatter("# No front\n---\n"), { meta: null, body: "# No front\n---\n" });
  assert.deepEqual(frontMatter("---\nname: open"), { meta: null, body: "---\nname: open" });
  assert.equal(frontMatter("---\ntags: a, b\n---\nx").meta.tags.join(), "a,b");
  assert.equal(nameOf("---\nname: Editor\n---\n# Heading"), "Editor");
  assert.equal(nameOf("---\nkind: user\n---\n# Heading"), "Heading");
  assert.equal(nameOf("# Plain note"), "Plain note");
});
