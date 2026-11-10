// Types joined to the vocabulary (plans/43): one name space for classes and
// media types, the schema of a type as an agent reads it before writing,
// and the check a body is held to. The catalog says how a type shows and is
// identified; the vocabulary says what its terms mean; this module answers
// with both.
import { LD_JSON, chain, entries, listTypes, resolve } from "./index.js";
import * as vocab from "../vocab/index.js";

/** @typedef {import("./schema.d.ts").FoundType} FoundType */
/** @typedef {import("./schema.d.ts").TypeSchema} TypeSchema */
/** @typedef {import("./schema.d.ts").PropertySchema} PropertySchema */
/** @typedef {import("./schema.d.ts").Problem} Problem */
/** @typedef {import("./schema.d.ts").CatalogTypeSummary} CatalogTypeSummary */

export const JSON_SCHEMA_DIALECT = "https://json-schema.org/draft/2020-12/schema";
/** Properties every JSON-LD type is read for when its entry names no shape of its own. */
const COMMON = ["name", "description", "image", "url"];

/** A media type without parameters, lowercased. */
const bare = (mt) => String(mt || "").split(";")[0].trim().toLowerCase();

/** A catalog entry's class name for a vocabulary id: the bare name, which is how the catalog keys JSON-LD types. */
const entryName = (id) => id.replace(/^[a-z]+:/, "");

/** Whether things of a class are written as JSON-LD: the catalog has an entry for it, or it is a schema.org class with no media type of its own. */
function writesAsJsonLd(id) {
  const t = vocab.term(id);
  if (!t || t.kind !== "class") return false;
  const name = entryName(id);
  if (entries[name] && !entries[name].abstract) return true;
  return t.source === "schema.org" && t.mediaTypes.length === 0 && !vocab.isDataType(id) && !vocab.isEnumeration(id);
}

/**
 * Finds a type by any of its names: a class (`Recipe`, `artifact:Palette`,
 * `https://schema.org/Book`), a media type (`text/markdown`, `image/png`),
 * a JSON-LD media type with its subtype (`application/ld+json;Palette`), or
 * a former media type (`text/vnd.menagerie.colors`). Null when no type has
 * the name. `drawable`, when given, says whether the product draws a media
 * type and subtype as the type today; what to write is the first form it
 * draws, so a class whose move to JSON-LD has not shipped is written in the
 * form it is drawn in until it has.
 * @param {string} name
 * @param {import("./schema.d.ts").Options} [options]
 * @returns {FoundType | null}
 */
export function findType(name, options = {}) {
  const raw = String(name || "").trim();
  if (!raw) return null;
  let id = null;
  /** @type {string | null} */
  let asked = null;
  if (/^[a-z]+\/[^\s]+$/i.test(raw) && !/^https?:/i.test(raw)) {
    const [mt, ...rest] = raw.split(";");
    const media = bare(mt);
    const sub = rest.join(";").trim().replace(/^(subtype|type)=/i, "").replace(/^"|"$/g, "") || null;
    if (media === LD_JSON) {
      if (!sub) return null;
      id = vocab.idOf(sub);
      if (!id) return null;
    } else {
      id = vocab.classForMediaType(media);
      asked = media;
      // A media type the catalog draws but the vocabulary has not placed is still a type, with no class.
      if (!id && !(media in entries) && !entries[`${media.split("/")[0]}/*`]) return null;
    }
  } else {
    id = vocab.idOf(raw);
    if (!id || vocab.term(id)?.kind !== "class") return null;
  }
  const t = id ? vocab.term(id) : null;
  const ld = id ? writesAsJsonLd(id) : false;
  const media = t ? [...(ld ? [LD_JSON] : []), ...t.mediaTypes] : asked ? [asked] : [];
  return {
    class: id,
    name: id ? entryName(id) : /** @type {string} */ (asked),
    write: writeFor(id, ld, asked, options.drawable),
    media_types: [...new Set(media)],
    former_media_types: t?.formerMediaTypes ?? [],
  };
}

/**
 * What to write for a type, in order of preference: JSON-LD with the class
 * as subtype where the class is written as JSON-LD; the media type asked
 * for, unless it is a former one; the class's media types; its former ones.
 * The first the product draws wins; with no `drawable`, the first.
 * @param {string | null} id
 * @param {boolean} ld
 * @param {string | null} asked
 * @param {((mediaType: string, subtype: string | null) => boolean) | undefined} drawable
 */
function writeFor(id, ld, asked, drawable) {
  const t = id ? vocab.term(id) : null;
  /** @type {{ media_type: string; subtype: string | null }[]} */
  const candidates = [];
  if (ld && id) candidates.push({ media_type: LD_JSON, subtype: entryName(id) });
  if (asked && !vocab.isFormerMediaType(asked)) candidates.push({ media_type: asked, subtype: null });
  for (const m of [...(t?.mediaTypes ?? []), ...(t?.formerMediaTypes ?? [])]) if (!m.endsWith("/*") && !candidates.some((c) => c.media_type === m)) candidates.push({ media_type: m, subtype: null });
  if (asked && !candidates.length) candidates.push({ media_type: asked, subtype: null });
  return (drawable && candidates.find((c) => drawable(c.media_type, c.subtype))) || candidates[0] || null;
}

/** The catalog entry that shapes a class: its own, or the nearest above it with a shape. */
function shapeEntry(name) {
  for (const t of chain(name)) if (entries[t]?.shape) return { name: t, entry: entries[t] };
  return null;
}

/** The names a value of `@type` may take for a class: its name, prefixed name, and IRI. */
function typeNames(id) {
  const t = /** @type {import("../vocab/index.d.ts").Term} */ (vocab.term(id));
  return [t.name, t.id, t.url];
}

/**
 * The JSON Schema for a property's values, from its range: data types as
 * JSON types, enumerations as their members' names, shaped classes by
 * reference, any other class as a name or a node.
 * @param {string[]} range
 * @param {Set<string>} defs classes referenced, filled as found
 */
function rangeSchema(range, defs) {
  /** @type {Record<string, unknown>[]} */
  const options = [];
  const push = (s) => {
    const key = JSON.stringify(s);
    if (!options.some((o) => JSON.stringify(o) === key)) options.push(s);
  };
  for (const r of range) {
    const id = vocab.idOf(r) ?? r;
    if (id === "schema:Integer") push({ type: "integer" });
    else if (["schema:Number", "schema:Float"].includes(id)) push({ type: "number" });
    else if (id === "schema:Boolean") push({ type: "boolean" });
    else if (id === "schema:URL") push({ type: "string", format: "uri" });
    else if (id === "schema:Date") push({ type: "string", format: "date" });
    else if (id === "schema:DateTime") push({ type: "string", format: "date-time" });
    else if (vocab.isDataType(id) || vocab.isSubclass(id, "schema:Quantity")) push({ type: "string" });
    else if (vocab.isEnumeration(id)) push({ type: "string", enum: vocab.membersOf(id).flatMap((m) => [m.name, m.id, m.url]) });
    else if (shapeEntry(entryName(id))?.name === entryName(id)) {
      defs.add(id);
      push({ $ref: `#/$defs/${entryName(id)}` });
    } else push({ type: ["string", "object"] });
  }
  if (options.length === 0) return {};
  return options.length === 1 ? options[0] : { anyOf: options };
}

/** One property as an agent reads it. */
function propertySchema(name, shape, card, defs) {
  const t = vocab.term(name);
  const values = t ? rangeSchema(t.range, defs) : {};
  const one = t?.ordered ? { type: "array", items: values } : { anyOf: [values, { type: "array", items: values }] };
  /** @type {PropertySchema} */
  const p = {
    name,
    id: t?.id ?? null,
    label: t?.label ?? name,
    // What the property means in this type, where the catalog says, before the vocabulary's general comment.
    comment: shape?.notes?.[name] ?? t?.comment ?? "",
    range: t?.range.map((r) => r.replace(/^schema:/, "")) ?? [],
    members: t && t.range.length && t.range.every((r) => vocab.isEnumeration(r)) ? t.range.flatMap((r) => vocab.membersOf(r).map((m) => m.name)) : [],
    source: t?.source ?? "schema.org",
    url: t?.url ?? null,
    required: shape?.required?.includes(name) ?? false,
    recommended: card.includes(name),
    ordered: t?.ordered ?? false,
  };
  return { p, json: { description: p.comment || undefined, ...one } };
}

/** The JSON Schema object for a class and the classes it references; only a top-level node must say its `@type`. */
function objectSchema(id, defs, top = true) {
  const name = entryName(id);
  const shaped = shapeEntry(name);
  const shape = shaped?.entry.shape;
  const card = resolve({ media_type: LD_JSON, subtype: name }).card;
  const names = shape?.properties ?? [...new Set([...COMMON, ...card])];
  /** @type {Record<string, unknown>} */
  const properties = {
    "@context": { description: `The JSON-LD context: ${vocab.CONTEXT_URL}, or schema.org for schema.org's own types.` },
    "@type": shape ? { anyOf: [{ enum: typeNames(id) }, { type: "array", contains: { enum: typeNames(id) } }] } : { anyOf: [{ type: "string" }, { type: "array", items: { type: "string" } }] },
  };
  /** @type {PropertySchema[]} */
  const props = [];
  for (const n of names) {
    const { p, json } = propertySchema(n, shape, card, defs);
    props.push(p);
    properties[n] = json;
  }
  return {
    props,
    shaped: Boolean(shape),
    schema: { type: "object", properties, required: shape ? [...(top ? ["@type"] : []), ...(shape.required ?? [])] : [], additionalProperties: true },
  };
}

/**
 * Everything an agent needs to write a thing of a type, by any of the type's
 * names. Null when no type has the name.
 * @param {string} name
 * @param {import("./schema.d.ts").Options} [options]
 * @returns {TypeSchema | null}
 */
export function typeSchema(name, options = {}) {
  const found = findType(name, options);
  if (!found) return null;
  const id = found.class;
  const t = id ? vocab.term(id) : null;
  const ld = found.write?.media_type === LD_JSON;
  const resolved = resolve(found.write ?? { media_type: found.media_types[0] ?? "", subtype: null });
  /** @type {TypeSchema} */
  const out = {
    class: id,
    name: found.name,
    label: resolved.label,
    comment: t?.comment ?? resolved.about ?? "",
    source: t?.source ?? null,
    schema_url: t?.url ?? null,
    write: found.write,
    media_types: found.media_types,
    former_media_types: found.former_media_types,
    chain: id ? vocab.classChain(id).map(entryName) : [],
    identity: resolved.identity,
    card: resolved.card,
    shaped: false,
    properties: [],
    json_schema: null,
    example: null,
    context: ld ? vocab.CONTEXT_URL : null,
    note: null,
  };
  if (id && !ld && found.media_types.includes(LD_JSON)) {
    out.note = `${found.name} is moving to JSON-LD (${t?.url}); until it has, write ${found.write?.media_type ?? "its media type"}, the form the product draws now.`;
  }
  if (!ld || !id) return out;
  const defs = new Set();
  const top = objectSchema(id, defs);
  /** @type {Record<string, unknown>} */
  const $defs = {};
  for (const done = new Set(); [...defs].some((d) => !done.has(d)); ) {
    for (const d of [...defs]) {
      if (done.has(d)) continue;
      done.add(d);
      $defs[entryName(d)] = objectSchema(d, defs, false).schema;
    }
  }
  out.shaped = top.shaped;
  out.properties = top.props;
  out.json_schema = {
    $schema: JSON_SCHEMA_DIALECT,
    $id: `${t?.url}.schema.json`,
    title: resolved.label,
    description: t?.comment || undefined,
    ...top.schema,
    ...(Object.keys($defs).length ? { $defs } : {}),
  };
  out.example = shapeEntry(found.name)?.name === found.name ? (entries[found.name]?.example ?? null) : null;
  return out;
}

/** A one-line outline of a type's shape: `name, colors[]: {colorValue, name}`. Optional properties end in `?`. */
export function shapeLine(name) {
  const s = typeSchema(name, { drawable: () => false });
  if (!s?.shaped) return null;
  const nested = (p) => {
    const id = vocab.term(p.name)?.range.find((r) => shapeEntry(entryName(r))?.name === entryName(r));
    if (!id) return "";
    const props = /** @type {string[]} */ (entries[entryName(id)]?.shape?.properties ?? []);
    return `: {${props.join(", ")}}`;
  };
  return s.properties.map((p) => `${p.name}${p.ordered ? "[]" : ""}${p.required ? "" : "?"}${nested(p)}`).join(", ");
}

// --- Checking a body against its schema --------------------------------------

/** A short description of a value, for a problem's `found`. */
function seen(v) {
  if (v === null) return "null";
  if (Array.isArray(v)) return `a list of ${v.length}`;
  if (typeof v === "object") return "an object";
  if (typeof v === "string") return `"${v.length > 40 ? `${v.slice(0, 40)}…` : v}"`;
  return `${typeof v} ${String(v)}`;
}

/** What a schema expects, in words. */
function expected(s, root) {
  if (!s || typeof s !== "object") return "anything";
  if (s.$ref) return `a ${String(s.$ref).split("/").pop()} object`;
  if (s.enum) {
    const names = s.enum.filter((e) => !String(e).includes(":"));
    return names.length === 1 ? String(names[0]) : `one of ${names.join(", ")}`;
  }
  // One value or a list of them reads as the value: JSON-LD takes either.
  if (s.anyOf?.length === 2 && s.anyOf[1].type === "array" && JSON.stringify(s.anyOf[1].items) === JSON.stringify(s.anyOf[0])) return expected(s.anyOf[0], root);
  if (s.anyOf) return [...new Set(s.anyOf.map((x) => expected(x, root)))].join(" or ");
  if (s.type === "array") return s.items?.$ref ? `a list of ${String(s.items.$ref).split("/").pop()} objects` : `a list of ${expected(s.items, root)}`;
  if (Array.isArray(s.type)) return s.type.join(" or ");
  if (s.format) return `${s.type} (${s.format})`;
  return s.type ?? "anything";
}

/** Whether a value fits a schema of the subset this module writes; problems go into `out`. */
function fits(value, s, path, root, out) {
  if (!s || typeof s !== "object" || Object.keys(s).length === 0) return true;
  if (s.$ref) return fits(value, root.$defs?.[String(s.$ref).split("/").pop()], path, root, out);
  if (s.anyOf) {
    for (const option of s.anyOf) if (fits(value, option, path, root, [])) return true;
    // Report through the option that came closest: the one whose type matched.
    const near = s.anyOf.find((o) => o.$ref ? value && typeof value === "object" && !Array.isArray(value) : o.type === "array" ? Array.isArray(value) : typeMatches(value, o.type));
    if (near) return fits(value, near, path, root, out);
    out.push({ path, expected: expected(s, root), found: seen(value) });
    return false;
  }
  if (s.type && !typeMatches(value, s.type)) {
    out.push({ path, expected: expected(s, root), found: seen(value) });
    return false;
  }
  if (s.enum && !s.enum.includes(value)) {
    out.push({ path, expected: expected(s, root), found: seen(value) });
    return false;
  }
  let ok = true;
  if (Array.isArray(value)) {
    if (s.items) value.forEach((v, i) => (ok = fits(v, s.items, `${path}/${i}`, root, out) && ok));
    if (s.contains && !value.some((v) => fits(v, s.contains, path, root, []))) {
      out.push({ path, expected: `a list including ${expected(s.contains, root)}`, found: seen(value) });
      ok = false;
    }
  } else if (value && typeof value === "object") {
    for (const r of s.required ?? []) {
      if (!(r in value) || value[r] === null || value[r] === "") {
        out.push({ path: `${path}/${r}`, expected: expected(s.properties?.[r], root), found: "nothing" });
        ok = false;
      }
    }
    for (const [k, v] of Object.entries(value)) if (s.properties?.[k]) ok = fits(v, s.properties[k], `${path}/${k}`, root, out) && ok;
  }
  return ok;
}

function typeMatches(value, type) {
  if (type === undefined) return true;
  if (Array.isArray(type)) return type.some((t) => typeMatches(value, t));
  switch (type) {
    case "string":
      return typeof value === "string";
    case "integer":
      return Number.isInteger(value);
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "boolean":
      return typeof value === "boolean";
    case "array":
      return Array.isArray(value);
    case "object":
      return value !== null && typeof value === "object" && !Array.isArray(value);
    default:
      return true;
  }
}

/**
 * Where a JSON-LD body misses its type's schema (plans/43). Only types with
 * an Artifact shape are checked; a schema.org type's body is taken as it is.
 * Each problem names the path (JSON Pointer), what was expected, what was
 * found, and where the type is described. Empty when the body fits, or when
 * the type has no shape.
 * @param {string} name the type, by any of its names
 * @param {unknown} body the parsed body
 * @returns {Problem[]}
 */
export function checkBody(name, body) {
  const s = typeSchema(name, { drawable: () => false });
  if (!s?.shaped || !s.json_schema) return [];
  const node = Array.isArray(body) ? body[0] : body;
  /** @type {{ path: string; expected: string; found: string }[]} */
  const out = [];
  if (!node || typeof node !== "object" || Array.isArray(node)) out.push({ path: "", expected: `a ${s.name} object`, found: seen(node) });
  else fits(node, s.json_schema, "", s.json_schema, out);
  return out.map((p) => ({ ...p, type: s.name, schema_url: s.schema_url, message: `${p.path || "the body"}: expected ${p.expected}, found ${p.found}.` }));
}

// --- The catalog as agents list it -------------------------------------------

/**
 * Every type once, with both of its names (plans/43): the catalog's types,
 * each with its class, what to write, the media types it is stored as, its
 * schema page, and a one-line shape. A media-type entry whose class has a
 * JSON-LD entry of its own folds into that entry (vCard into Contact,
 * GPX into Route).
 * @param {import("./schema.d.ts").Options} [options]
 * @returns {CatalogTypeSummary[]}
 */
export function catalogTypes(options = {}) {
  const all = listTypes();
  const ldNames = new Set(all.filter((t) => t.media_type === LD_JSON).map((t) => t.subtype));
  /** @type {CatalogTypeSummary[]} */
  const out = [];
  for (const t of all) {
    const ld = t.media_type === LD_JSON;
    const id = ld ? vocab.idOf(/** @type {string} */ (t.subtype)) : vocab.classForMediaType(t.media_type);
    if (!ld && id && ldNames.has(entryName(id)) && writesAsJsonLd(id)) continue;
    const found = findType(ld ? `${LD_JSON};${t.subtype}` : t.media_type, options);
    out.push({
      ...t,
      class: id,
      schema_url: id ? (vocab.term(id)?.url ?? null) : null,
      write: found?.write ?? null,
      media_types: found?.media_types ?? [t.media_type],
      former_media_types: found?.former_media_types ?? [],
      shape: ld ? shapeLine(/** @type {string} */ (t.subtype)) : null,
    });
  }
  return out;
}

/**
 * Problems between the catalog and the vocabulary. Empty when they agree:
 * every Artifact class with a catalog entry has the vocabulary's parent,
 * every shaped property is a term, every example fits its own schema, and
 * every media type the catalog draws has a class.
 * @returns {string[]}
 */
export function validateAgainstVocabulary() {
  const problems = [];
  for (const [name, e] of Object.entries(entries)) {
    if (name.includes("/")) {
      if (!vocab.classForMediaType(name)) problems.push(`${name}: no class in the vocabulary names this media type`);
      continue;
    }
    const t = vocab.term(name);
    if (!t) {
      problems.push(`${name}: not a term in the vocabulary`);
      continue;
    }
    if (t.source === "artifact" && e.parent && !t.parents.map(entryName).includes(e.parent)) problems.push(`${name}: the catalog's parent ${e.parent} is not the vocabulary's (${t.parents.join(", ")})`);
    for (const p of e.shape?.properties ?? []) if (!vocab.term(p) || vocab.term(p)?.kind !== "property") problems.push(`${name}: shape names ${p}, which is not a property in the vocabulary`);
    for (const r of e.shape?.required ?? []) if (!e.shape?.properties.includes(r)) problems.push(`${name}: requires ${r} but does not list it`);
    for (const n of Object.keys(e.shape?.notes ?? {})) if (!e.shape?.properties.includes(n)) problems.push(`${name}: has a note on ${n} but does not list it`);
    for (const c of e.card ?? []) if (!vocab.term(c)) problems.push(`${name}: card field ${c} is not a term`);
    if (e.shape && !e.example) problems.push(`${name}: shaped but has no example`);
    if (e.example) for (const p of checkBody(name, e.example)) problems.push(`${name}: its example misses the schema at ${p.message}`);
  }
  return problems;
}
