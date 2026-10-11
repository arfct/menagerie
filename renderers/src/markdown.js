// Markdown for notes (text/markdown) and prompts (text/vnd.menagerie.prompt),
// plans/42. The parsers are pure: `parseBlocks` turns the text into a tree
// of plain objects, `parseInline` reads one line's marks, and `draw` turns
// the tree into el() nodes, never HTML. The subset matches the product's
// own small markdown (headings, paragraphs, bullet and numbered lists,
// quotes, bold, italics, code, links) and adds fenced code, rules, tables,
// and images at web addresses, so a note reads the same in a renderer as
// in a section header. One: the document. Preview: the first heading or
// line as type on the tint. Edit: a textarea with the drawing beside it,
// posting the draft on every keystroke. A prompt is markdown with a front
// matter block (name, model, kind, tags) between --- lines, drawn as chips
// above the body, with Copy giving the body alone.
import { el } from "./el.js";
import { defineRenderer } from "./harness.js";

export const PROMPT_MEDIA_TYPE = "text/vnd.menagerie.prompt";

const CSS = `
.r-md { padding: 16px; font: 15px/1.6 system-ui, sans-serif; color: inherit; max-width: 72ch; }
.r-md > :first-child { margin-top: 0; } .r-md > :last-child { margin-bottom: 0; }
.r-md h1, .r-md h2, .r-md h3, .r-md h4, .r-md h5, .r-md h6 { line-height: 1.25; margin: 1.2em 0 0.4em; font-weight: 600; }
.r-md h1 { font-size: 1.6em; } .r-md h2 { font-size: 1.3em; } .r-md h3 { font-size: 1.1em; } .r-md h4, .r-md h5, .r-md h6 { font-size: 1em; }
.r-md p, .r-md ul, .r-md ol, .r-md blockquote, .r-md pre, .r-md table { margin: 0 0 0.8em; }
.r-md ul, .r-md ol { padding-left: 1.6em; } .r-md ul { list-style: disc; } .r-md ol { list-style: decimal; } .r-md li > ul, .r-md li > ol { margin-bottom: 0; } .r-md li > p { margin: 0; }
.r-md blockquote { padding: 0 0 0 1em; border-left: 3px solid var(--md-outline-variant, #c6c8bc); color: var(--md-on-surface-variant, #565a4f); }
.r-md code { font: 0.9em/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; background: var(--md-surface-container, rgba(127,127,127,0.12)); border-radius: 4px; padding: 0.1em 0.3em; }
.r-md pre { padding: 12px; border-radius: 8px; overflow: auto; background: var(--md-surface-container, rgba(127,127,127,0.12)); }
.r-md pre code { padding: 0; background: none; font-size: 13px; }
.r-md hr { border: 0; border-top: 1px solid var(--md-outline-variant, #c6c8bc); margin: 1.2em 0; }
.r-md table { border-collapse: collapse; font-size: 0.95em; } .r-md th, .r-md td { border: 1px solid var(--md-outline-variant, #c6c8bc); padding: 4px 10px; text-align: left; } .r-md th { font-weight: 600; }
.r-md td.c, .r-md th.c { text-align: center; } .r-md td.r, .r-md th.r { text-align: right; }
.r-md img { max-width: 100%; height: auto; border-radius: 6px; }
.r-md a { color: var(--md-primary, #1f5a3f); }
.r-md .front { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0 0 14px; }
.r-md .chip { display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 10px; border-radius: 9999px; font: 12px/1 system-ui, sans-serif; background: var(--md-secondary-container, #d9e8de); color: var(--md-on-secondary-container, #0f3a27); }
.r-md .chip b { font-weight: 600; }
.r-md .copy { margin-left: auto; height: 28px; padding: 0 12px; border: 1px solid var(--md-outline-variant, #c6c8bc); border-radius: 9999px; background: transparent; color: inherit; font: 12px/1 system-ui, sans-serif; font-weight: 600; cursor: pointer; }
.r-md.preview { display: flex; flex-direction: column; justify-content: flex-end; height: 100%; max-width: none; box-sizing: border-box; padding: 14px; background: var(--md-surface-container, #e6e8df); font-family: var(--font-serif, Georgia, serif); font-style: italic; overflow: hidden; }
.r-md.preview .title { font-size: 20px; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
.r-md.preview .kind { font: 11px/1 system-ui, sans-serif; font-style: normal; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; opacity: 0.7; margin-bottom: 8px; }
.r-md.edit { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; max-width: none; padding: 0; min-height: 320px; }
.r-md.edit textarea { width: 100%; min-height: 320px; box-sizing: border-box; resize: vertical; padding: 12px; border: 1px solid var(--md-outline-variant, #c6c8bc); border-radius: 8px; background: var(--md-surface-container-lowest, #fff); color: inherit; font: 13px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; }
.r-md.edit .r-md { padding: 12px; overflow: auto; min-height: 320px; max-height: 70vh; border: 1px solid transparent; }
@media (max-width: 639px) { .r-md.edit { grid-template-columns: 1fr; } }
`;

const RULE = /^ {0,3}([-*_])( *\1){2,} *$/;
const HEADING = /^ {0,3}(#{1,6}) +(.*?)(?: +#+)? *$/;
const FENCE = /^ {0,3}(`{3,}|~{3,}) *([\w+.-]*).*$/;
const BULLET = /^( *)[-*+] +(.*)$/;
const NUMBERED = /^( *)(\d{1,9})[.)] +(.*)$/;
const QUOTE = /^ {0,3}> ?(.*)$/;
const TABLE_SEP = /^ *\|? *:?-+:? *(\| *:?-+:? *)*\|? *$/;

/** The text split into lines, with Windows and old Mac line ends made plain. */
const linesOf = (text) => String(text ?? "").replace(/\r\n?/g, "\n").split("\n");

/**
 * The document as a tree of plain objects: `heading` (level, inline),
 * `paragraph` (inline), `list` (ordered, start, items: blocks[][]),
 * `quote` (blocks), `code` (lang, text), `rule`, `table` (align, header,
 * rows: inline[][]).
 */
export function parseBlocks(text) {
  const lines = linesOf(text);
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    let m;
    if ((m = FENCE.exec(line))) {
      const close = new RegExp(`^ {0,3}${m[1][0] === "~" ? "~" : "`"}{${m[1].length},} *$`);
      const body = [];
      i++;
      while (i < lines.length && !close.test(lines[i])) body.push(lines[i++]);
      i++;
      out.push({ type: "code", lang: m[2] || null, text: body.join("\n") });
      continue;
    }
    if (RULE.test(line)) { out.push({ type: "rule" }); i++; continue; }
    if ((m = HEADING.exec(line))) { out.push({ type: "heading", level: m[1].length, inline: parseInline(m[2]) }); i++; continue; }
    if (QUOTE.test(line)) {
      const inner = [];
      while (i < lines.length && (QUOTE.test(lines[i]) || (lines[i].trim() && inner.length && !startsBlock(lines[i])))) { inner.push(lines[i].replace(QUOTE, "$1")); i++; }
      out.push({ type: "quote", blocks: parseBlocks(inner.join("\n")) });
      continue;
    }
    if (BULLET.test(line) || NUMBERED.test(line)) {
      const ordered = NUMBERED.test(line);
      const start = ordered ? Number(NUMBERED.exec(line)[2]) : 1;
      const items = [];
      while (i < lines.length) {
        // A blank line between items keeps the list together.
        if (!lines[i].trim() && i + 1 < lines.length && (ordered ? NUMBERED : BULLET).test(lines[i + 1])) { i++; continue; }
        const im = ordered ? NUMBERED.exec(lines[i]) : BULLET.exec(lines[i]);
        if (!im) break;
        const indent = im[1].length;
        const body = [im[im.length - 1]];
        i++;
        // Continuation: blank lines inside the item, or lines indented past the marker.
        while (i < lines.length) {
          const l = lines[i];
          if (!l.trim()) { if (i + 1 < lines.length && /^ +\S/.test(lines[i + 1]) && leading(lines[i + 1]) > indent) { body.push(""); i++; continue; } break; }
          if (leading(l) > indent) { body.push(l.slice(Math.min(leading(l), indent + 2))); i++; continue; }
          break;
        }
        items.push(parseBlocks(body.join("\n")));
      }
      out.push({ type: "list", ordered, start, items });
      continue;
    }
    if (line.includes("|") && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && cells(lines[i + 1]).length === cells(line).length) {
      const header = cells(line).map(parseInline);
      const align = cells(lines[i + 1]).map((c) => (c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : null));
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) rows.push(cells(lines[i++]).map(parseInline));
      out.push({ type: "table", align, header, rows });
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && (para.length === 0 || !startsBlock(lines[i]))) para.push(lines[i++].trim());
    out.push({ type: "paragraph", inline: para.flatMap((l, j) => (j ? [{ type: "br" }, ...parseInline(l)] : parseInline(l))) });
  }
  return out;
}

const leading = (l) => /^ */.exec(l)[0].length;
const startsBlock = (l) => FENCE.test(l) || RULE.test(l) || HEADING.test(l) || QUOTE.test(l) || BULLET.test(l) || NUMBERED.test(l);
const cells = (line) => {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, "|").trim());
};

const INLINE = /(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)|(!?)\[([^\]]*)\]\(((?:https?:\/\/|mailto:)[^)\s]+)\)|(\*\*|__)(?=\S)([\s\S]*?\S)\6|(\*|_)(?=\S)([^*_\n]*?\S)\8(?![\w*_])|<((?:https?:\/\/)[^>\s]+)>/g;

/** One line's marks as plain objects: strings, `code`, `strong`, `em`, `link` (text, href), `image` (alt, src), `br`. */
export function parseInline(text) {
  const out = [];
  const s = String(text ?? "");
  const re = new RegExp(INLINE.source, "g");
  let last = 0;
  let m;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    if (m[1]) out.push({ type: "code", text: m[2].trim() });
    else if (m[5]) out.push(m[3] ? { type: "image", alt: m[4], src: m[5] } : { type: "link", text: parseInline(m[4]), href: m[5] });
    else if (m[6]) out.push({ type: "strong", children: parseInline(m[7]) });
    else if (m[8]) out.push({ type: "em", children: parseInline(m[9]) });
    else if (m[10]) out.push({ type: "link", text: [m[10]], href: m[10] });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

/** Inline nodes as plain text, for titles. */
export function plain(nodes) {
  return (nodes ?? []).map((n) => (typeof n === "string" ? n : n.type === "br" ? " " : n.type === "image" ? n.alt : n.type === "link" ? plain(n.text) : n.text ?? plain(n.children))).join("");
}

/** The front matter between --- lines as simple key: value pairs (tags split on commas), and the body after it. */
export function frontMatter(text) {
  const lines = linesOf(text);
  if (lines[0]?.trim() !== "---") return { meta: null, body: String(text ?? "") };
  const end = lines.findIndex((l, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(l));
  if (end < 0) return { meta: null, body: String(text ?? "") };
  const meta = {};
  for (const l of lines.slice(1, end)) {
    const m = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(l);
    if (!m) continue;
    const v = m[2].trim().replace(/^(["'])(.*)\1$/, "$2");
    meta[m[1]] = m[1] === "tags" ? v.replace(/^\[|\]$/g, "").split(",").map((t) => t.trim().replace(/^(["'])(.*)\1$/, "$2")).filter(Boolean) : v;
  }
  return { meta, body: lines.slice(end + 1).join("\n").replace(/^\n+/, "") };
}

/** The first heading's text, else the first line's, trimmed to a title. */
export function titleOf(text) {
  const blocks = parseBlocks(text);
  const h = blocks.find((b) => b.type === "heading") ?? blocks.find((b) => b.type === "paragraph");
  const t = h ? plain(h.inline).replace(/\s+/g, " ").trim() : "";
  return t.length > 80 ? `${t.slice(0, 79).trimEnd()}…` : t;
}

/** The thing's name: the front matter's `name`, else the first heading or line. */
export function nameOf(text) {
  const { meta, body } = frontMatter(text);
  return meta?.name || titleOf(body);
}

function inlineNodes(nodes) {
  return nodes.map((n) => {
    if (typeof n === "string") return n;
    switch (n.type) {
      case "br": return el("br");
      case "code": return el("code", n.text);
      case "strong": return el("strong", inlineNodes(n.children));
      case "em": return el("em", inlineNodes(n.children));
      case "link": return el("a", { href: n.href, target: "_blank", rel: "noopener noreferrer" }, inlineNodes(n.text));
      case "image": return el("img", { src: n.src, alt: n.alt, loading: "lazy", referrerpolicy: "no-referrer" });
      default: return "";
    }
  });
}

/** The block tree as el() nodes. */
export function draw(blocks) {
  return blocks.map((b) => {
    switch (b.type) {
      case "heading": return el(`h${b.level}`, inlineNodes(b.inline));
      case "paragraph": return el("p", inlineNodes(b.inline));
      case "quote": return el("blockquote", draw(b.blocks));
      case "code": return el("pre", el("code", { "data-lang": b.lang }, b.text));
      case "rule": return el("hr");
      case "list": return el(b.ordered ? "ol" : "ul", { start: b.ordered && b.start !== 1 ? b.start : null }, b.items.map((item) => el("li", item.length === 1 && item[0].type === "paragraph" ? inlineNodes(item[0].inline) : draw(item))));
      case "table": {
        const cls = (j) => (b.align[j] === "center" ? "c" : b.align[j] === "right" ? "r" : null);
        return el("table", [
          el("thead", el("tr", b.header.map((c, j) => el("th", { class: cls(j) }, inlineNodes(c))))),
          el("tbody", b.rows.map((r) => el("tr", r.map((c, j) => el("td", { class: cls(j) }, inlineNodes(c)))))),
        ]);
      }
      default: return null;
    }
  });
}

const isPrompt = (p) => (p.media_type || "").toLowerCase().startsWith(PROMPT_MEDIA_TYPE);

/** The front matter as chips, with Copy for the body alone. */
function front(meta, body) {
  const chips = [];
  if (meta?.kind) chips.push(el("span.chip", [el("b", meta.kind)]));
  if (meta?.model) chips.push(el("span.chip", [el("b", "model"), String(meta.model)]));
  for (const t of Array.isArray(meta?.tags) ? meta.tags : []) chips.push(el("span.chip", `#${t}`));
  const copy = el("button.copy", { type: "button", title: "Copy the prompt", onclick: () => { navigator.clipboard?.writeText(body); copy.textContent = "Copied"; setTimeout(() => { copy.textContent = "Copy"; }, 1200); } }, "Copy");
  return el("div.front", [...chips, copy]);
}

function doc(p) {
  const prompt = isPrompt(p);
  const { meta, body } = prompt ? frontMatter(p.body || "") : { meta: null, body: p.body || "" };
  const blocks = parseBlocks(body);
  return el("div.r-md", [prompt ? front(meta, body) : null, blocks.length ? draw(blocks) : el("p", { style: { opacity: 0.6 } }, "Nothing written yet.")]);
}

function one(host, p) {
  host.replaceChildren(doc(p));
}

function preview(host, p) {
  const prompt = isPrompt(p);
  const { meta, body } = prompt ? frontMatter(p.body || "") : { meta: null, body: p.body || "" };
  const title = (prompt && meta?.name) || titleOf(body) || p.title || "";
  host.replaceChildren(el("div.r-md.preview", [prompt && meta?.kind ? el("div.kind", meta.kind) : null, el("div.title", title)]));
}

function edit(host, p, port) {
  const prompt = isPrompt(p);
  const starter = prompt ? "---\nname: \nkind: system\nmodel: \ntags: \n---\n\n" : "";
  const area = el("textarea", { "aria-label": prompt ? "The prompt" : "The note", placeholder: prompt ? "Write the prompt. The lines between --- name it." : "Write in markdown. The first heading is the title.", spellcheck: "true", readOnly: p.readonly ? true : null });
  area.value = p.body || starter;
  const side = el("div");
  const refresh = () => {
    const body = area.value;
    side.replaceChildren(doc({ ...p, body }));
    // A draft is worth saving once something is written past the front matter.
    if ((prompt ? frontMatter(body).body : body).trim()) port.post({ draft: { body, title: prompt ? nameOf(body) : titleOf(body) } });
  };
  area.addEventListener("input", refresh);
  host.replaceChildren(el("div.r-md.edit", [area, side]));
  refresh();
  if (!p.body) area.focus();
}

export default defineRenderer({ style: ["markdown", CSS], one, preview, edit });
