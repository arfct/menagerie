import { test } from "node:test";
import assert from "node:assert/strict";
import { checkBody } from "../../spec/catalog/schema.js";
import { contactFromVCard, postalAddress } from "../src/vcard.js";
import { cardOf, contactFromForm } from "../src/contact.js";

// Contacts on the vocabulary (plans/43, 5): a vCard 3 or 4 reads as an
// Artifact Contact, every one passes the Contact schema, the renderer reads
// both shapes into one card, and the form writes a Contact.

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
  "EMAIL;TYPE=WORK:ada@engines.example",
  "URL:https://example.com/ada",
  "ADR;TYPE=HOME:;;12 St James's Square;London;;SW1Y 4JH;United Kingdom",
  "PHOTO;VALUE=URI:https://example.com/ada.jpg",
  "NOTE:Wrote the first program\\, in 1843.",
  "END:VCARD",
].join("\r\n");

const V4 = [
  "BEGIN:VCARD",
  "VERSION:4.0",
  "FN:Grace Hopper",
  "N:Hopper;Grace;Brewster Murray;;",
  "ORG:United States Navy",
  "TITLE:Rear Admiral",
  "TEL;TYPE=\"work,voice\";VALUE=uri:tel:+1-555-555-0100",
  "TEL;TYPE=home:tel:+1-555-555-0199",
  "EMAIL:grace@example.mil",
  "ADR;TYPE=work:PO Box 1;Suite 2;1 Navy Way;Arlington;VA;22202;USA",
  "ADR;TYPE=home:;;;;;;",
  "PHOTO:data:image/jpeg;base64,/9j/4AAQ",
  "item1.URL:https://example.mil/grace",
  "END:VCARD",
].join("\n");

test("a vCard 3 reads as a Contact: N, ORG, TITLE, several TEL and EMAIL, ADR, PHOTO, NOTE", () => {
  const c = contactFromVCard(V3);
  assert.deepEqual(c, {
    "@context": "https://types.artifact.com/context.jsonld",
    "@type": "Contact",
    name: "Ada Lovelace",
    givenName: "Ada",
    familyName: "Lovelace",
    telephone: ["+44 20 7946 0958", "+44 7700 900123"],
    email: ["ada@example.com", "ada@engines.example"],
    address: { "@type": "PostalAddress", streetAddress: "12 St James's Square", addressLocality: "London", postalCode: "SW1Y 4JH", addressCountry: "United Kingdom" },
    jobTitle: "Programmer",
    worksFor: { "@type": "Organization", name: "Analytical Engines, Research" },
    url: "https://example.com/ada",
    image: "https://example.com/ada.jpg",
    description: "Wrote the first program, in 1843.",
  });
  assert.deepEqual(checkBody("Contact", c), []);
});

test("a vCard 4 reads too: tel: URIs, an empty ADR dropped, a PO box, a data photo left out", () => {
  const c = contactFromVCard(V4);
  assert.equal(c.name, "Grace Hopper");
  assert.equal(c.givenName, "Grace");
  assert.equal(c.familyName, "Hopper");
  assert.deepEqual(c.telephone, ["+1-555-555-0100", "+1-555-555-0199"]);
  assert.equal(c.email, "grace@example.mil");
  assert.deepEqual(c.address, { "@type": "PostalAddress", streetAddress: "1 Navy Way, Suite 2", postOfficeBoxNumber: "PO Box 1", addressLocality: "Arlington", addressRegion: "VA", postalCode: "22202", addressCountry: "USA" });
  assert.equal(c.jobTitle, "Rear Admiral");
  assert.deepEqual(c.worksFor, { "@type": "Organization", name: "United States Navy" });
  assert.equal(c.url, "https://example.mil/grace");
  assert.equal(c.image, undefined);
  assert.deepEqual(checkBody("Contact", c), []);
});

test("a card named only by N or ORG still has a name; no card, or no name, is null", () => {
  assert.equal(contactFromVCard("BEGIN:VCARD\nVERSION:4.0\nN:Turing;Alan;;Dr;\nEND:VCARD").name, "Dr Alan Turing");
  const org = contactFromVCard("BEGIN:VCARD\nVERSION:3.0\nORG:Acme\nEND:VCARD");
  assert.equal(org.name, "Acme");
  assert.equal(org.worksFor, undefined);
  assert.equal(contactFromVCard("BEGIN:VCARD\nVERSION:4.0\nTEL:+1\nEND:VCARD"), null);
  assert.equal(contactFromVCard("just text"), null);
  assert.equal(postalAddress({ pobox: "", ext: "", street: "", locality: "", region: "", postal: "", country: "", types: [], label: "1 Main St" }), "1 Main St");
});

test("the renderer reads a Contact and a vCard into the same card", () => {
  const ld = cardOf({ media_type: "application/ld+json", subtype: "Contact", body: JSON.stringify(contactFromVCard(V3)) });
  const old = cardOf({ media_type: "text/vcard", body: V3 });
  for (const c of [ld, old]) {
    assert.equal(c.fn, "Ada Lovelace");
    assert.equal(c.title, "Programmer");
    assert.equal(c.org, "Analytical Engines, Research");
    assert.deepEqual(c.tels.map((t) => t.value), ["+44 20 7946 0958", "+44 7700 900123"]);
    assert.deepEqual(c.emails.map((t) => t.value), ["ada@example.com", "ada@engines.example"]);
    assert.deepEqual(c.adrs.map((a) => a.value), ["12 St James's Square, London, SW1Y 4JH, United Kingdom"]);
    assert.equal(c.photo, "https://example.com/ada.jpg");
  }
  // Only the vCard knows a number's kind.
  assert.deepEqual(old.tels[0].types, ["work"]);
  assert.equal(cardOf({ media_type: "application/ld+json", body: "not json" }), null);
});

test("the form writes a Contact over the one it edits, keeping what it does not show", () => {
  const base = contactFromVCard(V3);
  const out = contactFromForm({ name: "Ada King", worksFor: "", jobTitle: "Countess", telephone: "+44 1", email: "", url: "https://ada.example", description: "" }, base);
  assert.equal(out.name, "Ada King");
  assert.equal(out.givenName, "Ada");
  assert.equal(out.familyName, "King");
  assert.equal(out.jobTitle, "Countess");
  assert.equal(out.worksFor, undefined);
  // The first number is the form's; the second stays.
  assert.deepEqual(out.telephone, ["+44 1", "+44 7700 900123"]);
  assert.equal(out.email, "ada@engines.example");
  assert.equal(out.url, "https://ada.example");
  assert.deepEqual(out.address, base.address);
  assert.equal(out.image, base.image);
  assert.equal(out.description, undefined);
  assert.deepEqual(checkBody("Contact", out), []);
  const fresh = contactFromForm({ name: "Cher", telephone: "", email: "cher@example.com" });
  assert.deepEqual(fresh, { "@context": "https://types.artifact.com/context.jsonld", "@type": "Contact", name: "Cher", givenName: "Cher", email: "cher@example.com" });
});
