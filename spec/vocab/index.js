// The vocabulary's reader (plans/43): Artifact's overlay on schema.org and
// the vendored slice of schema.org, read as one vocabulary. A term is found
// by its name ("Palette", "Recipe"), its prefixed name ("artifact:Palette",
// "schema:Recipe"), or its IRI; a type is found by its class or by a media
// type it is stored as. Plain ES module, read by the catalog, the Worker,
// and the agent-facing answers alike.
import overlay from "./types.json" with { type: "json" };
import schemaorg from "./schemaorg.json" with { type: "json" };
import wikidataTable from "./wikidata-classes.json" with { type: "json" };

/** @typedef {import("./index.d.ts").Term} Term */

export const SCHEMA = "https://schema.org/";
export const ARTIFACT = "https://types.artifact.com/";
export const CONTEXT_URL = `${ARTIFACT}context.jsonld`;
export const SCHEMAORG_VERSION = schemaorg.version;

const PREFIXES = /** @type {const} */ ([
  ["schema:", SCHEMA],
  ["artifact:", ARTIFACT],
]);

const ids = (v) => (v == null ? [] : [].concat(v).map((x) => (typeof x === "string" ? x : x["@id"])));
const list = (v) => (v == null ? [] : [].concat(v));
const typesOf = (n) => list(n["@type"]);

/** @type {Map<string, Term>} */
const terms = new Map();

function add(n, source) {
  const id = n["@id"];
  if (id === "artifact:") return;
  const prior = terms.get(id);
  const types = typesOf(n);
  const kind = types.includes("rdfs:Class") ? "class" : types.includes("rdf:Property") ? "property" : types.length ? "member" : prior?.kind ?? "class";
  /** @type {Term} */
  const t = prior ?? {
    id,
    name: id.replace(/^[a-z]+:/, ""),
    source,
    kind,
    label: "",
    comment: "",
    url: expand(id),
    parents: [],
    domain: [],
    range: [],
    memberOf: [],
    mediaTypes: [],
    formerMediaTypes: [],
    ordered: false,
  };
  // The overlay may state facts about a schema.org term (its media types); those add to the term rather than replace it.
  if (!prior || source === t.source) {
    if (n["rdfs:label"]) t.label = String(n["rdfs:label"]);
    if (n["rdfs:comment"] && (!prior || !t.comment)) t.comment = String(n["rdfs:comment"]);
    t.parents = prior?.parents.length ? t.parents : ids(n["rdfs:subClassOf"]);
    t.domain = prior?.domain.length ? t.domain : ids(n["schema:domainIncludes"]);
    t.range = prior?.range.length ? t.range : ids(n["schema:rangeIncludes"]);
    if (kind === "member") t.memberOf = types;
  }
  t.mediaTypes.push(...list(n["artifact:mediaType"]));
  t.formerMediaTypes.push(...list(n["artifact:formerMediaType"]));
  if (n["artifact:ordered"] === true) t.ordered = true;
  if (!t.label) t.label = t.name;
  terms.set(id, t);
}

for (const n of schemaorg["@graph"]) add(n, "schema.org");
for (const n of overlay["@graph"]) add(n, n["@id"].startsWith("artifact:") ? "artifact" : "schema.org");

/** A prefixed name as an IRI. */
export function expand(id) {
  for (const [p, iri] of PREFIXES) if (id.startsWith(p)) return iri + id.slice(p.length);
  return id;
}

/**
 * The prefixed id a name stands for, or null. A bare name is schema.org's
 * when schema.org has it, else Artifact's; the vocabulary's tests hold that
 * no bare name is both.
 * @param {string} name
 */
export function idOf(name) {
  if (!name) return null;
  const n = name.trim();
  for (const [p, iri] of PREFIXES) {
    if (n.startsWith(iri)) return idOf(p + n.slice(iri.length));
    if (n.startsWith(p)) return terms.has(n) ? n : null;
  }
  if (n.startsWith("http://schema.org/")) return idOf(`schema:${n.slice(18)}`);
  if (terms.has(`schema:${n}`)) return `schema:${n}`;
  if (terms.has(`artifact:${n}`)) return `artifact:${n}`;
  return null;
}

/** A term by any of its names, or null. */
export function term(name) {
  const id = idOf(name);
  return id ? /** @type {Term} */ (terms.get(id)) : null;
}

/** Every term, in the order read: schema.org's slice, then the overlay. */
export function allTerms() {
  return [...terms.values()];
}

/** Artifact's own terms. */
export function artifactTerms() {
  return [...terms.values()].filter((t) => t.source === "artifact");
}

/** The class and its ancestors along first parents, nearest first: `artifact:Palette, schema:CreativeWork, schema:Thing`. */
export function classChain(name) {
  const out = [];
  let id = idOf(name);
  while (id && !out.includes(id) && out.length < 32) {
    out.push(id);
    id = terms.get(id)?.parents[0] ?? null;
  }
  return out;
}

/** The class and every class above it, through every parent. */
export function ancestors(name) {
  const out = new Set();
  const visit = (id) => {
    if (!id || out.has(id)) return;
    out.add(id);
    for (const p of terms.get(id)?.parents ?? []) visit(p);
  };
  visit(idOf(name));
  return [...out];
}

/** Whether a class is, or descends from, another. */
export function isSubclass(name, ancestor) {
  const a = idOf(ancestor);
  return a !== null && ancestors(name).includes(a);
}

/** Whether a class is an enumeration (descends from schema:Enumeration). */
export function isEnumeration(name) {
  return isSubclass(name, "schema:Enumeration") && idOf(name) !== "schema:Enumeration";
}

/** The members of an enumeration, as terms. */
export function membersOf(name) {
  const id = idOf(name);
  return [...terms.values()].filter((t) => t.kind === "member" && t.memberOf.includes(/** @type {string} */ (id)));
}

/** Whether a class is one of schema.org's data types (Text, Number, Date, URL…). */
export function isDataType(name) {
  return isSubclass(name, "schema:DataType") || ["schema:Text", "schema:Number", "schema:Integer", "schema:Float", "schema:Boolean", "schema:Date", "schema:DateTime", "schema:Time", "schema:URL"].includes(/** @type {string} */ (idOf(name)));
}

/** The properties whose domain reaches the class, nearest class first. */
export function propertiesOf(name) {
  const chain = ancestors(name);
  const props = [...terms.values()].filter((t) => t.kind === "property" && t.domain.some((d) => chain.includes(d)));
  return props.sort((a, b) => Math.min(...a.domain.map((d) => chain.indexOf(d)).filter((i) => i >= 0)) - Math.min(...b.domain.map((d) => chain.indexOf(d)).filter((i) => i >= 0)));
}

/** A media type with no parameters, lowercased. */
function bare(mediaType) {
  return String(mediaType || "").split(";")[0].trim().toLowerCase();
}

/**
 * The class a media type is stored as: an exact media type first, then its
 * `major/*` wildcard, then a former media type. JSON-LD with a subtype is
 * the subtype's class. Null when no class names it.
 * @param {string} mediaType
 * @param {string | null} [subtype]
 */
export function classForMediaType(mediaType, subtype = null) {
  const mt = bare(mediaType);
  if (mt === "application/ld+json") return subtype ? idOf(subtype) : "schema:Thing";
  const wild = `${mt.split("/")[0]}/*`;
  for (const key of [mt, wild]) {
    for (const t of terms.values()) if (t.kind === "class" && t.mediaTypes.includes(key)) return t.id;
  }
  for (const key of [mt, wild]) {
    for (const t of terms.values()) if (t.kind === "class" && t.formerMediaTypes.includes(key)) return t.id;
  }
  return null;
}

/** Whether a media type is one a class was stored as before and is only read now. */
export function isFormerMediaType(mediaType) {
  const mt = bare(mediaType);
  const wild = `${mt.split("/")[0]}/*`;
  return [...terms.values()].some((t) => t.formerMediaTypes.includes(mt) || t.formerMediaTypes.includes(wild));
}

/** The JSON-LD context a body names (`@context`): schema.org as the default vocabulary, Artifact's terms by name. */
export function context() {
  /** @type {Record<string, unknown>} */
  const ctx = { "@vocab": SCHEMA, schema: SCHEMA, artifact: ARTIFACT };
  for (const t of artifactTerms()) {
    if (t.kind === "property") {
      const def = /** @type {Record<string, unknown>} */ ({ "@id": t.id });
      if (t.range.length && t.range.every((r) => isEnumeration(r))) def["@type"] = "@vocab";
      if (t.ordered) def["@container"] = "@list";
      ctx[t.name] = Object.keys(def).length === 1 ? t.id : def;
    } else {
      ctx[t.name] = t.id;
    }
  }
  return { "@context": ctx };
}

/**
 * Problems in the vocabulary. Empty when sound: every Artifact class reaches
 * a schema.org class and schema:Thing; every Artifact property's domain and
 * range resolve; no Artifact name is a schema.org name; every enumeration
 * has members; no media type belongs to two classes.
 * @returns {string[]}
 */
export function validate() {
  const problems = [];
  const schemaNames = new Set(/** @type {string[]} */ (schemaorg.names));
  for (const t of artifactTerms()) {
    if (schemaNames.has(t.name)) problems.push(`${t.id}: schema.org already has ${t.name}`);
    if (!t.comment) problems.push(`${t.id}: no comment`);
    if (t.kind === "class") {
      if (!t.parents.length) problems.push(`${t.id}: no parent class`);
      for (const p of t.parents) if (!terms.has(p)) problems.push(`${t.id}: parent ${p} is unknown`);
      if (!t.parents.some((p) => p.startsWith("schema:") || terms.get(p)?.parents.some((q) => q.startsWith("schema:")))) problems.push(`${t.id}: does not extend a schema.org class`);
      const chain = classChain(t.id);
      if (chain[chain.length - 1] !== "schema:Thing" && !ancestors(t.id).includes("schema:Thing")) problems.push(`${t.id}: does not reach schema:Thing (${chain.join(" > ")})`);
      if (isEnumeration(t.id) && membersOf(t.id).length === 0) problems.push(`${t.id}: an enumeration with no members`);
    }
    if (t.kind === "property") {
      if (!t.domain.length) problems.push(`${t.id}: no domain`);
      if (!t.range.length) problems.push(`${t.id}: no range`);
      for (const d of t.domain) if (!terms.has(d) && !d.startsWith("rdf")) problems.push(`${t.id}: domain ${d} is unknown`);
      for (const r of t.range) if (!terms.has(r)) problems.push(`${t.id}: range ${r} is unknown`);
    }
    if (t.kind === "member") for (const m of t.memberOf) if (!isEnumeration(m)) problems.push(`${t.id}: member of ${m}, which is not an enumeration`);
  }
  /** @type {Map<string, string>} */
  const owner = new Map();
  for (const t of terms.values()) {
    for (const mt of [...t.mediaTypes, ...t.formerMediaTypes]) {
      if (mt !== mt.toLowerCase() || mt.includes(";")) problems.push(`${t.id}: media type ${mt} is not bare and lowercase`);
      const prior = owner.get(mt);
      if (prior && prior !== t.id) problems.push(`media type ${mt} belongs to both ${prior} and ${t.id}`);
      owner.set(mt, t.id);
    }
  }
  return problems;
}

/**
 * The catalog type a Wikidata item is kept as, by the classes its `instance
 * of` (P31) names, in the item's order (plans/68, decision 4): film Q11424 is
 * Movie, human Q5 is Person. Null when no class is in the table; a caller
 * then asks the query service whether a class reaches one of the catalog's
 * own (`wikidataClasses`, plans/58).
 * @param {string[]} classes
 * @returns {string | null}
 */
export function wikidataType(classes) {
  for (const q of classes) {
    const hit = /** @type {Record<string, { type: string }>} */ (wikidataTable.classes)[q];
    if (hit) return hit.type;
  }
  return null;
}

/** The table itself: Wikidata class to catalog type and Wikidata's label for it. */
export function wikidataTypes() {
  return /** @type {Record<string, { type: string; label: string }>} */ (wikidataTable.classes);
}
