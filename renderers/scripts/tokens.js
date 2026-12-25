// The product's colors for the frame page (src/README.md, The product's
// colors): the token file's names (worker/app/app.css, plans/09), given as
// `params.tokens` and set on the root, where the renderers' var(--md-…, …)
// and the page's own style read them. Values are checked, since a custom
// property's value lands wherever it is used: a url() there would load.

const ROLES = ["primary", "secondary", "tertiary", "error"].flatMap((r) => [r, `on-${r}`, `${r}-container`, `on-${r}-container`]);
const SURFACES = ["surface", "surface-dim", "surface-bright", "surface-container-lowest", "surface-container-low", "surface-container", "surface-container-high", "surface-container-highest", "on-surface", "on-surface-variant", "outline", "outline-variant", "inverse-surface", "inverse-on-surface", "inverse-primary", "scrim"];

/** The product's color tokens, by the names app.css gives them. */
export const TOKENS = [...[...ROLES, ...SURFACES].map((name) => `--md-${name}`), "--menu-surface", "--dialog-surface"];

const N = String.raw`(?:\d{1,3}(?:\.\d{1,6})?|\.\d{1,6})%?`;
const COLOR = new RegExp(String.raw`^(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\( *${N}(?: *, *| +)${N}(?: *, *| +)${N}(?: *[,/] *${N})? *\))$`, "i");

/** The tokens in `given` that are the product's and are colors; the rest dropped. */
export function colorTokens(given) {
  if (!given || typeof given !== "object") return {};
  return Object.fromEntries(TOKENS.filter((name) => typeof given[name] === "string" && COLOR.test(given[name])).map((name) => [name, given[name]]));
}

/** Sets the tokens and the scheme on the root in place of the last ones; none that hold leaves the root bare, as a page without `tokens` is. */
export function applyTokens(root, given, scheme) {
  const tokens = colorTokens(given);
  const any = Object.keys(tokens).length > 0;
  for (const name of TOKENS) {
    if (tokens[name]) root.style.setProperty(name, tokens[name]);
    else root.style.removeProperty(name);
  }
  root.style.colorScheme = any ? scheme : "";
  if (any) root.dataset.tokens = "";
  else delete root.dataset.tokens;
}
