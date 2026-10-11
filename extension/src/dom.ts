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


/** The name, as the website sets it: "menagerie" and a green full stop. */
export const wordmark = (): HTMLElement => el("span", { class: "wordmark", ariaLabel: "Menagerie" }, "menagerie", el("span", { class: "stop" }, "."));
