// A small tag scanner for the two XML types (plans/42): enough to read an
// Atom feed of Gmail filters and an OpenSearch description without
// DOMParser, which node lacks, so the parsers test under node --test.
// Elements are found by name (with or without a namespace prefix), their
// attributes read, entities decoded. Not a general XML parser.

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** Character references decoded. */
export function decode(s) {
  return String(s ?? "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** The attributes of a tag's body (`name='v' other="w"`) as an object, decoded. */
export function attrs(tagBody) {
  const out = {};
  const re = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m;
  while ((m = re.exec(tagBody))) out[m[1]] = decode(m[2] ?? m[3] ?? "");
  return out;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every element named `name` (prefix optional): `{ attrs, text, inner }`, in document order. `text` is the decoded inner text with tags stripped and CDATA kept. */
export function elements(xml, name) {
  const n = escapeRe(name);
  const re = new RegExp(`<(?:[\\w.-]+:)?${n}(?=[\\s/>])([^>]*?)(/?)>`, "g");
  const close = new RegExp(`</(?:[\\w.-]+:)?${n}\\s*>`, "g");
  const out = [];
  let m;
  while ((m = re.exec(xml))) {
    if (m[2] === "/") { out.push({ attrs: attrs(m[1]), text: "", inner: "" }); continue; }
    close.lastIndex = re.lastIndex;
    const c = close.exec(xml);
    const inner = c ? xml.slice(re.lastIndex, c.index) : "";
    out.push({ attrs: attrs(m[1]), text: textOf(inner), inner });
    if (c) re.lastIndex = close.lastIndex;
  }
  return out;
}

/** The first element named `name`, or null. */
export function element(xml, name) {
  return elements(xml, name)[0] ?? null;
}

/** Inner markup as text: CDATA kept whole, other tags dropped, entities decoded, whitespace trimmed. */
export function textOf(inner) {
  const cdata = [];
  const s = String(inner ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, c) => { cdata.push(c); return `\uE000${cdata.length - 1}\uE000`; });
  return decode(s.replace(/<[^>]*>/g, "")).replace(/\uE000(\d+)\uE000/g, (_, i) => cdata[Number(i)]).trim();
}

/** Whether the document's root element is `name` (prefix optional), after any prolog or comments. */
export function rootIs(xml, name) {
  const m = /<(?:[\w.-]+:)?([\w.-]+)[\s/>]/.exec(String(xml ?? "").replace(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>/g, "").trimStart());
  return Boolean(m && m[1].toLowerCase() === name.toLowerCase());
}
