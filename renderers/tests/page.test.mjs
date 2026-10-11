import { test } from "node:test";
import assert from "node:assert/strict";
import { dateOf, hostOf, nameOf, parse } from "../src/page.js";

// The page renderer's reading of its two bodies (plans/42): a JSON-LD
// WebPage, and the older uri-list of bare addresses.

const PAGE = JSON.stringify({ "@context": "https://schema.org", "@type": "WebPage", url: "https://www.glass.example/why", name: "Why marbles roll", description: "A short history.", image: "https://glass.example/i.jpg", publisher: { "@type": "Organization", name: "Glass Weekly", logo: "https://glass.example/fav.png" }, author: { "@type": "Person", name: "R. Glass" }, datePublished: "2026-10-09" });

test("a WebPage body reads as itself, with the title filled from the thing's title when the record has none", () => {
  const p = parse({ media_type: "application/ld+json", subtype: "WebPage", body: PAGE, title: null });
  assert.equal(p.name, "Why marbles roll");
  assert.equal(p.publisher.name, "Glass Weekly");
  assert.deepEqual(p.more, []);
  const untitled = parse({ media_type: "application/ld+json", subtype: "WebPage", body: JSON.stringify({ "@type": "WebPage", url: "https://a.example/x" }), title: "Given" });
  assert.equal(untitled.name, "Given");
  const bare = parse({ media_type: "application/ld+json", subtype: "WebPage", body: JSON.stringify({ "@type": "WebPage", url: "https://www.a.example/x" }), title: null });
  assert.equal(bare.name, "a.example");
});

test("a uri-list body is its first address as a page, the rest kept as more links", () => {
  const p = parse({ media_type: "text/uri-list", body: "# a comment\nhttps://one.example/\nhttps://two.example/\n", title: "One" });
  assert.equal(p.url, "https://one.example/");
  assert.equal(p.name, "One");
  assert.deepEqual(p.more, ["https://two.example/"]);
  assert.equal(parse({ media_type: "text/uri-list", body: "" }), null);
  assert.equal(parse({ media_type: "application/ld+json", body: "not json" }), null);
});

test("hosts, names, and dates read for the site line", () => {
  assert.equal(hostOf("https://www.theverge.com/a/b"), "theverge.com");
  assert.equal(hostOf("nonsense"), "nonsense");
  assert.equal(nameOf({ "@type": "Organization", name: "The Verge" }), "The Verge");
  assert.equal(nameOf([{ name: "A" }, { name: "B" }]), "A");
  assert.equal(nameOf("plain"), "plain");
  assert.equal(nameOf(null), null);
  assert.equal(dateOf("2026-10-09"), new Date("2026-10-09").toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }));
  assert.equal(dateOf("sometime"), "sometime");
  assert.equal(dateOf(undefined), null);
});
