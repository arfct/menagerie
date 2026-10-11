import { test } from "node:test";
import assert from "node:assert/strict";
import { fold, initials, parseProperty, parseVCard, serializeVCard, splitName, telHref, unfold } from "../src/contact.js";

// The contact renderer's reading of a vCard (plans/42, 7): versions 3 and
// 4, folded lines, N and ADR parts, several TEL with types, and a photo as
// a URL; and the vCard 4 the form writes, which reads back as itself.

const V3 = [
  "BEGIN:VCARD",
  "VERSION:3.0",
  "N:Lovelace;Ada;Augusta;Countess;",
  "FN:Ada Lovelace",
  "ORG:Analytical Engines;Research",
  "TITLE:Programmer",
  "TEL;TYPE=WORK,VOICE:+44 20 7946 0958",
  "TEL;TYPE=CELL:+44 7700 900123",
  "EMAIL;TYPE=INTERNET;TYPE=HOME:ada@example.com",
  "URL:https://example.com/ada",
  "ADR;TYPE=HOME:;;12 St James's Square;London;;SW1Y 4JH;United Kingdom",
  "PHOTO;VALUE=URI:https://example.com/ada.jpg",
  "NOTE:Wrote the first program\\, in 1843. A long note that goes on and on so th",
  " at it has to be folded across two lines\\; it still reads as one.",
  "END:VCARD",
].join("\r\n");

const V4 = [
  "BEGIN:VCARD",
  "VERSION:4.0",
  "FN:Grace Hopper",
  "N:Hopper;Grace;Brewster Murray;;",
  "ORG:United States Navy",
  "TEL;TYPE=\"work,voice\";VALUE=uri:tel:+1-555-555-0100",
  "TEL;TYPE=home:tel:+1-555-555-0199",
  "EMAIL:grace@example.mil",
  "PHOTO:data:image/jpeg;base64,/9j/4AAQ",
  "item1.URL:https://example.mil/grace",
  "END:VCARD",
].join("\n");

test("folded lines join and a property splits into name, parameters, and value", () => {
  assert.deepEqual(unfold("A:one\r\n two\r\nB:three\n\tfour"), ["A:onetwo", "B:threefour"]);
  const p = parseProperty("item1.TEL;TYPE=WORK,VOICE;PREF=1:+1 555");
  assert.deepEqual(p, { name: "TEL", params: { TYPE: ["WORK", "VOICE"], PREF: ["1"] }, value: "+1 555" });
  // A bare parameter is a type, as vCard 2.1 wrote them; a quoted value may hold a colon.
  assert.deepEqual(parseProperty("TEL;HOME:+1").params, { TYPE: ["HOME"] });
  assert.equal(parseProperty('X;LABEL="a:b":v').value, "v");
  assert.equal(parseProperty("no colon"), null);
});

test("a vCard 3 reads whole: N parts, ORG units, typed TELs, the address, the photo, and the unfolded note", () => {
  const c = parseVCard(V3);
  assert.equal(c.version, "3.0");
  assert.equal(c.fn, "Ada Lovelace");
  assert.deepEqual(c.n, { family: "Lovelace", given: "Ada", additional: "Augusta", prefix: "Countess", suffix: "" });
  assert.equal(c.org, "Analytical Engines, Research");
  assert.equal(c.title, "Programmer");
  assert.deepEqual(c.tels, [{ value: "+44 20 7946 0958", types: ["work"] }, { value: "+44 7700 900123", types: ["cell"] }]);
  assert.deepEqual(c.emails, [{ value: "ada@example.com", types: ["home"] }]);
  assert.deepEqual(c.urls, [{ value: "https://example.com/ada", types: [] }]);
  assert.equal(c.adrs.length, 1);
  assert.deepEqual({ ...c.adrs[0] }, { pobox: "", ext: "", street: "12 St James's Square", locality: "London", region: "", postal: "SW1Y 4JH", country: "United Kingdom", types: ["home"], label: null });
  assert.equal(c.photo, "https://example.com/ada.jpg");
  assert.equal(c.note, "Wrote the first program, in 1843. A long note that goes on and on so that it has to be folded across two lines; it still reads as one.");
});

test("a vCard 4 reads too: tel: URIs stripped, quoted types, a grouped URL, a data photo", () => {
  const c = parseVCard(V4);
  assert.equal(c.version, "4.0");
  assert.equal(c.fn, "Grace Hopper");
  assert.equal(c.n.additional, "Brewster Murray");
  assert.deepEqual(c.tels, [{ value: "+1-555-555-0100", types: ["work"] }, { value: "+1-555-555-0199", types: ["home"] }]);
  assert.deepEqual(c.urls, [{ value: "https://example.mil/grace", types: [] }]);
  assert.equal(c.photo, "data:image/jpeg;base64,/9j/4AAQ");
  assert.equal(c.title, null);
  assert.equal(c.note, null);
});

test("a card with no FN takes its name from N; no card at all is null", () => {
  assert.equal(parseVCard("BEGIN:VCARD\nVERSION:4.0\nN:Turing;Alan;;Dr;\nEND:VCARD").fn, "Dr Alan Turing");
  assert.equal(parseVCard("just text"), null);
  assert.equal(parseVCard(""), null);
});

test("the form's vCard 4 reads back as itself, escaped and folded", () => {
  const body = serializeVCard({ fn: "Ada Lovelace", org: "Analytical Engines", title: "Programmer, First", tels: ["+44 20 7946 0958"], emails: ["ada@example.com"], urls: ["https://example.com/ada"], note: "Wrote the first program, in 1843; a note long enough that the line must fold at seventy-five characters.\nSecond line." });
  assert.ok(body.startsWith("BEGIN:VCARD\r\nVERSION:4.0\r\nFN:Ada Lovelace\r\nN:Lovelace;Ada;;;\r\n"));
  assert.ok(body.includes("TITLE:Programmer\\, First\r\n"));
  assert.ok(body.includes("TEL;VALUE=uri:tel:+442079460958\r\n"));
  assert.ok(body.endsWith("END:VCARD\r\n"));
  for (const line of body.split("\r\n")) assert.ok(line.length <= 75, `folded: ${line.length}`);
  const c = parseVCard(body);
  assert.equal(c.fn, "Ada Lovelace");
  assert.deepEqual(c.n, { family: "Lovelace", given: "Ada", additional: "", prefix: "", suffix: "" });
  assert.equal(c.org, "Analytical Engines");
  assert.equal(c.title, "Programmer, First");
  assert.deepEqual(c.tels, [{ value: "+442079460958", types: [] }]);
  assert.deepEqual(c.emails, [{ value: "ada@example.com", types: [] }]);
  assert.equal(c.note, "Wrote the first program, in 1843; a note long enough that the line must fold at seventy-five characters.\nSecond line.");
  // Empty fields write nothing.
  assert.equal(serializeVCard({ fn: "Solo", tels: [""], emails: [], urls: [""] }), "BEGIN:VCARD\r\nVERSION:4.0\r\nFN:Solo\r\nN:;Solo;;;\r\nEND:VCARD\r\n");
});

test("names split, initials, tel links, and folding", () => {
  assert.deepEqual(splitName("Grace Brewster Murray Hopper"), { family: "Hopper", given: "Grace", additional: "Brewster Murray", prefix: "", suffix: "" });
  assert.equal(splitName("  "), null);
  assert.equal(initials("Ada Lovelace"), "AL");
  assert.equal(initials("grace brewster hopper"), "GH");
  assert.equal(initials("Cher"), "C");
  assert.equal(initials(""), "?");
  assert.equal(telHref("+44 (0)20 7946-0958"), "tel:+4402079460958");
  assert.equal(telHref("call me"), null);
  assert.equal(fold("short"), "short");
  assert.equal(fold("x".repeat(80)), "x".repeat(75) + "\r\n " + "x".repeat(5));
});
