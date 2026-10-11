import { test } from "node:test";
import assert from "node:assert/strict";
import { fillTemplate, parseSearch } from "../src/search.js";

// The search renderer's reading of an OpenSearch description (plans/42).

const OSD = `<?xml version="1.0" encoding="UTF-8"?>
<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">
  <ShortName>Glass</ShortName>
  <Description>Search Glass Weekly &amp; friends</Description>
  <InputEncoding>UTF-8</InputEncoding>
  <Image height="16" width="16" type="image/x-icon">https://glass.example/favicon.ico</Image>
  <Url type="application/x-suggestions+json" template="https://glass.example/suggest?q={searchTerms}"/>
  <Url type="text/html" method="get" template="https://glass.example/search?q={searchTerms}&amp;page={startPage?}"/>
</OpenSearchDescription>`;

test("name, description, the HTML template, suggestions, and the image", () => {
  const s = parseSearch(OSD);
  assert.equal(s.name, "Glass");
  assert.equal(s.description, "Search Glass Weekly & friends");
  assert.equal(s.template, "https://glass.example/search?q={searchTerms}&page={startPage?}");
  assert.equal(s.method, "GET");
  assert.equal(s.suggestions, "https://glass.example/suggest?q={searchTerms}");
  assert.equal(s.image, "https://glass.example/favicon.ico");
  assert.equal(s.encoding, "UTF-8");
});

test("a description with only an untyped Url still has a template; anything else reads as null", () => {
  const s = parseSearch(`<OpenSearchDescription><ShortName>X</ShortName><Url template="https://x.example/?q={searchTerms}"/></OpenSearchDescription>`);
  assert.equal(s.template, "https://x.example/?q={searchTerms}");
  assert.equal(s.image, null);
  assert.equal(parseSearch("<feed/>"), null);
  assert.equal(parseSearch(""), null);
});

test("the template takes the terms encoded and drops the optional parameters", () => {
  assert.equal(fillTemplate("https://x.example/?q={searchTerms}&p={startPage?}&l={language}", "a b&c"), "https://x.example/?q=a%20b%26c&p=&l=*");
});
