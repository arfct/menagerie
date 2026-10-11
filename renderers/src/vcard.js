// vCard, read without a DOM (plans/42, 7; plans/43, 5): the parts of a
// vCard 3 or 4 a contact shows, and the same card as an Artifact Contact
// (JSON-LD). Pure, so `node --test` covers it, the contact renderer draws
// old rows with it, and the Worker converts a vCard written by an older
// client or agent into the Contact it stores.

export const CONTEXT = "https://types.artifact.com/context.jsonld";

const unescapeValue = (s) => s.replace(/\\([\\;,nN])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));

/** A structured value's parts, split on unescaped semicolons, each unescaped. */
function splitParts(value) {
  const out = [];
  let cur = "";
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === "\\" && i + 1 < value.length) { cur += ch + value[++i]; continue; }
    if (ch === ";") { out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map(unescapeValue);
}

/** The content lines of a vCard, with folded continuations joined. */
export function unfold(text) {
  const lines = String(text ?? "").split(/\r\n|\r|\n/);
  const out = [];
  for (const line of lines) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && out.length) out[out.length - 1] += line.slice(1);
    else out.push(line);
  }
  return out.filter((l) => l.length);
}

/** One content line as its name (uppercased, group dropped), its parameters, and its raw value. */
export function parseProperty(line) {
  let i = 0;
  let quoted = false;
  while (i < line.length && (quoted || line[i] !== ":")) { if (line[i] === '"') quoted = !quoted; i++; }
  if (i >= line.length) return null;
  const head = line.slice(0, i);
  const value = line.slice(i + 1);
  const [nameWithGroup, ...paramParts] = head.split(";");
  const name = nameWithGroup.split(".").pop().toUpperCase();
  const params = {};
  for (const part of paramParts) {
    const eq = part.indexOf("=");
    const key = (eq < 0 ? "TYPE" : part.slice(0, eq)).toUpperCase();
    const raw = eq < 0 ? part : part.slice(eq + 1);
    const vals = raw.split(",").map((v) => v.replace(/^"|"$/g, "").trim()).filter(Boolean);
    (params[key] ??= []).push(...vals);
  }
  return { name, params, value };
}

const typesOf = (params) => (params.TYPE ?? []).map((t) => t.toLowerCase()).filter((t) => t !== "voice" && t !== "internet" && t !== "pref");
const stripScheme = (v, scheme) => (v.toLowerCase().startsWith(scheme) ? v.slice(scheme.length) : v);

/** The first vCard in a text, as the fields a card shows; null when there is none. */
export function parseVCard(text) {
  const lines = unfold(text);
  const start = lines.findIndex((l) => /^BEGIN:VCARD$/i.test(l.trim()));
  if (start < 0) return null;
  const c = { version: null, fn: null, n: null, org: null, title: null, tels: [], emails: [], urls: [], adrs: [], photo: null, note: null };
  for (const line of lines.slice(start + 1)) {
    if (/^END:VCARD$/i.test(line.trim())) break;
    const p = parseProperty(line);
    if (!p) continue;
    const { name, params, value } = p;
    const plain = unescapeValue(value).trim();
    switch (name) {
      case "VERSION": c.version = plain; break;
      case "FN": c.fn ??= plain; break;
      case "N": { const [family = "", given = "", additional = "", prefix = "", suffix = ""] = splitParts(value); c.n = { family, given, additional, prefix, suffix }; break; }
      case "ORG": c.org ??= splitParts(value).filter(Boolean).join(", ") || null; break;
      case "TITLE": c.title ??= plain || null; break;
      case "TEL": if (plain) c.tels.push({ value: stripScheme(plain, "tel:"), types: typesOf(params) }); break;
      case "EMAIL": if (plain) c.emails.push({ value: stripScheme(plain, "mailto:"), types: typesOf(params) }); break;
      case "URL": if (plain) c.urls.push({ value: plain, types: typesOf(params) }); break;
      case "ADR": { const [pobox = "", ext = "", street = "", locality = "", region = "", postal = "", country = ""] = splitParts(value); c.adrs.push({ pobox, ext, street, locality, region, postal, country, types: typesOf(params), label: (params.LABEL ?? [])[0] ?? null }); break; }
      case "PHOTO": if (!c.photo && /^(https?:|data:image\/)/i.test(plain)) c.photo = plain; break;
      case "NOTE": c.note ??= unescapeValue(value) || null; break;
      default: break;
    }
  }
  if (!c.fn && c.n) c.fn = [c.n.prefix, c.n.given, c.n.additional, c.n.family, c.n.suffix].filter(Boolean).join(" ") || null;
  return c;
}

/** One value, or a list when there are several; undefined for none. */
const oneOrMany = (list) => (list.length === 0 ? undefined : list.length === 1 ? list[0] : list);

/** An ADR's parts as a schema.org PostalAddress, without the parts it leaves empty; null when every part is. */
export function postalAddress(a) {
  const street = [a.street, a.ext].filter(Boolean).join(", ");
  const out = { "@type": "PostalAddress" };
  if (street) out.streetAddress = street;
  if (a.pobox) out.postOfficeBoxNumber = a.pobox;
  if (a.locality) out.addressLocality = a.locality;
  if (a.region) out.addressRegion = a.region;
  if (a.postal) out.postalCode = a.postal;
  if (a.country) out.addressCountry = a.country;
  return Object.keys(out).length > 1 ? out : a.label ? a.label : null;
}

/**
 * A vCard as an Artifact Contact: FN as `name`, N as `givenName` and
 * `familyName`, ORG as `worksFor`, TITLE as `jobTitle`, every TEL, EMAIL,
 * and web URL, every ADR as a PostalAddress, a PHOTO at a web address as
 * `image`, and NOTE as `description`. The kinds a vCard puts on a number
 * (work, cell) have no place in the shape and are dropped. Null when the
 * text holds no vCard or the card has no name.
 */
export function contactFromVCard(text) {
  const c = parseVCard(text);
  if (!c) return null;
  const name = c.fn || c.org;
  if (!name) return null;
  const body = { "@context": CONTEXT, "@type": "Contact", name };
  if (c.n?.given) body.givenName = c.n.given;
  if (c.n?.family) body.familyName = c.n.family;
  const tel = oneOrMany(c.tels.map((t) => t.value));
  if (tel) body.telephone = tel;
  const email = oneOrMany(c.emails.map((e) => e.value));
  if (email) body.email = email;
  const adr = oneOrMany(c.adrs.map(postalAddress).filter(Boolean));
  if (adr) body.address = adr;
  if (c.title) body.jobTitle = c.title;
  if (c.org && c.org !== name) body.worksFor = { "@type": "Organization", name: c.org };
  const url = oneOrMany(c.urls.map((u) => u.value).filter((u) => /^https?:\/\//i.test(u)));
  if (url) body.url = url;
  if (c.photo && /^https?:\/\//i.test(c.photo)) body.image = c.photo;
  if (c.note) body.description = c.note;
  return body;
}
