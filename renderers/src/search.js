// Searches (plans/42): an OpenSearch description, the file a browser reads
// to add a search engine. The thing is its name, its description, the
// search template, and an icon; the drawing shows them and offers a field
// that opens the template with what was typed, which is the one thing a
// page can do with it without the browser's help.
import { el } from "./el.js";
import { defineRenderer } from "./harness.js";
import { element, elements, rootIs } from "./xml.js";

const CSS = `
.r-search { padding: 16px; font: 14px/1.5 system-ui, sans-serif; color: inherit; display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 14px; align-items: start; }
.r-search .icon { width: 48px; height: 48px; border-radius: 10px; object-fit: contain; background: var(--md-surface-container, #e6e8df); grid-row: span 2; }
.r-search .icon.blank { display: grid; place-items: center; font-weight: 600; font-size: 20px; color: var(--md-on-surface-variant, #565a4f); }
.r-search .name { font-size: 18px; font-weight: 600; margin: 0; align-self: end; }
.r-search .about { margin: 0; color: var(--md-on-surface-variant, #565a4f); }
.r-search .row { grid-column: 2; display: grid; gap: 2px; }
.r-search .k { font-size: 11px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--md-on-surface-variant, #565a4f); }
.r-search code { font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; word-break: break-all; }
.r-search form { grid-column: 2; display: flex; gap: 8px; margin-top: 6px; }
.r-search input { flex: 1; min-width: 0; height: 36px; padding: 0 12px; border: 1px solid var(--md-outline-variant, #c6c8bc); border-radius: 9999px; background: var(--md-surface-container-lowest, #fff); color: inherit; font: inherit; }
.r-search button { height: 36px; padding: 0 16px; border: 0; border-radius: 9999px; background: var(--md-secondary-container, #d9e8de); color: var(--md-on-secondary-container, #0f3a27); font: inherit; font-weight: 600; cursor: pointer; }
.r-search.preview { display: grid; place-content: center; justify-items: center; gap: 10px; height: 100%; box-sizing: border-box; text-align: center; background: var(--md-surface-container, #e6e8df); }
.r-search.preview .icon { grid-row: auto; width: 40px; height: 40px; }
.r-search.preview .name { font-size: 15px; align-self: auto; }
`;

/** The description's name, description, the HTML search template, the suggestions template, the image, and the encoding; or null when the text is not one. */
export function parseSearch(xml) {
  const s = String(xml ?? "");
  if (!rootIs(s, "OpenSearchDescription")) return null;
  const urls = elements(s, "Url").map((u) => u.attrs);
  const html = urls.find((u) => (u.type ?? "text/html") === "text/html" && u.template) ?? urls.find((u) => u.template && !/json|xml/.test(u.type ?? "")) ?? null;
  const suggest = urls.find((u) => /suggestions\+json/.test(u.type ?? "")) ?? null;
  const image = element(s, "Image");
  return {
    name: element(s, "ShortName")?.text || element(s, "LongName")?.text || null,
    description: element(s, "Description")?.text || null,
    template: html?.template ?? null,
    method: (html?.method ?? "GET").toUpperCase(),
    suggestions: suggest?.template ?? null,
    image: image?.text || null,
    encoding: element(s, "InputEncoding")?.text || null,
  };
}

/** The template with `{searchTerms}` filled in and the optional parameters emptied. */
export function fillTemplate(template, terms) {
  return String(template ?? "").replace(/\{searchTerms\??\}/g, encodeURIComponent(terms)).replace(/\{[\w:]+\?\}/g, "").replace(/\{(count|startIndex|startPage)\}/g, (m, k) => (k === "count" ? "20" : "1")).replace(/\{inputEncoding\}/g, "UTF-8").replace(/\{outputEncoding\}/g, "UTF-8").replace(/\{language\}/g, "*");
}

const hostOf = (url) => { try { return new URL(url).host.replace(/^www\./, ""); } catch { return null; } };

function icon(sd, name) {
  const img = sd.image ? el("img.icon", { src: sd.image, alt: "", referrerpolicy: "no-referrer" }) : null;
  return img?.getAttribute("src") ? img : el("div.icon.blank", (name || "?").slice(0, 1).toUpperCase());
}

function one(host, p) {
  const sd = parseSearch(p.body);
  if (!sd) return void host.replaceChildren(el("div.r-search", el("p", "Not a search description.")));
  const name = sd.name || p.title || hostOf(sd.template) || "Search";
  const field = el("input", { type: "search", placeholder: `Search ${name}`, "aria-label": `Search ${name}` });
  const form = sd.template && sd.method === "GET" ? el("form", { onsubmit: (e) => { e.preventDefault(); const url = fillTemplate(sd.template, field.value); if (/^https?:/i.test(url)) window.open(url, "_blank", "noopener"); } }, [field, el("button", { type: "submit" }, "Try it")]) : null;
  host.replaceChildren(el("div.r-search", [
    icon(sd, name),
    el("p.name", name),
    el("p.about", sd.description || hostOf(sd.template) || ""),
    sd.template ? el("div.row", [el("span.k", "Template"), el("code", sd.template)]) : null,
    sd.suggestions ? el("div.row", [el("span.k", "Suggestions"), el("code", sd.suggestions)]) : null,
    form,
  ]));
}

function preview(host, p) {
  const sd = parseSearch(p.body);
  const name = sd?.name || p.title || "Search";
  host.replaceChildren(el("div.r-search.preview", [sd ? icon(sd, name) : null, el("p.name", name)]));
}

export default defineRenderer({ style: ["search", CSS], one, preview });
