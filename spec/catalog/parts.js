// Parts of a thing a person can heart (plans/61, decision 3): the catalog
// entry names the array in the body that holds them and the fields that
// make a part's key. The key is a hash of those values, so reordering parts
// or editing another keeps a heart, and changing a key field ends it. A
// field holding a thing (a Person) gives its sameAs, or its name when it has
// none. A part missing a field in `needs` is no part (a role with no recast
// actor is not a casting). No imports: the renderers bundle this.

/** @param {unknown} v */
function first(v) {
  return Array.isArray(v) ? v[0] : v;
}

/** A key field's value as text: a string as given, a thing by its sameAs or name. */
export function partValue(v) {
  const x = first(v);
  if (x == null) return "";
  if (typeof x === "object") {
    const o = /** @type {Record<string, unknown>} */ (x);
    const same = first(o.sameAs);
    if (typeof same === "string" && same.trim()) return same.trim();
    if (o["@value"] != null) return String(o["@value"]).trim();
    const name = first(o.name);
    return typeof name === "string" ? name.trim() : "";
  }
  return String(x).trim();
}

/** FNV-1a over the UTF-16 units, from `seed`, as 8 hex digits. */
function fnv(text, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** The key for a part from its key fields' values, in order: 16 hex digits. */
export function partKey(values) {
  const text = values.map((v) => String(v ?? "")).join("\u241f");
  return fnv(text, 0x811c9dc5) + fnv(text, 0x050c5d1f);
}

/** @param {unknown} body */
function parse(body) {
  if (body && typeof body === "object") return /** @type {Record<string, unknown>} */ (body);
  if (typeof body !== "string" || !body.trim()) return null;
  try {
    const v = JSON.parse(body);
    const node = Array.isArray(v) ? v[0] : v;
    return node && typeof node === "object" ? node : null;
  } catch {
    return null;
  }
}

/**
 * The parts of a body, in body order: each `{ key, index }`, where index is
 * the part's place in the array. A part named twice (the same character and
 * actor) is one part, at its first place.
 * @param {{ path: string, key: string[], needs?: string[] } | null | undefined} spec
 * @param {unknown} body
 * @returns {{ key: string, index: number }[]}
 */
export function partsOf(spec, body) {
  if (!spec) return [];
  const b = parse(body);
  if (!b) return [];
  const raw = b[spec.path];
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray(/** @type {any} */ (raw)["@list"]) ? /** @type {any} */ (raw)["@list"] : raw ? [raw] : [];
  const out = [];
  const seen = new Set();
  list.forEach((part, index) => {
    if (!part || typeof part !== "object") return;
    if ((spec.needs ?? []).some((f) => !partValue(part[f]))) return;
    const key = partKey(spec.key.map((f) => partValue(part[f])));
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ key, index });
  });
  return out;
}
