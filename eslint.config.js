import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default tseslint.config(
  { ignores: [".worktrees/**", "**/node_modules/**", "**/build/**", "**/dist/**", "**/.react-router/**", "**/routeTree.gen.ts", "**/worker-configuration.d.ts", "**/.wrangler/**", "renderers/vendor/**", "renderers/src/generated/**", "render/public/**", "apple/**", "android/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.tsx"],
    plugins: { "react-hooks": reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // The feedback sheet, copied from arfct/ops plugins/artifact/skills/feedback (#253).
    files: ["worker/app/lib/feedback/*.js"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["renderers/scripts/**/*.js"],
    languageOptions: { globals: { ...globals.browser, el: "readonly" } },
  },
  {
    // Page-trusted renderers run inside the product (plans/13): bytes become
    // text nodes, attribute values, and numbers, never markup. And they draw
    // only into the host they are given, so the same module runs in the page
    // or in the render origin's frame (plans/27): no document.body, no
    // document.head (ensureStyle in el.js is the one place), no listeners on
    // window or document that unmount() would have to find again.
    files: ["renderers/src/**/*.js"],
    languageOptions: { globals: globals.browser },
    rules: {
      "no-restricted-properties": ["error",
        { property: "innerHTML", message: "Renderers never write markup; build DOM with el()." },
        { property: "outerHTML", message: "Renderers never write markup; build DOM with el()." },
        { property: "insertAdjacentHTML", message: "Renderers never write markup; build DOM with el()." },
        { property: "srcdoc", message: "Content that runs needs a frame renderer (trust: frame)." },
        { object: "el", property: "trust", message: "el.trust is for frame renderers only." },
        { object: "document", property: "body", message: "Draw into the host the renderer was given, not document.body." },
        { object: "document", property: "head", message: "Add styles with ensureStyle(); nothing else goes in the head." },
        { object: "window", property: "addEventListener", message: "Listen on the host, or on an element the renderer owns and unmount() removes." },
        { object: "document", property: "addEventListener", message: "Listen on the host, or on an element the renderer owns and unmount() removes." },
      ],
      "no-restricted-syntax": ["error", { selector: "NewExpression[callee.name='Function']", message: "No code from content." }],
    },
  },
  {
    files: ["renderers/src/el.js"],
    rules: { "no-restricted-properties": "off" },
  },
  {
    files: ["**/*.mjs", "**/*.config.ts"],
    languageOptions: { globals: globals.node },
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
);
