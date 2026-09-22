// A collection exported as an ephemeral link: the JSON form of a list with
// every item's bytes inline (application/vnd.collections+json). Renders the
// title, notes, and each item through its own renderer in a nested frame on
// this same origin, so the link needs no server.
import { encodeLink } from "/link.js";

let data;
try {
  data = JSON.parse(window.params.body);
} catch {
  document.body.replaceChildren(el("pre.text", window.params.body));
  throw new Error("not a list");
}
const items = Array.isArray(data.itemListElement) ? data.itemListElement : [];
document.title = data.name || "List";

async function itemFrame(entry) {
  const it = entry.item ?? {};
  if (!it.body) return el("p.muted", "No content.");
  const fragment = await encodeLink({ title: it.title ?? "", mediaType: it.media_type ?? "text/plain", subtype: it.subtype ?? null, bytes: new TextEncoder().encode(it.body) });
  return el("iframe.item-frame", { src: `/#${fragment}`, sandbox: "allow-scripts allow-forms allow-popups", loading: "lazy", title: it.title ?? "Item" });
}

const root = el("main.list", [
  el("header", [el("h1", data.name ?? "List"), data.description ? el("p", data.description) : null, el("p.muted", `${items.length} ${items.length === 1 ? "item" : "items"}${data.url ? " · " : ""}`, data.url ? el("a", { href: data.url, target: "_top", rel: "noopener" }, "open on Collections") : null)]),
  el("ol.items", items.map((entry) => el("li.item", [el("div.item-head", [el("strong", entry.item?.title ?? entry.item?.subtype ?? "Item"), entry.item?.subtype ? el("span.badge", entry.item.subtype) : null]), entry.note ? el("p.note", entry.note) : null, el("div.item-body", { "data-pending": "1" })]))),
]);
document.body.replaceChildren(root);
const bodies = root.querySelectorAll(".item-body");
items.forEach(async (entry, i) => {
  const frame = await itemFrame(entry);
  bodies[i]?.replaceChildren(frame);
});
