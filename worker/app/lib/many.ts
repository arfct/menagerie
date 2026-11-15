import type { Entry } from "@menagerie/renderers/registry";
import { entryFor } from "../components/Renderer";
import type { Entity } from "./types";

/** A declared type (plans/15): the collection's or a section's `item_type` and `item_subtype`. */
export type Declared = { item_type?: string | null; item_subtype?: string | null };

/**
 * The renderer that shows every item at once (plans/13): a map for places, a
 * wall for palettes. It is the declared type's when there is one (plans/42),
 * so an empty Places collection opens on a map, else the one type every item
 * with bytes shares; either way only a page renderer with a many mode, and
 * only when every item with bytes draws with it. Asked of the whole page and
 * of each section on its own (plans/30), which is what puts a map section
 * beside a recipe section.
 */
export function manyEntryFor(items: { entity: Pick<Entity, "media_type" | "subtype" | "body"> }[], declared?: Declared | null): Entry | null {
  const withBytes = items.filter((i) => i.entity.body);
  const entry = declared?.item_type ? entryFor({ media_type: declared.item_type, subtype: declared.item_subtype ?? null }) : withBytes[0] ? entryFor(withBytes[0].entity) : null;
  if (!entry || !entry.modes.includes("many") || entry.trust !== "page") return null;
  return withBytes.every((i) => entryFor(i.entity).script === entry.script) ? entry : null;
}
