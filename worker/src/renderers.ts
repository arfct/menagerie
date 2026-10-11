import registry from "@menagerie/renderers/renderers.json";
import { normalize } from "@menagerie/renderers/registry";

// The registry as the API serves it (plans/13): every entry with its
// defaults filled in and its script's path made absolute on the render origin.
export function renderersFor(origin: string) {
  const base = origin.replace(/\/$/, "");
  const entries = Object.entries(registry.renderers).map(([key, raw]) => {
    const e = normalize(raw);
    const scripts = e.scripts ? { scripts: Object.fromEntries(Object.entries(e.scripts).map(([mode, path]) => [mode, base + path])) } : {};
    return [key, { ...e, script: base + e.script, ...(e.style ? { style: base + e.style } : {}), ...scripts }];
  });
  return { origin: base, renderers: Object.fromEntries(entries) };
}
