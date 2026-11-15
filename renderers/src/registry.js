// The registry's lookup, shared by the product, the API, and the frame
// (plans/13). An entry names a renderer script and what it can do; the
// lookup walks from the exact type and subtype down to the generic text
// fallback, as itty-bitty did.

/** @typedef {"one" | "many" | "preview" | "edit"} Mode */

/**
 * @typedef {object} Entry
 * @property {string} script
 * @property {{ edit?: string; preview?: string }} [scripts] A frame-trusted entry's page-trusted modules for `edit` and `preview` (plans/42, sites): the drawing runs content in the frame, the editor and the tile do not.
 * @property {string} [style]
 * @property {Mode[]} modes
 * @property {"page" | "frame"} trust
 * @property {string} [source] A classic itty-bitty script vendored from that project, not a module: the frame loads it with a script tag and calls its global render().
 * @property {string} [label]
 * @property {string} [make]
 * @property {{ label: string; icon: string }} [many]
 * @property {boolean} [inline]
 * @property {boolean} [titled] The drawing shows the thing's own name, so a stack draws no caption under it.
 * @property {boolean} [bare] The drawing is its own surface: drawn in `one` mode (a stack, its own page) it has no card behind it, whatever a collection's frame setting.
 * @property {boolean} [text] The script exports `toText(body)`, the type's plain-text export, served as `format=text` (src/text-export.js).
 */

/** An entry with its defaults filled in: trusted in the page, showing one thing. */
export function normalize(entry) {
  if (!entry) return null;
  const modes = Array.isArray(entry.modes) ? entry.modes : [];
  return { ...entry, modes: modes.includes("one") ? modes : ["one", ...modes], trust: entry.trust === "frame" ? "frame" : "page" };
}

/** The entry for a media type and subtype, or the generic fallback. `matched` is the registry key that answered, so a caller can tell a type's own entry from the text or any-type fallbacks. */
export function lookup(registry, mediaType, subtype) {
  const r = registry.renderers;
  const mt = (mediaType || "").toLowerCase().split(";")[0];
  const key =
    (subtype && r[`${mt};${subtype}`] && `${mt};${subtype}`) ||
    (r[mt] && mt) ||
    ((mt.endsWith("+json") || mt === "application/json") && r["application/json"] && "application/json") ||
    (mt.startsWith("text/") && r["text/plain"] && "text/plain") ||
    "*/*";
  return { ...normalize(r[key]), matched: key };
}

/** The script that draws a mode: the page-trusted one `scripts` names for `edit` or `preview`, else the entry's own. */
export function scriptFor(entry, mode) {
  return ((mode === "edit" || mode === "preview") && entry.scripts?.[mode]) || entry.script;
}

/** Where a mode runs: a frame-trusted entry's `edit` and `preview` run in the page when `scripts` names a module for them. */
export function trustFor(entry, mode) {
  return entry.trust === "frame" && scriptFor(entry, mode) === entry.script ? "frame" : "page";
}

/** Every entry that can make a thing, with the media type to make it as, for the Add composer. */
export function makers(registry) {
  return Object.entries(registry.renderers)
    .map(([key, entry]) => ({ key, media_type: key.split(";")[0], subtype: key.split(";")[1] ?? null, entry: normalize(entry) }))
    .filter((m) => m.entry.modes.includes("edit"));
}
