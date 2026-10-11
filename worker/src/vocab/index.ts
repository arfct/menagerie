import registry from "@menagerie/renderers/renderers.json";
import { lookup, makers } from "@menagerie/renderers/registry";
import { catalogTypes, checkBody, typeSchema, type Problem } from "@menagerie/spec/catalog/schema";
import { term } from "@menagerie/spec/vocab";

// The vocabulary as the product answers it (plans/43): types by either
// name, with what to write decided by what the renderers draw today, and
// write problems reported against a type's schema.

const LD_JSON = "application/ld+json";

/**
 * Whether the product draws a media type and subtype as that type now. An
 * Artifact class needs a renderer of its own (the generic JSON-LD card does
 * not draw a palette); a schema.org class is drawn by the generic card;
 * anything else needs more than the any-type fallback.
 */
export function drawable(mediaType: string, subtype: string | null): boolean {
  const matched = lookup(registry, mediaType, subtype ?? undefined).matched;
  if (subtype && term(subtype)?.source === "artifact") return matched === `${mediaType};${subtype}`;
  return matched !== "*/*";
}

const MAKERS = new Set(makers(registry).map((m) => (m.subtype ? `${m.media_type};${m.subtype}` : m.media_type)));

/** Every type once, for GET /types and list_types. */
export function typesForAgents() {
  return catalogTypes({ drawable }).map((t) => ({
    ...t,
    makeable: t.write ? MAKERS.has(t.write.subtype ? `${t.write.media_type};${t.write.subtype}` : t.write.media_type) : false,
  }));
}

/** One type's schema by any of its names, for GET /types/{type} and get_type_schema. */
export function schemaFor(name: string) {
  return typeSchema(name, { drawable });
}

/**
 * Where a JSON-LD body misses its type's schema. The subtype names the type,
 * else the body's own `@type`; anything that is not JSON-LD, or does not
 * parse, has none (a body that does not parse is refused before this).
 */
export function bodyProblems(mediaType: string, subtype: string | null | undefined, body: string | undefined): Problem[] {
  if (!body || mediaType.split(";")[0]!.trim().toLowerCase() !== LD_JSON) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return [];
  }
  const node = (Array.isArray(parsed) ? parsed[0] : parsed) as { "@type"?: unknown } | null;
  const declared = Array.isArray(node?.["@type"]) ? node["@type"][0] : node?.["@type"];
  const name = subtype ?? (typeof declared === "string" ? declared : null);
  return name ? checkBody(name, parsed) : [];
}
