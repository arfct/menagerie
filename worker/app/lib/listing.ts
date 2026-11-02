import { markWord, typeLabel, type Item, type Entity, type TypeRef } from "./types";

// Plan 35: a list whose things all share one type says it once, in its
// header; its rows leave the type out. A mixed list names it on every row.

/**
 * The one type every thing in a list shares, or null when the list is mixed
 * or empty. "One type" means one label (the word a row would show): a Places
 * collection holding only restaurants is a single-type list of restaurants.
 */
export function sharedType(things: readonly Pick<Entity, "media_type" | "subtype">[]): TypeRef | null {
  const first = things[0];
  if (!first) return null;
  const label = typeLabel(first);
  return things.every((t) => typeLabel(t) === label) ? { media_type: first.media_type, subtype: first.subtype ?? null } : null;
}

/** The label line above an item's title, set as type: type (unless the list says it once), status, score, and how many comments it has (plans/22). */
export function typeLine(item: Item, showType = true): string {
  const n = item.comment_count ?? 0;
  return [showType ? typeLabel(item.entity) : null, markWord(item.entity, item.marks), typeof item.score === "number" ? `${item.score.toFixed(1)}${(item.ranked_by ?? 0) > 1 ? ` from ${item.ranked_by} people` : ""}` : null, n > 0 ? `${n} ${n === 1 ? "comment" : "comments"}` : null].filter(Boolean).join(" · ");
}
