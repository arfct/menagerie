import registry from "@menagerie/renderers/renderers.json";
import { normalize } from "@menagerie/renderers/registry";

// The registry as the API serves it (plans/13): every entry with its
// defaults filled in and its script's path made absolute on the render origin.
export function renderersFor(origin: string) {
  const base = origin.replace(/\/$/, "");
  const entries = Object.entries(registry.renderers).map(([key, raw]) => {
    const e = normalize(raw);
    return [key, { ...e, script: base + e.script, ...(e.style ? { style: base + e.style } : {}) }];
  });
  return { origin: base, renderers: Object.fromEntries(entries) };
}
