// A type's plain-text export (plans/59; plan 58's first gap). A registry
// entry that says `text: true` has a script exporting `toText(body)`; the
// Worker's export route serves it as `format=text`. Only those modules are
// imported here, so the Worker carries none of the other renderers.

import { lookup } from "./registry.js";
import { toText as dreamCast } from "./dream-cast.js";

/** The text export of each script whose entry declares one, by script path. */
export const TEXT_EXPORTS = {
  "/r/dream-cast.js": dreamCast,
};

/**
 * The thing as plain text, or null when its type has no text export.
 * @param {{ renderers: Record<string, unknown> }} registry renderers.json
 * @param {string} mediaType
 * @param {string | null | undefined} subtype
 * @param {string} body
 * @returns {string | null}
 */
export function textExport(registry, mediaType, subtype, body) {
  const entry = lookup(registry, mediaType, subtype);
  if (!entry.text) return null;
  const fn = /** @type {Record<string, (body: string) => string>} */ (TEXT_EXPORTS)[entry.script];
  return fn ? fn(body) : null;
}
