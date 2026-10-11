// Contact renderer for text/vcard (plans/42): a vCard 3 or 4, read for the
// fields a card shows (FN, N, ORG, TITLE, TEL, EMAIL, URL, ADR, PHOTO as a
// URL, NOTE), with folded lines unfolded and ;-separated parts split. One:
// the card, the photo or the initials, the name, the organization and
// title, then the numbers as tel: links, the emails as mailto:, the web
// links, the addresses, and the note. Preview: the initials on a tint with
// the name. Edit: a small form that posts a vCard 4 draft.
import { el, safeHref, safeSrc } from "./el.js";
import { defineRenderer } from "./harness.js";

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

const unescapeValue = (s) => s.replace(/\\([\\;,nN])/g, (_, c) => (c === "n" || c === "N" ? "\n" : c));
const escapeValue = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");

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

/** A content line folded at 75 characters, as the format asks. */
export function fold(line) {
  if (line.length <= 75) return line;
  const parts = [line.slice(0, 75)];
  for (let i = 75; i < line.length; i += 74) parts.push(" " + line.slice(i, i + 74));
  return parts.join("\r\n");
}

/** A vCard 4 for the fields the form takes: `{ fn, n?, org, title, tels, emails, urls, note }`, where tels, emails, and urls are strings or `{ value, types }`. */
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

/** A hue from a name, so one person keeps one color. */
function hueOf(name) {
  let h = 0;
  for (const ch of String(name ?? "")) h = (h * 31 + ch.codePointAt(0)) % 360;
  return h;
}

const nameOf = (c, p) => c.fn || p.title || "Contact";
const kind = (types) => (types.length ? el("span.kind", types.join(", ")) : null);
const addressText = (a) => [a.street, [a.locality, a.region].filter(Boolean).join(", "), a.postal, a.country].filter(Boolean).join(", ");

function face(c, name) {
  const src = c.photo ? safeSrc(c.photo) : null;
  const box = el("div.face", { style: { "--tint": `hsl(${hueOf(name)} 45% 45%)` } }, src ? el("img", { src, alt: "", referrerpolicy: "no-referrer", onerror: () => box.replaceChildren(initials(name)) }) : initials(name));
  return box;
}

function row(label, children) {
  return children.length ? el("div.row", [el("dt", label), el("dd", children.length === 1 ? children : children.map((ch) => el("div", ch)))]) : null;
}

function drawOne(host, p) {
  const c = parseVCard(p.body);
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
    row("Address", c.adrs.map((a) => [a.label || addressText(a), kind(a.types)]).filter((x) => x[0])),
    c.note ? el("div.row", [el("dt", "Note"), el("dd", el("p.note", c.note))]) : null,
  ];
  host.replaceChildren(el("div.r-contact", { class: `r-contact ${full ? "full" : "one"}` }, el("div.vcard", [el("div.head", [face(c, name), who]), el("dl.rows", rows)])));
}

function drawPreview(host, p) {
  const c = parseVCard(p.body) ?? { fn: null, photo: null };
  const name = nameOf(c, p);
  host.replaceChildren(el("div.r-contact.preview", { style: { "--tint-soft": `hsl(${hueOf(name)} 45% 45% / 0.18)` } }, [face(c, name), el("div.name", name)]));
}

/** The form: a name, an organization, a title, a phone, an email, a website, and a note, posted as a vCard 4 on every change. */
function edit(host, p, port) {
  const c = (p.body && parseVCard(p.body)) || null;
  const state = { fn: c?.fn ?? "", org: c?.org ?? "", title: c?.title ?? "", tel: c?.tels[0]?.value ?? "", email: c?.emails[0]?.value ?? "", url: c?.urls[0]?.value ?? "", note: c?.note ?? "" };
  const post = () => {
    const fn = state.fn.trim();
    if (!fn) return;
    port.post({ draft: { body: serializeVCard({ fn, org: state.org, title: state.title, tels: [state.tel], emails: [state.email], urls: [state.url], note: state.note, photo: c?.photo ?? null, adrs: c?.adrs ?? [] }), title: fn } });
  };
  const field = (key, label, attrs = {}, wide = false) => {
    const input = el(attrs.multiline ? "textarea" : "input", { ...(attrs.multiline ? {} : { type: attrs.type ?? "text" }), name: key, value: state[key], placeholder: attrs.placeholder ?? "", autocomplete: attrs.autocomplete ?? "off", oninput: (e) => { state[key] = e.target.value; post(); } });
    return el("label", { class: wide ? "wide" : "" }, [el("span", label), input]);
  };
  host.replaceChildren(el("div.r-contact.edit", el("div.fields", [
    field("fn", "Name", { placeholder: "Ada Lovelace", autocomplete: "name" }, true),
    field("org", "Organization", { placeholder: "Analytical Engines", autocomplete: "organization" }),
    field("title", "Title", { placeholder: "Programmer", autocomplete: "organization-title" }),
    field("tel", "Phone", { type: "tel", placeholder: "+1 555 0100", autocomplete: "tel" }),
    field("email", "Email", { type: "email", placeholder: "ada@example.com", autocomplete: "email" }),
    field("url", "Website", { type: "url", placeholder: "https://example.com", autocomplete: "url" }),
    field("note", "Note", { multiline: true, placeholder: "How you know them" }, true),
  ])));
  post();
}

export default defineRenderer({ style: ["contact", CSS], one: drawOne, preview: drawPreview, edit });
