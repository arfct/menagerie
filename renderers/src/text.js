// Plain text and code: a preformatted block that wraps. Markdown is shown
// as text too until a markdown renderer lands. Preview: the first lines.
import { el } from "./el.js";
import { defineRenderer } from "./harness.js";

const CSS = `
.r-text { margin: 0; padding: 16px; white-space: pre-wrap; word-break: break-word; font: 13px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: inherit; }
.r-text.preview { padding: 10px; font-size: 11px; line-height: 1.4; overflow: hidden; height: 100%; box-sizing: border-box; mask-image: linear-gradient(#000 70%, transparent); }
`;

function draw(host, p) {
  const body = p.body || "";
  host.replaceChildren(el("pre.r-text", { class: `r-text ${p.mode === "preview" ? "preview" : ""}` }, p.mode === "preview" ? body.split(/\r?\n/).slice(0, 12).join("\n") : body));
}

export default defineRenderer({ style: ["text", CSS], one: draw, preview: draw });
