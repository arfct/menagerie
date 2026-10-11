import { test } from "node:test";
import assert from "node:assert/strict";
import { describeRule, parseFilters } from "../src/filters.js";
import { attrs, decode, elements, rootIs, textOf } from "../src/xml.js";

// The mail filter renderer's reading of Gmail's Atom export (plans/42),
// and the tag scanner under it.

const FEED = `<?xml version='1.0' encoding='UTF-8'?><feed xmlns='http://www.w3.org/2005/Atom' xmlns:apps='http://schemas.google.com/apps/2006'>
<title>Mail Filters</title><id>tag:mail.google.com,2008:filters:1</id>
<entry><category term='filter'></category><title>Mail Filter</title><id>tag:mail.google.com,2008:filter:1</id><content></content>
<apps:property name='from' value='news@example.com'/>
<apps:property name="subject" value="Weekly &amp; more"/>
<apps:property name='label' value='Reading'/>
<apps:property name='shouldArchive' value='true'/>
<apps:property name='shouldMarkAsRead' value='false'/>
<apps:property name='sizeOperator' value='s_sl'/><apps:property name='sizeUnit' value='s_smb'/>
</entry>
<entry><title>Mail Filter</title>
<apps:property name='hasTheWord' value='unsubscribe'/>
<apps:property name='hasAttachment' value='true'/>
<apps:property name='size' value='5'/><apps:property name='sizeOperator' value='s_sl'/><apps:property name='sizeUnit' value='s_smb'/>
<apps:property name='shouldTrash' value='true'/>
<apps:property name='forwardTo' value='me@example.org'/>
</entry>
<entry><title>Empty</title></entry>
</feed>`;

test("one rule per entry, criteria then actions, false flags dropped", () => {
  const f = parseFilters(FEED);
  assert.equal(f.title, "Mail Filters");
  assert.equal(f.rules.length, 3);
  assert.deepEqual(f.rules[0].criteria, [{ key: "from", label: "from", value: "news@example.com" }, { key: "subject", label: "subject", value: "Weekly & more" }]);
  assert.deepEqual(f.rules[0].actions, ["Label Reading", "Archive"]);
  assert.deepEqual(f.rules[1].criteria.map((c) => c.label), ["has", "has attachment", "larger than"]);
  assert.equal(f.rules[1].criteria[2].value, "5 MB");
  assert.deepEqual(f.rules[1].actions, ["Delete", "Forward to me@example.org"]);
  assert.equal(describeRule(f.rules[0]), "from: news@example.com · subject: Weekly & more → Label Reading, Archive");
  assert.equal(describeRule(f.rules[2]), "everything → nothing");
});

test("anything that is not a filter feed reads as null", () => {
  assert.equal(parseFilters("<feed xmlns='http://www.w3.org/2005/Atom'><entry/></feed>"), null);
  assert.equal(parseFilters("<OpenSearchDescription/>"), null);
  assert.equal(parseFilters(""), null);
});

test("the tag scanner reads elements by name with any prefix, attributes in either quote, and CDATA", () => {
  assert.deepEqual(attrs(`a='1' b="two &lt; three" c:d='x'`), { a: "1", b: "two < three", "c:d": "x" });
  assert.equal(decode("&#39;&#x41;&amp;&unknown;"), "'A&&unknown;");
  const found = elements("<r><x:item k='1'>one</x:item><item k='2'/><item>two <b>bold</b></item><items>no</items></r>", "item");
  assert.deepEqual(found.map((e) => [e.attrs.k ?? null, e.text]), [["1", "one"], ["2", ""], [null, "two bold"]]);
  assert.equal(textOf("<![CDATA[<keep> &amp;]]> &amp; <drop/>"), "<keep> &amp; &");
  assert.equal(rootIs("<?xml version='1.0'?>\n<!-- c -->\n<os:OpenSearchDescription xmlns:os='x'>", "opensearchdescription"), true);
  assert.equal(rootIs("<feed>", "OpenSearchDescription"), false);
});
