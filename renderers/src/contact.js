// Contact renderer (plans/42, 7; plans/43, 5): an Artifact Contact
// (application/ld+json;Contact), or an older text/vcard row, a vCard 3 or
// 4 read by ./vcard.js. Both read into one card: the photo or the
// initials, the name, the job title and the organization, then the
// numbers as tel: links, the emails as mailto:, the web links, the
// addresses, and the note. Preview: the initials on a tint with the name.
// Edit: a small form that posts a Contact draft as JSON-LD.
import { el, safeHref, safeSrc } from "./el.js";
import { defineRenderer } from "./harness.js";
import { CONTEXT, parseVCard } from "./vcard.js";

export { contactFromVCard, parseProperty, parseVCard, unfold } from "./vcard.js";

const CSS = `
.r-contact { font-size: 15px; line-height: 1.5; color: inherit; }
.r-contact .vcard { display: grid; gap: 14px; padding: 4px; }
.r-contact.full .vcard { padding: 16px; max-width: 560px; }
.r-contact .head { display: flex; align-items: center; gap: 14px; min-width: 0; }
.r-contact .face { flex: none; width: 72px; height: 72px; border-radius: 50%; overflow: hidden; display: grid; place-items: center; font-weight: 600; font-size: 26px; letter-spacing: 0.02em; color: #fff; background: var(--tint, #64748b); }
.r-contact .face img { display: block; width: 100%; height: 100%; object-fit: cover; }
.r-contact .who { display: grid; gap: 2px; min-width: 0; }
.r-contact h1 { font-size: 1.2em; line-height: 1.3; margin: 0; }
.r-contact .org { opacity: 0.75; }
.r-contact .rows { display: grid; gap: 10px; margin: 0; }
.r-contact .row { display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 12px; align-items: baseline; }
.r-contact .row dt { font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; opacity: 0.6; margin: 0; }
.r-contact .row dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
.r-contact .row a { color: var(--md-primary, #2563eb); text-decoration: none; }
.r-contact .row a:hover { text-decoration: underline; }
.r-contact .kind { font-size: 12px; opacity: 0.6; margin-left: 6px; }
.r-contact .note { white-space: pre-wrap; margin: 0; opacity: 0.9; }
.r-contact.preview { height: 100%; display: grid; place-content: center; justify-items: center; gap: 10px; padding: 12px; box-sizing: border-box; text-align: center; background: var(--tint-soft, rgba(100,116,139,0.18)); }
.r-contact.preview .face { width: 56px; height: 56px; font-size: 20px; }
.r-contact.preview .name { font-size: 13px; font-weight: 600; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.r-contact.edit { display: grid; gap: 10px; }
.r-contact.edit .fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
.r-contact.edit label { display: grid; gap: 4px; font-size: 12px; opacity: 0.85; }
.r-contact.edit label.wide { grid-column: 1 / -1; }
.r-contact.edit input, .r-contact.edit textarea { font: inherit; font-size: 15px; padding: 8px 10px; border: 1px solid rgba(127,127,127,0.35); border-radius: 8px; background: transparent; color: inherit; box-sizing: border-box; width: 100%; }
.r-contact.edit textarea { min-height: 72px; resize: vertical; }
`;

const escapeValue = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");

/** A content line folded at 75 characters, as the format asks. */
export function fold(line) {
  if (line.length <= 75) return line;
  const parts = [line.slice(0, 75)];
  for (let i = 75; i < line.length; i += 74) parts.push(" " + line.slice(i, i + 74));
  return parts.join("\r\n");
}

/** A vCard 4 for a card's fields: `{ fn, n?, org, title, tels, emails, urls, note }`, where tels, emails, and urls are strings or `{ value, types }`. The form wrote these before plans/43; the export keeps them writable. */
export function serializeVCard(c) {
  const lines = ["BEGIN:VCARD", "VERSION:4.0"];
  const fn = (c.fn ?? "").trim();
  const n = c.n ?? splitName(fn);
  if (fn) lines.push(`FN:${escapeValue(fn)}`);
  if (n) lines.push(`N:${[n.family, n.given, n.additional, n.prefix, n.suffix].map((v) => escapeValue(v ?? "")).join(";")}`);
  if (c.org?.trim()) lines.push(`ORG:${escapeValue(c.org.trim())}`);
  if (c.title?.trim()) lines.push(`TITLE:${escapeValue(c.title.trim())}`);
  const each = (list, name, scheme) => {
    for (const item of list ?? []) {
      const v = (typeof item === "string" ? item : item?.value ?? "").trim();
      if (!v) continue;
      const types = typeof item === "object" && item?.types?.length ? `;TYPE=${item.types.join(",")}` : "";
      lines.push(`${name}${types}${scheme ? ";VALUE=uri" : ""}:${scheme ? scheme + escapeValue(v.replace(/\s+/g, "")) : escapeValue(v)}`);
    }
  };
  each(c.tels, "TEL", "tel:");
  each(c.emails, "EMAIL", null);
  each(c.urls, "URL", null);
  for (const a of c.adrs ?? []) {
    const parts = [a.pobox, a.ext, a.street, a.locality, a.region, a.postal, a.country].map((v) => escapeValue(v ?? ""));
    if (parts.some(Boolean)) lines.push(`ADR${a.types?.length ? `;TYPE=${a.types.join(",")}` : ""}:${parts.join(";")}`);
  }
  if (c.photo && /^https?:/i.test(c.photo)) lines.push(`PHOTO:${c.photo}`);
  if (c.note?.trim()) lines.push(`NOTE:${escapeValue(c.note.trim())}`);
  lines.push("END:VCARD");
  return lines.map(fold).join("\r\n") + "\r\n";
}

/** A typed name as N parts: the last word the family name, the rest given. */
export function splitName(fn) {
  const words = (fn ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  if (words.length === 1) return { family: "", given: words[0], additional: "", prefix: "", suffix: "" };
  return { family: words[words.length - 1], given: words[0], additional: words.slice(1, -1).join(" "), prefix: "", suffix: "" };
}

/** Up to two initials from a name. */
export function initials(name) {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return (words.length === 1 ? words[0].slice(0, 1) : words[0].slice(0, 1) + words[words.length - 1].slice(0, 1)).toUpperCase();
}

/** A tel: link for a number: the digits and the plus kept, spaces and punctuation dropped. */
export function telHref(value) {
  const digits = String(value ?? "").replace(/[^\d+*#]/g, "");
  return digits ? `tel:${digits}` : null;
}

const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
/** A JSON-LD value as text: a string, or a thing's name. */
const textOf = (v) => (v == null ? null : typeof v === "object" ? (typeof v.name === "string" ? v.name : null) : String(v));
const addressText = (a) => [a.street, [a.locality, a.region].filter(Boolean).join(", "), a.postal, a.country].filter(Boolean).join(", ");
const postalText = (a) => (typeof a === "string" ? a : a && typeof a === "object" ? [a.streetAddress, [a.addressLocality, a.addressRegion].filter(Boolean).join(", "), a.postalCode, textOf(a.addressCountry)].filter(Boolean).join(", ") : "");

/**
 * The card a body draws, from either shape: `{ fn, org, title, tels,
 * emails, urls, adrs, photo, note }`, where tels, emails, urls, and adrs
 * are `{ value, types }` (only a vCard has types), and `body`, the
 * Contact itself when the body is one. Null when the body is neither.
 */
export function cardOf(p) {
  const mt = String(p.media_type ?? "").toLowerCase();
  if (mt === "text/vcard" || mt === "text/x-vcard") {
    const c = parseVCard(p.body);
    if (!c) return null;
    return { ...c, adrs: c.adrs.map((a) => ({ value: a.label || addressText(a), types: a.types })).filter((a) => a.value), body: null };
  }
  let d;
  try {
    d = JSON.parse(p.body);
  } catch {
    return null;
  }
  if (Array.isArray(d)) d = d[0];
  if (!d || typeof d !== "object") return null;
  const plain = (v) => list(v).map(textOf).filter(Boolean).map((value) => ({ value, types: [] }));
  const image = list(d.image)[0];
  return {
    fn: textOf(list(d.name)[0]) || [d.givenName, d.familyName].filter(Boolean).join(" ") || null,
    org: list(d.worksFor).map(textOf).filter(Boolean).join(", ") || null,
    title: textOf(list(d.jobTitle)[0]),
    tels: plain(d.telephone),
    emails: plain(d.email).map((e) => ({ ...e, value: e.value.replace(/^mailto:/i, "") })),
    urls: plain(d.url),
    adrs: list(d.address).map(postalText).filter(Boolean).map((value) => ({ value, types: [] })),
    photo: typeof image === "string" ? image : typeof image?.url === "string" ? image.url : null,
    note: typeof d.description === "string" ? d.description : null,
    body: d,
  };
}

/**
 * The Contact the form's fields make, over the Contact being edited: each
 * field replaces its property (the first phone, email, and website; any
 * further ones the body had stay after it), and what the form does not
 * show (the address, the picture) is kept. Empty fields write nothing.
 */
export function contactFromForm(state, base = {}) {
  const name = String(state.name ?? "").trim();
  const out = { ...base, "@context": CONTEXT, "@type": "Contact", name };
  const parts = splitName(name);
  const set = (key, value) => {
    if (value) out[key] = value;
    else delete out[key];
  };
  set("givenName", parts?.given || null);
  set("familyName", parts?.family || null);
  set("jobTitle", String(state.jobTitle ?? "").trim() || null);
  const org = String(state.worksFor ?? "").trim();
  set("worksFor", org ? { "@type": "Organization", name: org } : null);
  const first = (key, value) => {
    const rest = list(base[key]).slice(1).filter((v) => typeof v === "string" && v);
    const all = [String(value ?? "").trim(), ...rest].filter(Boolean);
    set(key, all.length === 0 ? null : all.length === 1 ? all[0] : all);
  };
  first("telephone", state.telephone);
  first("email", state.email);
  first("url", state.url);
  set("description", String(state.description ?? "").trim() || null);
  return out;
}

/** A hue from a name, so one person keeps one color. */
function hueOf(name) {
  let h = 0;
  for (const ch of String(name ?? "")) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
}

const nameOf = (c, p) => c.fn || p.title || "Contact";
const kind = (types) => (types.length ? el("span.kind", types.join(", ")) : null);

function face(c, name) {
  const src = c.photo ? safeSrc(c.photo) : null;
  const box = el("div.face", { style: { "--tint": `hsl(${hueOf(name)} 45% 45%)` } }, src ? el("img", { src, alt: "", referrerpolicy: "no-referrer", onerror: () => box.replaceChildren(initials(name)) }) : initials(name));
  return box;
}

function row(label, children) {
  return children.length ? el("div.row", [el("dt", label), el("dd", children.length === 1 ? children : children.map((ch) => el("div", ch)))]) : null;
}

function drawOne(host, p) {
  const c = cardOf(p);
  const full = p.display !== "inline";
  if (!c) return host.replaceChildren(el("div.r-contact", el("p", "This card could not be read.")));
  const name = nameOf(c, p);
  // The product's item view already has the name as its title: the card says it again only when the card's own differs.
  const showName = full || (c.fn && c.fn !== p.title);
  const who = el("div.who", [
    showName ? el("h1", name) : null,
    c.title ? el("div.org", c.org ? `${c.title}, ${c.org}` : c.title) : c.org ? el("div.org", c.org) : null,
  ]);
  const rows = [
    row("Phone", c.tels.map((t) => [el("a", { href: telHref(t.value) }, t.value), kind(t.types)])),
    row("Email", c.emails.map((e) => [el("a", { href: `mailto:${e.value}` }, e.value), kind(e.types)])),
    row("Web", c.urls.map((u) => [safeHref(u.value) ? el("a", { href: u.value, rel: "noopener noreferrer", target: "_blank" }, u.value.replace(/^https?:\/\//i, "")) : u.value, kind(u.types)])),
    row("Address", c.adrs.map((a) => [a.value, kind(a.types)])),
    c.note ? el("div.row", [el("dt", "Note"), el("dd", el("p.note", c.note))]) : null,
  ];
  host.replaceChildren(el("div.r-contact", { class: `r-contact ${full ? "full" : "one"}` }, el("div.vcard", [el("div.head", [face(c, name), who]), el("dl.rows", rows)])));
}

function drawPreview(host, p) {
  const c = cardOf(p) ?? { fn: null, photo: null };
  const name = nameOf(c, p);
  host.replaceChildren(el("div.r-contact.preview", { style: { "--tint-soft": `hsl(${hueOf(name)} 45% 45% / 0.18)` } }, [face(c, name), el("div.name", name)]));
}

/** The form: a name, an organization, a title, a phone, an email, a website, and a note, posted as a Contact on every change. */
function edit(host, p, port) {
  const c = (p.body && cardOf(p)) || null;
  const base = c?.body ?? {};
  const state = { name: c?.fn ?? "", worksFor: c?.org ?? "", jobTitle: c?.title ?? "", telephone: c?.tels[0]?.value ?? "", email: c?.emails[0]?.value ?? "", url: c?.urls[0]?.value ?? "", description: c?.note ?? "" };
  const post = () => {
    const name = state.name.trim();
    if (!name) return;
    port.post({ draft: { body: JSON.stringify(contactFromForm(state, base)), title: name, subtype: "Contact" } });
  };
  const field = (key, label, attrs = {}, wide = false) => {
    const input = el(attrs.multiline ? "textarea" : "input", { ...(attrs.multiline ? {} : { type: attrs.type ?? "text" }), name: key, value: state[key], placeholder: attrs.placeholder ?? "", autocomplete: attrs.autocomplete ?? "off", oninput: (e) => { state[key] = e.target.value; post(); } });
    return el("label", { class: wide ? "wide" : "" }, [el("span", label), input]);
  };
  host.replaceChildren(el("div.r-contact.edit", el("div.fields", [
    field("name", "Name", { placeholder: "Ada Lovelace", autocomplete: "name" }, true),
    field("worksFor", "Organization", { placeholder: "Analytical Engines", autocomplete: "organization" }),
    field("jobTitle", "Title", { placeholder: "Programmer", autocomplete: "organization-title" }),
    field("telephone", "Phone", { type: "tel", placeholder: "+1 555 0100", autocomplete: "tel" }),
    field("email", "Email", { type: "email", placeholder: "ada@example.com", autocomplete: "email" }),
    field("url", "Website", { type: "url", placeholder: "https://example.com", autocomplete: "url" }),
    field("description", "Note", { multiline: true, placeholder: "How you know them" }, true),
  ])));
  post();
}

export default defineRenderer({ style: ["contact", CSS], one: drawOne, preview: drawPreview, edit });
