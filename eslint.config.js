import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/build/**", "**/dist/**", "**/.react-router/**", "**/routeTree.gen.ts", "**/worker-configuration.d.ts", "**/.wrangler/**", "renderers/vendor/**", "renderers/src/generated/**", "render/public/**", "apple/**", "android/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.tsx"],
    plugins: { "react-hooks": reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    files: ["renderers/scripts/**/*.js"],
    languageOptions: { globals: { ...globals.browser, el: "readonly" } },
  },
  {
    // Page-trusted renderers run inside the product (plans/13): bytes become
    // text nodes, attribute values, and numbers, never markup.
    files: ["renderers/src/**/*.js"],
    languageOptions: { globals: globals.browser },
    rules: {
      "no-restricted-properties": ["error",
        { property: "innerHTML", message: "Renderers never write markup; build DOM with el()." },
        { property: "outerHTML", message: "Renderers never write markup; build DOM with el()." },
        { property: "insertAdjacentHTML", message: "Renderers never write markup; build DOM with el()." },
        { property: "srcdoc", message: "Content that runs needs a frame renderer (trust: frame)." },
        { object: "el", property: "trust", message: "el.trust is for frame renderers only." },
      ],
      "no-restricted-syntax": ["error", { selector: "NewExpression[callee.name='Function']", message: "No code from content." }],
    },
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
