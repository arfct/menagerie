// Mail filters (plans/42): Gmail's filter export, an Atom feed with one
// entry per rule and the rule's criteria and actions as apps:property
// elements. One row per rule: what it matches, then what it does. Kept,
// not sent: the file is the thing, and Gmail imports it back.
import { el } from "./el.js";
import { defineRenderer } from "./harness.js";
import { elements } from "./xml.js";

const CSS = `
.r-filters { padding: 12px 16px; font: 14px/1.5 system-ui, sans-serif; color: inherit; }
.r-filters .rule { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: 12px; align-items: baseline; padding: 10px 0; border-bottom: 1px solid var(--md-outline-variant, #c6c8bc); }
.r-filters .rule:last-child { border-bottom: 0; }
.r-filters .arrow { opacity: 0.5; }
.r-filters .k { font-size: 12px; color: var(--md-on-surface-variant, #565a4f); }
.r-filters .v { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; word-break: break-word; }
.r-filters .act { display: inline-block; margin: 0 6px 4px 0; padding: 2px 10px; border-radius: 9999px; font-size: 12px; background: var(--md-secondary-container, #d9e8de); color: var(--md-on-secondary-container, #0f3a27); }
.r-filters .none { opacity: 0.6; }
.r-filters.preview { height: 100%; box-sizing: border-box; display: flex; flex-direction: column; justify-content: flex-end; background: var(--md-surface-container, #e6e8df); font-family: var(--font-serif, Georgia, serif); font-style: italic; }
.r-filters.preview .big { font-size: 28px; line-height: 1.1; } .r-filters.preview .word { font-size: 14px; }
@media (max-width: 639px) { .r-filters .rule { grid-template-columns: 1fr; gap: 4px; } .r-filters .arrow { display: none; } }
`;

const CRITERIA = { from: "from", to: "to", subject: "subject", hasTheWord: "has", doesNotHaveTheWord: "doesn't have", hasAttachment: "has attachment", excludeChats: "not chats" };
const ACTIONS = { label: (v) => `Label ${v}`, shouldArchive: () => "Archive", shouldMarkAsRead: () => "Mark as read", shouldTrash: () => "Delete", shouldStar: () => "Star", shouldNeverSpam: () => "Never spam", shouldAlwaysMarkAsImportant: () => "Always important", shouldNeverMarkAsImportant: () => "Never important", forwardTo: (v) => `Forward to ${v}`, smartLabelToApply: (v) => `Category ${v.replace(/^\^smartlabel_/, "")}` };
const UNITS = { s_sb: "B", s_skb: "KB", s_smb: "MB" };

/** The feed's rules: `{ title, criteria: [{ key, label, value }], actions: string[] }` each, with the feed's title. Null when the text is not a filter feed. */
export function parseFilters(xml) {
  const s = String(xml ?? "");
  if (!/<(?:\w+:)?feed[\s>]/.test(s) || !s.includes("apps:")) return null;
  const title = elements(s, "title")[0]?.text || null;
  const rules = elements(s, "entry").map((e) => {
    const props = {};
    for (const p of elements(e.inner, "property")) if (p.attrs.name) props[p.attrs.name] = p.attrs.value ?? "";
    const criteria = [];
    for (const [key, label] of Object.entries(CRITERIA)) {
      if (!(key in props) || props[key] === "false" || props[key] === "") continue;
      criteria.push({ key, label, value: props[key] === "true" ? "" : props[key] });
    }
    if (props.size) criteria.push({ key: "size", label: props.sizeOperator === "s_ss" ? "smaller than" : "larger than", value: `${props.size} ${UNITS[props.sizeUnit] ?? ""}`.trim() });
    const actions = [];
    for (const [key, word] of Object.entries(ACTIONS)) {
      if (!(key in props) || props[key] === "false" || props[key] === "") continue;
      actions.push(word(props[key]));
    }
    return { title: elements(e.inner, "title")[0]?.text || null, criteria, actions };
  });
  return { title, rules };
}

/** A rule in one line, for a title or a log: "from: a@b → Archive, Label Reading". */
export function describeRule(rule) {
  const c = rule.criteria.map((x) => (x.value ? `${x.label}: ${x.value}` : x.label)).join(" · ") || "everything";
  return `${c} → ${rule.actions.join(", ") || "nothing"}`;
}

function one(host, p) {
  const f = parseFilters(p.body);
  if (!f) return void host.replaceChildren(el("div.r-filters", el("p.none", "Not a mail filter export.")));
  host.replaceChildren(el("div.r-filters", f.rules.length ? f.rules.map((r) => el("div.rule", [
    el("div", r.criteria.length ? r.criteria.map((c) => el("div", [el("span.k", `${c.label} `), c.value ? el("span.v", c.value) : null])) : el("span.none", "Everything")),
    el("span.arrow", "→"),
    el("div", r.actions.length ? r.actions.map((a) => el("span.act", a)) : el("span.none", "No action")),
  ])) : el("p.none", "No filters in this export.")));
}

function preview(host, p) {
  const f = parseFilters(p.body);
  const n = f?.rules.length ?? 0;
  host.replaceChildren(el("div.r-filters.preview", [el("div.big", String(n)), el("div.word", n === 1 ? "mail filter" : "mail filters")]));
}

export default defineRenderer({ style: ["filters", CSS], one, preview });
