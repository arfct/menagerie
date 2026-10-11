// A font as a specimen (plans/42, 8): font/ttf, font/otf, font/woff,
// font/woff2. The file's bytes load as a FontFace under a name of this
// module's own, added to the document's fonts for the drawing's lifetime
// and removed in cleanup; the specimen sets the family name large, the
// alphabet in caps and lowercase, figures, and a pangram at three sizes.
// The family and style come from the file's OpenType `name` table, read
// here by a small sfnt reader (TrueType and CFF `OTTO`, the first face of a
// collection); a WOFF's tables are compressed, so it falls back to the
// thing's title. Preview: "Aa" in the face.
import { el } from "./el.js";
import { defineRenderer } from "./harness.js";

const CSS = `
.r-font { padding: 16px; color: inherit; font: 14px/1.5 system-ui, sans-serif; overflow-wrap: anywhere; }
.r-font .family { margin: 0 0 4px; font-size: 44px; line-height: 1.1; font-weight: normal; }
.r-font .style { margin: 0 0 20px; font-size: 13px; color: var(--md-on-surface-variant, #565a4f); }
.r-font .row { margin: 0 0 10px; font-size: 26px; line-height: 1.3; letter-spacing: 0.02em; }
.r-font .row.figures { font-variant-numeric: lining-nums; }
.r-font .pangram { margin: 18px 0 0; line-height: 1.3; }
.r-font .pangram.s1 { font-size: 36px; } .r-font .pangram.s2 { font-size: 22px; } .r-font .pangram.s3 { font-size: 14px; }
.r-font.preview { display: grid; place-items: center; height: 100%; padding: 0; box-sizing: border-box; background: var(--md-surface-container, #e2e4da); color: var(--md-on-surface, #23241f); }
.r-font.preview .aa { font-size: 64px; line-height: 1; }
.r-font .note { margin: 0; color: var(--md-on-surface-variant, #565a4f); }
`;

const CAPS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LOWER = "abcdefghijklmnopqrstuvwxyz";
const FIGURES = "0123456789 .,;:!?&@#%$€£";
const PANGRAM = "Sphinx of black quartz, judge my vow.";

const tag4 = (view, at) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));

function decode(bytes, platform, encoding) {
  // Windows and Unicode platforms store UTF-16BE; the Mac platform's Roman encoding is close enough to Latin-1 for a name.
  if (platform === 3 || platform === 0) {
    let s = "";
    for (let i = 0; i + 1 < bytes.length; i += 2) s += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
    return s;
  }
  if (platform === 1 && encoding === 0) return String.fromCharCode(...bytes);
  return null;
}

/** The table directory of an sfnt (the first face of a collection), as tag to { offset, length }, or null when the bytes are not one. */
function tables(view) {
  if (view.byteLength < 12) return null;
  let at = 0;
  const version = tag4(view, 0);
  if (version === "ttcf") {
    if (view.byteLength < 16) return null;
    at = view.getUint32(12);
    if (at + 12 > view.byteLength) return null;
  } else if (!(version === "OTTO" || version === "true" || view.getUint32(0) === 0x00010000)) return null;
  const count = view.getUint16(at + 4);
  const out = {};
  for (let i = 0; i < count; i++) {
    const rec = at + 12 + i * 16;
    if (rec + 16 > view.byteLength) return null;
    out[tag4(view, rec)] = { offset: view.getUint32(rec + 8), length: view.getUint32(rec + 12) };
  }
  return out;
}

/**
 * The names an OpenType file gives itself, read from its `name` table:
 * `family` (the typographic family, id 16, else the family, id 1), `style`
 * (ids 17 then 2), and `full` (id 4). Windows English is preferred, then
 * any Unicode or Windows record, then Mac Roman. Null for anything that is
 * not an sfnt (a WOFF, a stray file) or has no name table.
 */
export function readNames(buffer) {
  const view = buffer instanceof DataView ? buffer : new DataView(buffer instanceof ArrayBuffer ? buffer : buffer.buffer, buffer.byteOffset ?? 0, buffer.byteLength);
  const dir = tables(view);
  const name = dir?.name;
  if (!name || name.offset + 6 > view.byteLength) return null;
  const base = name.offset;
  const count = view.getUint16(base + 2);
  const strings = base + view.getUint16(base + 4);
  const found = new Map();
  for (let i = 0; i < count; i++) {
    const rec = base + 6 + i * 12;
    if (rec + 12 > view.byteLength) break;
    const platform = view.getUint16(rec);
    const encoding = view.getUint16(rec + 2);
    const language = view.getUint16(rec + 4);
    const id = view.getUint16(rec + 6);
    const length = view.getUint16(rec + 8);
    const offset = view.getUint16(rec + 10);
    const start = strings + offset;
    if (start + length > view.byteLength) continue;
    const text = decode(new Uint8Array(view.buffer, view.byteOffset + start, length), platform, encoding)?.replace(/\0/g, "").trim();
    if (!text) continue;
    // Rank: Windows English first, then any Windows or Unicode record, then Mac.
    const rank = platform === 3 && language === 0x409 ? 0 : platform === 3 || platform === 0 ? 1 : 2;
    const have = found.get(id);
    if (!have || rank < have.rank) found.set(id, { rank, text });
  }
  const pick = (...ids) => ids.map((id) => found.get(id)?.text).find(Boolean) ?? null;
  const family = pick(16, 1);
  if (!family && !found.size) return null;
  return { family, style: pick(17, 2), full: pick(4) };
}

let faces = 0;

/** Loads the bytes as a FontFace under a name of this module's own; the font set keeps it until `release`. */
async function loadFace(bytes) {
  const name = `menagerie-font-${++faces}`;
  const face = new FontFace(name, bytes);
  await face.load();
  document.fonts.add(face);
  return { name, release: () => document.fonts.delete(face) };
}

const inFace = (name, selector, ...children) => el(selector, { style: { fontFamily: `"${name}"` } }, ...children);

async function one(host, p) {
  if (!p.bytes) return host.replaceChildren(el("div.r-font", el("p.note", "Nothing to show.")));
  const names = readNames(p.bytes);
  const family = names?.family || p.title || "Untitled font";
  let face;
  try {
    face = await loadFace(p.bytes);
  } catch {
    return host.replaceChildren(el("div.r-font", el("p.note", `${family}: the browser could not load this font.`)));
  }
  host.replaceChildren(el("div.r-font", [
    inFace(face.name, "h2.family", family),
    el("p.style", names?.style ? `${names.style}${names.full && names.full !== family ? ` · ${names.full}` : ""}` : p.media_type.split("/")[1]?.toUpperCase() ?? ""),
    inFace(face.name, "p.row", CAPS),
    inFace(face.name, "p.row", LOWER),
    inFace(face.name, "p.row.figures", FIGURES),
    inFace(face.name, "p.pangram.s1", PANGRAM),
    inFace(face.name, "p.pangram.s2", PANGRAM),
    inFace(face.name, "p.pangram.s3", PANGRAM),
  ]));
  return face.release;
}

async function preview(host, p) {
  if (!p.bytes) return host.replaceChildren(el("div.r-font.preview", el("span.aa", "Aa")));
  let face;
  try {
    face = await loadFace(p.bytes);
  } catch {
    return host.replaceChildren(el("div.r-font.preview", el("span.aa", "Aa")));
  }
  host.replaceChildren(el("div.r-font.preview", inFace(face.name, "span.aa", "Aa")));
  return face.release;
}

export default defineRenderer({ style: ["font", CSS], one, preview });
