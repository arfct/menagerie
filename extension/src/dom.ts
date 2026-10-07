import { typeLabel } from "./candidates";
import type { Candidate } from "./types";

// The few DOM helpers the popup and the side panel share. No framework: the views are small.

type Props = Record<string, unknown> & { class?: string };

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  const { class: cls, ...rest } = props;
  if (cls) node.className = cls;
  Object.assign(node, rest);
  node.append(...children);
  return node;
}

export const busy = (text: string): HTMLElement => el("p", { class: "note" }, el("span", { class: "spinner" }), text);

/** A link that opens in a new tab. */
export const external = (href: string, ...children: (Node | string)[]): HTMLAnchorElement => el("a", { href, target: "_blank", rel: "noopener" }, ...children);

export function candidateCard(c: Candidate, onclick?: () => void): HTMLElement {
  const meta = [typeLabel(c), c.subtitle].filter(Boolean).join(" · ");
  const inner = [el("span", { class: "title", title: c.title ?? "" }, c.title ?? "Untitled"), el("span", { class: "meta" }, meta)];
  return onclick ? el("button", { onclick }, ...inner) : el("div", { class: "card" }, ...inner);
}
