// A site that can be written (plans/42, 6): text/html. The page itself is
// content and draws in the render origin's frame (scripts/html.js, trust
// frame); this module is the page-trusted half the registry's `scripts`
// names for `edit` and `preview`. The editor is a textarea for the HTML
// that posts the draft as it is typed, titled by the first <title> or <h1>
// found by a tag scan, never drawn. The preview is that title set as type
// on a tint, as a note's tile is. The product mounts the live frame under
// the editor; nothing here embeds content.
import { el } from "./el.js";
import { defineRenderer } from "./harness.js";

const CSS = `
.r-site { font: 14px/1.5 system-ui, sans-serif; color: inherit; }
.r-site.edit { display: flex; flex-direction: column; gap: 8px; }
.r-site.edit textarea { width: 100%; min-height: 220px; box-sizing: border-box; padding: 12px; border: 1px solid var(--md-outline-variant, #c3c7bb); border-radius: 12px; background: var(--md-surface-container-lowest, #fff); color: inherit; font: 13px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; resize: vertical; tab-size: 2; }
.r-site.edit textarea:focus { outline: 2px solid var(--md-primary, #1f5a3f); outline-offset: -1px; }
.r-site.edit .hint { margin: 0; font-size: 12px; color: var(--md-on-surface-variant, #565a4f); }
.r-site.preview { display: grid; align-content: end; height: 100%; padding: 12px; box-sizing: border-box; background: var(--md-surface-container, #e2e4da); color: var(--md-on-surface, #23241f); }
.r-site.preview .title { font-family: "Libre Baskerville", Georgia, serif; font-size: 22px; line-height: 1.15; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.r-site.preview .kind { font-size: 11px; line-height: 16px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; margin: 0 0 6px; opacity: 0.7; }
`;

const START = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>A small page</title>
<style>
  body { font: 18px/1.5 Georgia, serif; margin: 2rem auto; max-width: 36em; padding: 0 1rem; }
</style>
</head>
<body>
<h1>A small page</h1>
<p>Write anything here. The page beside shows it as you type.</p>
</body>
</html>
`;

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Text content with tags dropped and the common entities read. */
export function textOf(markup) {
  return String(markup ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code) => {
      if (code[0] === "#") {
        const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
      }
      return ENTITIES[code.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The page's title by a tag scan: the first <title>, else the first <h1>,
 * each read with its tags dropped; null when neither says anything. Never
 * parsed as a document and never drawn, so it reads the same in the page
 * and in a test.
 */
export function titleOf(html) {
  const s = String(html ?? "");
  for (const tag of ["title", "h1"]) {
    const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}\\s*>`, "i").exec(s);
    const text = m ? textOf(m[1]) : "";
    if (text) return text.slice(0, 120);
  }
  return null;
}

function edit(host, p, port) {
  const field = el("textarea", { "aria-label": "The page's HTML", spellcheck: "false", autocapitalize: "off", autocomplete: "off", readOnly: Boolean(p.readonly) });
  field.value = p.body ?? START;
  const post = () => port.post({ draft: { body: field.value, title: titleOf(field.value) } });
  field.addEventListener("input", post);
  host.replaceChildren(el("div.r-site.edit", [field, el("p.hint", "The whole page: its title is the first <title> or <h1>.")]));
  post();
  // A later params in the same mode is a theme change: the field keeps what was typed.
  return { dispose: () => field.removeEventListener("input", post), update() {} };
}

function preview(host, p) {
  const title = titleOf(p.body) || p.title || "Untitled page";
  host.replaceChildren(el("div.r-site.preview", [el("p.kind", "Site"), el("div.title", title)]));
}

export default defineRenderer({ style: ["site", CSS], edit, preview });
