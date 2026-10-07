import { canAdd } from "./api";
import type { CollectionSummary } from "./types";

const time = (c: CollectionSummary): number => {
  const t = Date.parse(c.updated_at);
  return Number.isNaN(t) ? 0 : t;
};

/**
 * The side panel's list: Saved first, then the person's own collections,
 * most recently updated first. Ties keep the server's order.
 */
export function panelCollections(saved: CollectionSummary | null, mine: readonly CollectionSummary[]): CollectionSummary[] {
  const rest = mine.filter((c) => c.kind !== "saved" && c.id !== saved?.id).sort((a, b) => time(b) - time(a));
  return saved ? [saved, ...rest] : rest;
}

/** Where an add can go, in the panel's order: Saved first, then collections the person can add to. */
export function addTargets(list: readonly CollectionSummary[]): CollectionSummary[] {
  return list.filter((c) => c.kind === "saved" || canAdd(c));
}
