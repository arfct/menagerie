// The registry's lookup, shared by the product, the API, and the frame
// (plans/13). An entry names a renderer script and what it can do; the
// lookup walks from the exact type and subtype down to the generic text
// fallback, as itty-bitty did.

/** @typedef {"one" | "many" | "preview" | "edit"} Mode */

/**
 * @typedef {object} Entry
 * @property {string} script
 * @property {string} [style]
 * @property {Mode[]} modes
 * @property {"page" | "frame"} trust
 * @property {string} [source] A classic itty-bitty script vendored from that project, not a module: the frame loads it with a script tag and calls its global render().
 * @property {string} [label]
 * @property {string} [make]
 * @property {{ label: string; icon: string }} [many]
 * @property {boolean} [inline]
 */

/** An entry with its defaults filled in: trusted in the page, showing one thing. */
export function normalize(entry) {
  if (!entry) return null;
  const modes = Array.isArray(entry.modes) ? entry.modes : [];
  return { ...entry, modes: modes.includes("one") ? modes : ["one", ...modes], trust: entry.trust === "frame" ? "frame" : "page" };
}

/** The entry for a media type and subtype, or the generic fallback. */
export function lookup(registry, mediaType, subtype) {
  const r = registry.renderers;
  const mt = (mediaType || "").toLowerCase().split(";")[0];
  return normalize(
    (subtype && r[`${mt};${subtype}`]) ||
      r[mt] ||
      (mt.endsWith("+json") || mt === "application/json" ? r["application/json"] : null) ||
      (mt.startsWith("text/") ? r["text/plain"] : null) ||
      r["*/*"],
  );
}

/** Every entry that can make a thing, with the media type to make it as, for the Add composer. */
export function makers(registry) {
  return Object.entries(registry.renderers)
    .map(([key, entry]) => ({ key, media_type: key.split(";")[0], subtype: key.split(";")[1] ?? null, entry: normalize(entry) }))
    .filter((m) => m.entry.modes.includes("edit"));
}
