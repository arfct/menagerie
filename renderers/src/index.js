// The page-trusted renderers, by the script path the registry names, each
// loaded only when a thing of its type is on the page (plans/13). The
// render origin serves the same modules from these paths for frames and
// ephemeral links; build.mjs bundles them there.
export const RENDERERS = {
  "/r/text.js": () => import("./text.js"),
  "/r/json.js": () => import("./json.js"),
  "/r/card.js": () => import("./card.js"),
  "/r/page.js": () => import("./page.js"),
  "/r/recipe.js": () => import("./recipe.js"),
  "/r/colors.js": () => import("./colors.js"),
  "/r/contact.js": () => import("./contact.js"),
  "/r/map.js": () => import("./map.js"),
  "/r/marble.js": () => import("./marble.js"),
  "/r/site.js": () => import("./site.js"),
  "/r/font.js": () => import("./font.js"),
  "/r/markdown.js": () => import("./markdown.js"),
  "/r/code.js": () => import("./code.js"),
  "/r/keyboard.js": () => import("./keyboard.js"),
  "/r/filters.js": () => import("./filters.js"),
  "/r/search.js": () => import("./search.js"),
  "/r/typeface.js": () => import("./typeface.js"),
  "/r/dream-cast.js": () => import("./dream-cast.js"),
};
