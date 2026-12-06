// The type catalog's resolver (plans/18): what a type is called, what it
// inherits from its schema.org parent, which identifiers it may carry, and
// whether it is a kind of another. Plain ES module, read by the Worker,
// the renderers, the extension, and the agent-facing descriptions alike.
import catalog from "./types.json" with { type: "json" };

export { sizedImage } from "./images.js";
export { partKey, partsOf, partValue } from "./parts.js";

/** @typedef {import("./index.d.ts").Entry} Entry */
/** @typedef {import("./index.d.ts").Identity} Identity */
/** @typedef {import("./index.d.ts").Resolved} Resolved */
/** @typedef {import("./index.d.ts").TypeRef} TypeRef */

export const LD_JSON = "application/ld+json";
const INHERITED = /** @type {const} */ (["key", "label", "plural", "icon", "about", "card", "ranked"]);

/** The marks a person can set on a thing (plans/25): fixed kinds, the type's words. Like is the heart, the same for every type. */
export const MARK_KINDS = /** @type {const} */ (["want", "done", "own"]);
/** What a thing with no nearer word for a mark gets: want it, nothing else. */
const ROOT_MARKS = { want: { label: "Want", verb: "wants" }, done: null, own: null };
// `abstract` is never inherited: it marks the roots whose descendants are not things to collect on their own.

/**
 * How items show when nothing nearer says otherwise (plans/20). `display`
 * merges field by field up the chain, so a type sets only what differs.
 * @type {import("./index.d.ts").Display}
 */
export const DEFAULT_DISPLAY = Object.freeze({ view: null, preview: "image", align: "center", frame: true, caption: "start", ratio: "1 / 1", size: "medium", pane: "side", surface: "tinted" });

/** The `major/*` entry a media type falls back to, such as image/* or font/*. */
function wildcard(mediaType) {
  const w = `${mediaType.split("/")[0]}/*`;
  return mediaType.includes("/") && w in entries ? w : null;
}

/** The entries and the parents table, as loaded; tests swap them. */
export const entries = /** @type {Record<string, Entry>} */ (catalog.entries);
export const parents = /** @type {Record<string, string>} */ (catalog.parents);

/** A schema.org type's parent: its entry's, else the tree's, else none. */
export function parentOf(type) {
  return entries[type]?.parent ?? parents[type] ?? null;
}

/**
 * The type and its ancestors, nearest first, ending at the root. Stops at a
 * cycle or an unknown parent rather than looping; validate() reports those.
 * @param {string} type
 * @returns {string[]}
 */
export function chain(type) {
  const out = [];
  let t = /** @type {string | null} */ (type);
  while (t && !out.includes(t) && out.length < 32) {
    out.push(t);
    t = parentOf(t);
  }
  return out;
}

/** Whether `type` is `ancestor` or descends from it. */
export function isA(type, ancestor) {
  return chain(type).includes(ancestor);
}

/** The nearest type in the chain with an entry, or null. */
export function nearestEntry(type) {
  for (const t of chain(type)) if (entries[t]) return t;
  return null;
}

/** Whether the product knows the type: it has an entry, or descends from one, that is not abstract (Thing, CreativeWork) and not marked `extract: false` (WebPage, whose block describes the page rather than the thing on it). */
export function isKnown(type) {
  const near = nearestEntry(type);
  return near !== null && !entries[near]?.abstract && entries[near]?.extract !== false;
}

/**
 * What a thing of this type is, with inheritance applied: the nearest entry
 * that declares each field wins, identifiers accumulate up the chain.
 * Media types resolve to their own entry (an `image/*` entry covers every
 * image); an unknown JSON-LD type gets a label from its name.
 * @param {TypeRef} ref
 * @returns {Resolved}
 */
export function resolve(ref) {
  const mediaType = (ref.media_type || "").split(";")[0].trim().toLowerCase();
  const subtype = ref.subtype || null;
  const ld = mediaType === LD_JSON;
  const types = ld && subtype ? chain(subtype) : mediaType in entries ? [mediaType] : wildcard(mediaType) ? [/** @type {string} */ (wildcard(mediaType))] : [];
  /** @type {Partial<Entry>} */
  const merged = {};
  /** @type {Identity[]} */
  const identity = [];
  let identityClosed = false;
  /** @type {Record<string, unknown>} */
  const display = {};
  /** @type {Record<string, import("./index.d.ts").MarkWords | null>} */
  const marks = {};
  for (const t of types) {
    const e = entries[t];
    if (!e) continue;
    for (const k of INHERITED) if (merged[k] === undefined && e[k] !== undefined) merged[k] = e[k];
    for (const [k, v] of Object.entries(e.display ?? {})) if (display[k] === undefined) display[k] = v;
    // A mark's words come from the nearest type that names the mark, null included: a type can take a mark away.
    for (const [k, v] of Object.entries(e.marks ?? {})) if (!(k in marks)) marks[k] = v;
    // An empty identity list ends the inheritance: a type of personal things (a Recast) takes none of its parents' identifiers.
    if (!identityClosed) for (const id of e.identity ?? []) if (!identity.some((x) => x.scheme === id.scheme)) identity.push(id);
    if (Array.isArray(e.identity) && e.identity.length === 0) identityClosed = true;
  }
  const fallbackLabel = ld && subtype ? subtype.replace(/([a-z])([A-Z])/g, "$1 $2") : mediaType.split("/")[1] || mediaType || "Thing";
  const label = merged.label ?? fallbackLabel;
  return {
    type: ld && subtype ? subtype : mediaType,
    media_type: mediaType,
    subtype,
    key: merged.key ?? (ld && subtype ? subtype.toLowerCase() : mediaType.split("/")[1] || mediaType),
    label,
    plural: merged.plural ?? (merged.label ? `${merged.label}s` : `${fallbackLabel}s`),
    icon: merged.icon ?? "tag",
    about: merged.about ?? null,
    marks: resolveMarks(marks),
    // The one-of-four status words, derived from the marks for one release (plans/25).
    statuses: statusesOf(resolveMarks(marks)),
    card: merged.card ?? [],
    ranked: merged.ranked ?? false,
    display: /** @type {import("./index.d.ts").Display} */ ({ ...DEFAULT_DISPLAY, ...display }),
    identity,
    // Heartable parts (plans/61): the nearest entry that names them; not merged.
    parts: types.map((t) => entries[t]?.parts).find(Boolean) ?? null,
    chain: types,
    known: ld && subtype ? isKnown(subtype) : (mediaType in entries && !entries[mediaType].abstract) || wildcard(mediaType) !== null,
  };
}

/** One JSON-LD value as text: a string, a number, a named thing, or the first few of a list. */
function asText(v) {
  if (v == null || v === "") return null;
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).slice(0, 3).join(", ") || null;
  if (typeof v === "object") return asText(v.name ?? v.price ?? v["@id"] ?? null);
  return String(v);
}

/**
 * The words that stand for a thing wherever it is listed (plans/20): its
 * name, a subtitle from the type's card fields ("Guy Gavriel Kay · 1990"),
 * and its description. Lists, cards, the card renderer, and OpenGraph tags
 * all read it, so a type's fields show the same way everywhere.
 * @param {{ media_type: string; subtype?: string | null; title?: string | null; body?: string | null }} entity
 * @returns {{ title: string | null; subtitle: string | null; description: string | null }}
 */
export function describe(entity) {
  let data = null;
  if (entity.body && /json/i.test(entity.media_type)) {
    try {
      const parsed = JSON.parse(entity.body);
      data = Array.isArray(parsed) ? parsed[0] : parsed;
    } catch {
      data = null;
    }
  }
  const ldType = data && (Array.isArray(data["@type"]) ? data["@type"][0] : data["@type"]);
  const r = resolve({ media_type: entity.media_type, subtype: entity.subtype ?? ldType ?? null });
  const title = entity.title ?? (data ? asText(data.name ?? data.headline) : null);
  const subtitle = data
    ? r.card
        .map((f) => asText(data[f]))
        .filter(Boolean)
        // Dates read as their year.
        .map((t) => (/^\d{4}-\d{2}-\d{2}/.test(/** @type {string} */ (t)) ? /** @type {string} */ (t).slice(0, 4) : t))
        .join(" · ") || null
    : null;
  const description = data && typeof data.description === "string" ? data.description.trim() || null : null;
  return { title, subtitle: /** @type {string | null} */ (subtitle), description };
}

/**
 * Every mark filled: the type's words, the root's where the type says
 * nothing, and the derived phrases. `again` is how want reads once done is
 * on too ("Want to go again").
 * @param {Record<string, import("./index.d.ts").MarkWords | null>} found
 * @returns {import("./index.d.ts").Marks}
 */
function resolveMarks(found) {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const k of MARK_KINDS) {
    const w = k in found ? found[k] : ROOT_MARKS[k];
    out[k] = w ? { label: w.label, verb: w.verb ?? w.label.toLowerCase(), ...(k === "want" ? { again: w.again ?? `${w.label} again` } : {}) } : null;
  }
  return /** @type {import("./index.d.ts").Marks} */ (out);
}

/** The old status words a type's marks stand for: been for done, own, want, and recommend, which is now the like. */
function statusesOf(m) {
  return [m.done ? "been" : null, m.own ? "own" : null, m.want ? "want" : null, "recommend"].filter(Boolean);
}

/** The same kind of thing: one descends from the other, or they share a vocabulary key (notes and texts, every image). */
export function sameType(a, b) {
  if (!a || !b) return false;
  const ra = resolve(a);
  const rb = resolve(b);
  if (ra.media_type === LD_JSON && rb.media_type === LD_JSON && ra.subtype && rb.subtype && (isA(rb.subtype, ra.subtype) || isA(ra.subtype, rb.subtype))) return true;
  return ra.key === rb.key;
}

/**
 * Checks one alias against the identifiers a type may carry. A canonical
 * https URL is always allowed. Returns null when valid, else a message that
 * names what would have been.
 * @param {TypeRef} ref
 * @param {string} uri
 * @returns {string | null}
 */
export function checkAlias(ref, uri) {
  if (/^https?:\/\//i.test(uri)) return null;
  const m = /^([a-z][a-z0-9+.-]*):(.+)$/i.exec(uri.trim());
  const r = resolve(ref);
  const allowed = r.identity.map((i) => `${i.scheme}: (${i.label}, such as ${i.example})`).join("; ");
  const hint = allowed ? `A ${r.label.toLowerCase()} may carry ${allowed}, or a canonical https URL.` : `A ${r.label.toLowerCase()} carries only canonical https URLs as aliases.`;
  if (!m) return `"${uri}" is not an alias. ${hint}`;
  const scheme = m[1].toLowerCase();
  const value = m[2].trim();
  const id = r.identity.find((i) => i.scheme === scheme);
  if (!id) return `"${scheme}:" is not an identifier for a ${r.label.toLowerCase()}. ${hint}`;
  if (id.pattern && !new RegExp(id.pattern).test(value)) return `"${uri}" does not look like a ${id.label} (such as ${id.example}).`;
  return null;
}

/** Every entry resolved, for the types resource and the docs. Media-type entries come after the JSON-LD ones. */
export function listTypes() {
  return Object.keys(entries)
    .filter((k) => !k.includes("/") && !entries[k].abstract)
    .map((k) => resolve({ media_type: LD_JSON, subtype: k }))
    .concat(Object.keys(entries).filter((k) => k.includes("/")).map((k) => resolve({ media_type: k, subtype: null })));
}

/** The reads a type made from things may ask the platform to run first (plans/58, decision 5). */
export const FROM_READS = /** @type {const} */ (["credits"]);

/**
 * The types a thing of this type can make (plans/58, decision 5): every
 * JSON-LD entry whose `from.classes` the type reaches by `isA`, with the
 * reads to run first. A film offers every type made from Movie or from
 * CreativeWork; nothing is offered for an abstract maker.
 * @param {string | null | undefined} type
 * @returns {{ type: string; label: string; with: string[] }[]}
 */
export function madeFrom(type) {
  if (!type) return [];
  return Object.entries(entries)
    .filter(([k, e]) => !k.includes("/") && !e.abstract && e.from?.classes?.some((c) => isA(type, c)))
    .map(([k, e]) => ({ type: k, label: resolve({ media_type: LD_JSON, subtype: k }).label, with: [...(e.from?.with ?? [])] }));
}

/**
 * The catalog's Wikidata classes (plans/58, decision 3): each Q id with the
 * type that lists it, nearest types first, so a resolver that finds several
 * keeps the most specific.
 * @returns {{ q: string; type: string; depth: number }[]}
 */
export function wikidataClasses() {
  return Object.entries(entries)
    .flatMap(([k, e]) => (e.wikidata ?? []).map((q) => ({ q, type: k, depth: chain(k).length })))
    .sort((a, b) => b.depth - a.depth);
}

/** Problems in the catalog: a parent that is not known, a cycle, an identity without a scheme. Empty when sound. */
export function validate() {
  const problems = [];
  for (const [t, e] of Object.entries(entries)) {
    if (t.includes("/")) {
      if (e.parent) problems.push(`${t}: a media type has no parent`);
      if (e.from || e.wikidata) problems.push(`${t}: from and wikidata are for JSON-LD types`);
      continue;
    }
    for (const q of e.wikidata ?? []) if (!/^Q\d+$/.test(q)) problems.push(`${t}: wikidata class "${q}" is not a Q id`);
    if (e.from !== undefined) {
      const f = e.from;
      const keys = f && typeof f === "object" ? Object.keys(f).sort().join(",") : "";
      if (keys !== "classes,with" || !Array.isArray(f.classes) || !Array.isArray(f.with)) problems.push(`${t}: from must be { classes: string[], with: string[] }`);
      else {
        if (f.classes.length === 0) problems.push(`${t}: from.classes is empty`);
        for (const c of f.classes) if (typeof c !== "string" || (!entries[c] && !parents[c])) problems.push(`${t}: from class ${c} is unknown`);
        for (const w of f.with) if (!FROM_READS.includes(w)) problems.push(`${t}: from.with names ${w}; the reads are ${FROM_READS.join(", ")}`);
      }
    }
    if (e.parts !== undefined) {
      const ps = e.parts;
      if (!ps || typeof ps.path !== "string" || !Array.isArray(ps.key) || ps.key.length === 0 || ps.key.some((k) => typeof k !== "string")) problems.push(`${t}: parts must be { path: string, key: string[], needs?: string[] }`);
      else if (e.shape && !e.shape.properties.includes(ps.path)) problems.push(`${t}: parts.path ${ps.path} is not in its shape`);
    }
    const p = e.parent ?? parents[t];
    if (t !== "Thing" && !p) problems.push(`${t}: no parent`);
    if (p && !entries[p] && !parents[p]) problems.push(`${t}: parent ${p} is unknown`);
    const c = chain(t);
    if (c[c.length - 1] !== "Thing") problems.push(`${t}: chain does not reach Thing (${c.join(" > ")})`);
    for (const id of e.identity ?? []) {
      if (!id.scheme || !/^[a-z][a-z0-9-]*$/.test(id.scheme)) problems.push(`${t}: identity scheme "${id.scheme}" is not lowercase`);
      if (id.pattern && id.example && !new RegExp(id.pattern).test(id.example.slice(id.scheme.length + 1))) problems.push(`${t}: example ${id.example} fails its own pattern`);
    }
  }
  for (const [t, p] of Object.entries(parents)) {
    if (!entries[p] && !parents[p] && p !== "Thing") problems.push(`parents: ${t} names unknown ${p}`);
    const c = chain(t);
    if (c[c.length - 1] !== "Thing") problems.push(`parents: ${t} does not reach Thing`);
  }
  return problems;
}
