import { createContext, useContext } from "react";
import type { CollectionData } from "../../server/collections";
import type { CollectionSummary, Item } from "../../lib/types";

// What a collection page hands its child routes (plans/10, Structure): the
// open item and each mode read the list, the selection, and the way out.

export type View = "list" | "grid" | "many" | "ranked" | "stack";

export interface CollectionContext {
  data: CollectionData;
  items: Item[];
  view: View;
  selected: Set<string>;
  setSelected: (s: Set<string>) => void;
  collections: CollectionSummary[];
  close: () => void;
  /** Close with no transition back into the thumbnail: the open item was dragged away (ItemOverlay). */
  dismiss: () => void;
}

export const CollectionCtx = createContext<CollectionContext | null>(null);

export function useCollectionContext(): CollectionContext {
  const ctx = useContext(CollectionCtx);
  if (!ctx) throw new Error("A collection mode rendered outside its collection page");
  return ctx;
}

/** The query a collection page reads: the view, a tag, Saved's type chip, the edit flag, and a link token. */
export interface CollectionSearch {
  view?: string;
  tag?: string;
  type?: string;
  /** Saved's mark filter (plans/25): want, done, own, like. */
  mark?: string;
  edit?: string;
  /** A link key as shared, exchanged at once; `token` is the same key once exchanged (plans/68). */
  key?: string;
  token?: string;
  /** The items' order for this visit (position, added, updated, name); the collection's default when absent. */
  sort?: string;
  /** The open item's tab (plans/67): links, or details when absent. */
  tab?: string;
  /** The collection's comment thread is open (plans/67). */
  comments?: string;
}

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

export function collectionSearch(s: Record<string, unknown>): CollectionSearch {
  const out: CollectionSearch = {};
  for (const k of ["view", "tag", "type", "mark", "edit", "key", "token", "sort", "tab", "comments"] as const) {
    const v = str(s[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}
