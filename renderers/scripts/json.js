// Generic JSON and JSON-LD: a definition list of the top-level fields, with
// nested values pretty-printed. Types with their own renderer never reach
// this; it is what a new type looks like before its renderer exists.
let data;
try {
  data = JSON.parse(window.params.body);
} catch (e) {
  document.body.replaceChildren(el("pre.text", window.params.body));
  throw e;
}
const skip = new Set(["@context"]);
function value(v) {
  if (v === null || v === undefined) return el("span.null", "—");
  if (typeof v === "string") return /^https?:\/\//.test(v) ? el("a", { href: v, target: "_top", rel: "noopener" }, v) : el("span", v);
  if (typeof v !== "object") return el("span", String(v));
  return el("pre", JSON.stringify(v, null, 2));
}
const title = data?.name ?? data?.title ?? window.params.title ?? null;
const entries = Object.entries(data && typeof data === "object" && !Array.isArray(data) ? data : { value: data }).filter(([k]) => !skip.has(k));
document.body.replaceChildren(
  el("article.json", [
    title ? el("h1", String(title)) : null,
    data?.["@type"] ? el("p.type", String(data["@type"])) : null,
    el("dl", entries.flatMap(([k, v]) => [el("dt", k), el("dd", value(v))])),
  ]),
);
if (title) document.title = String(title);
