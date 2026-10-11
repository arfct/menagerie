// Configs and code (plans/42): shell scripts, TOML, YAML, INI, CSS. Line
// numbers, no wrapping, a Copy button, and the language's name read from
// the media type. No syntax highlighting on purpose: a tokenizer per
// language is more code than the drawing. Preview: the first lines, small.
import { el } from "./el.js";
import { defineRenderer } from "./harness.js";

const CSS = `
.r-code { position: relative; font: 13px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: inherit; }
.r-code .bar { display: flex; align-items: center; gap: 10px; padding: 8px 12px; font: 12px/1 system-ui, sans-serif; color: var(--md-on-surface-variant, #565a4f); border-bottom: 1px solid var(--md-outline-variant, #c6c8bc); }
.r-code .bar .lang { font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
.r-code .bar .count { opacity: 0.8; }
.r-code .bar .copy { margin-left: auto; height: 26px; padding: 0 12px; border: 1px solid var(--md-outline-variant, #c6c8bc); border-radius: 9999px; background: transparent; color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
.r-code .lines { margin: 0; padding: 12px 0; overflow: auto; white-space: pre; tab-size: 4; }
.r-code .line { display: grid; grid-template-columns: 3.5em minmax(0, 1fr); }
.r-code .n { text-align: right; padding-right: 1em; opacity: 0.45; user-select: none; }
.r-code .t { padding-right: 16px; }
.r-code.preview { height: 100%; overflow: hidden; font-size: 10px; line-height: 1.4; box-sizing: border-box; mask-image: linear-gradient(#000 70%, transparent); }
.r-code.preview .lines { padding: 8px 0; overflow: hidden; }
.r-code.preview .line { grid-template-columns: 2.4em minmax(0, 1fr); }
`;

const LANGUAGES = {
  "text/x-shellscript": "Shell",
  "application/x-sh": "Shell",
  "application/x-shellscript": "Shell",
  "application/toml": "TOML",
  "application/yaml": "YAML",
  "application/x-yaml": "YAML",
  "text/yaml": "YAML",
  "text/x-yaml": "YAML",
  "application/x-ini": "INI",
  "text/x-ini": "INI",
  "text/css": "CSS",
  "application/json": "JSON",
  "text/plain": "Text",
};

/** The language's name for a media type: the table's word, else the subtype with its x- and vnd. prefixes dropped, in capitals. */
export function languageOf(mediaType) {
  const mt = String(mediaType ?? "").toLowerCase().split(";")[0].trim();
  if (LANGUAGES[mt]) return LANGUAGES[mt];
  const sub = mt.split("/")[1] ?? "";
  const word = sub.replace(/^(x-|vnd\.)/, "").replace(/\+.*$/, "");
  return word ? word.toUpperCase() : "Code";
}

/** The body as lines, a trailing newline not counted as a line. */
export function splitLines(body) {
  const s = String(body ?? "").replace(/\r\n?/g, "\n");
  const lines = s.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function draw(host, p) {
  const preview = p.mode === "preview";
  const body = p.body || "";
  const all = splitLines(body);
  const lines = preview ? all.slice(0, 14) : all;
  const copy = el("button.copy", { type: "button", title: "Copy", onclick: () => { navigator.clipboard?.writeText(body); copy.textContent = "Copied"; setTimeout(() => { copy.textContent = "Copy"; }, 1200); } }, "Copy");
  host.replaceChildren(el("div.r-code", { class: `r-code ${preview ? "preview" : ""}` }, [
    preview ? null : el("div.bar", [el("span.lang", languageOf(p.media_type)), el("span.count", `${all.length} ${all.length === 1 ? "line" : "lines"}`), copy]),
    el("pre.lines", lines.map((t, i) => el("div.line", [el("span.n", String(i + 1)), el("span.t", t || " ")]))),
  ]));
}

export default defineRenderer({ style: ["code", CSS], one: draw, preview: draw });
