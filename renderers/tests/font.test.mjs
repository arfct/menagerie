import { test } from "node:test";
import assert from "node:assert/strict";
import { readNames } from "../src/font.js";

// The font renderer's name-table reader (plans/42, 8), against sfnt
// buffers built here: a TrueType file with Windows and Mac records, a CFF
// `OTTO` with typographic names, a collection, and things that are not fonts.

const utf16 = (s) => Uint8Array.from([...s].flatMap((c) => [c.charCodeAt(0) >> 8, c.charCodeAt(0) & 0xff]));
const ascii = (s) => Uint8Array.from([...s].map((c) => c.charCodeAt(0)));

/** A `name` table from records of { platform, encoding, language, id, text }. */
function nameTable(records) {
  const strings = [];
  let total = 0;
  const recs = records.map((r) => {
    const bytes = r.platform === 1 ? ascii(r.text) : utf16(r.text);
    const offset = total;
    strings.push(bytes);
    total += bytes.length;
    return { ...r, bytes, offset };
  });
  const head = 6 + recs.length * 12;
  const out = new Uint8Array(head + total);
  const v = new DataView(out.buffer);
  v.setUint16(0, 0);
  v.setUint16(2, recs.length);
  v.setUint16(4, head);
  recs.forEach((r, i) => {
    const at = 6 + i * 12;
    v.setUint16(at, r.platform);
    v.setUint16(at + 2, r.encoding);
    v.setUint16(at + 4, r.language);
    v.setUint16(at + 6, r.id);
    v.setUint16(at + 8, r.bytes.length);
    v.setUint16(at + 10, r.offset);
    out.set(r.bytes, head + r.offset);
  });
  return out;
}

/** An sfnt with the given version tag and tables (tag to bytes), the directory first. */
function sfnt(version, tables, at = 0) {
  const entries = Object.entries(tables);
  const dir = 12 + entries.length * 16;
  let size = at + dir;
  const placed = entries.map(([tag, bytes]) => {
    const offset = size;
    size += bytes.length + ((4 - (bytes.length % 4)) % 4);
    return { tag, bytes, offset };
  });
  const out = new Uint8Array(size);
  const v = new DataView(out.buffer);
  if (version === "ttcf") {
    out.set(ascii("ttcf"), 0);
    v.setUint32(4, 0x00010000);
    v.setUint32(8, 1);
    v.setUint32(12, at);
    v.setUint32(at, 0x00010000);
  } else if (typeof version === "string") out.set(ascii(version), at);
  else v.setUint32(at, version);
  v.setUint16(at + 4, entries.length);
  placed.forEach((p, i) => {
    const rec = at + 12 + i * 16;
    out.set(ascii(p.tag), rec);
    v.setUint32(rec + 8, p.offset);
    v.setUint32(rec + 12, p.bytes.length);
    out.set(p.bytes, p.offset);
  });
  return out.buffer;
}

const win = (id, text, language = 0x409) => ({ platform: 3, encoding: 1, language, id, text });
const mac = (id, text) => ({ platform: 1, encoding: 0, language: 0, id, text });

test("a TrueType file's family and style read from its Windows English records, ahead of the Mac ones", () => {
  const buf = sfnt(0x00010000, { cmap: new Uint8Array(4), name: nameTable([mac(1, "Mac Family"), mac(2, "Mac Regular"), win(1, "Glass Sans"), win(2, "Italic"), win(4, "Glass Sans Italic")]) });
  assert.deepEqual(readNames(buf), { family: "Glass Sans", style: "Italic", full: "Glass Sans Italic" });
});

test("a CFF OTTO prefers the typographic family and subfamily when the file has them", () => {
  const buf = sfnt("OTTO", { name: nameTable([win(1, "Glass Serif Display"), win(2, "Regular"), win(16, "Glass Serif"), win(17, "Display Regular")]), "CFF ": new Uint8Array(2) });
  assert.deepEqual(readNames(buf), { family: "Glass Serif", style: "Display Regular", full: null });
});

test("a Mac-only file and another language still read; a collection reads its first face", () => {
  assert.deepEqual(readNames(sfnt("true", { name: nameTable([mac(1, "Old Mac"), mac(2, "Bold")]) })), { family: "Old Mac", style: "Bold", full: null });
  assert.equal(readNames(sfnt(0x00010000, { name: nameTable([win(1, "Verre", 0x40c)]) })).family, "Verre");
  assert.equal(readNames(sfnt("ttcf", { name: nameTable([win(1, "Collected")]) }, 32)).family, "Collected");
  assert.equal(readNames(new DataView(sfnt(0x00010000, { name: nameTable([win(1, "By view")]) }))).family, "By view");
});

test("what is not an sfnt, or has no name table, reads as null", () => {
  assert.equal(readNames(new ArrayBuffer(0)), null);
  assert.equal(readNames(Uint8Array.from([0x77, 0x4f, 0x46, 0x46, 0, 1, 0, 0, 0, 0, 0, 0]).buffer), null);
  assert.equal(readNames(sfnt(0x00010000, { glyf: new Uint8Array(8) })), null);
  // A directory that runs past the end of the file.
  const short = new Uint8Array(sfnt(0x00010000, { name: nameTable([win(1, "Cut")]) })).slice(0, 20);
  assert.equal(readNames(short.buffer), null);
});
