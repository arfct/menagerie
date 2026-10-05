// Generic JSON and JSON-LD: a definition list of the top-level fields, with
// nested values pretty-printed. Types with their own renderer never reach
// this; it is what a new type looks like before its renderer exists.
import { el, ensureStyle } from "./el.js";

const CSS = `
.r-json { padding: 16px; max-width: 48em; margin: 0 auto; font-size: 15px; line-height: 1.5; }
.r-json h1 { font-size: 1.4em; margin: 0 0 4px; } .r-json .type { margin: 0 0 12px; opacity: 0.6; font-size: 0.9em; }
.r-json dl { display: grid; grid-template-columns: minmax(6em, max-content) 1fr; gap: 6px 16px; margin: 0; }
.r-json dt { opacity: 0.6; } .r-json dd { margin: 0; overflow-wrap: anywhere; } .r-json pre { margin: 0; font-size: 12px; white-space: pre-wrap; }
.r-json .null { opacity: 0.5; }
`;
const SKIP = new Set(["@context"]);

function value(v) {
  if (v === null || v === undefined) return el("span.null", "—");
  if (typeof v === "string") return /^https?:\/\//.test(v) ? el("a", { href: v, target: "_top", rel: "noopener" }, v) : el("span", v);
  if (typeof v !== "object") return el("span", String(v));
  return el("pre", JSON.stringify(v, null, 2));
}

export default function mount(host, params) {
  ensureStyle("json", CSS);
  const draw = (p) => {
    let data;
    try {
      data = JSON.parse(p.body);
    } catch {
      host.replaceChildren(el("pre.r-json", p.body ?? ""));
      return;
    }
    const title = data?.name ?? data?.title ?? p.title ?? null;
    const entries = Object.entries(data && typeof data === "object" && !Array.isArray(data) ? data : { value: data }).filter(([k]) => !SKIP.has(k));
    host.replaceChildren(
      el("article.r-json", [
        title ? el("h1", String(title)) : null,
        data?.["@type"] ? el("p.type", String(data["@type"])) : null,
        el("dl", entries.flatMap(([k, v]) => [el("dt", k), el("dd", value(v))])),
      ]),
    );
  };
  draw(params);
  return { update: draw, unmount: () => host.replaceChildren() };
}
