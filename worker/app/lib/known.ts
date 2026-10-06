import type { Entity, Item, Status } from "./types";

// The items a list has on screen, kept so opening one needs no call
// (plans/17, plans/23). The collection page fills it; the item route reads it.

const items = new Map<string, { entity: Entity; status: Status | null }>();

export function rememberItems(list: Item[]): void {
  for (const i of list) items.set(i.entity.id, { entity: i.entity, status: i.status ?? null });
}

export function knownItem(entityId: string | undefined): { entity: Entity; status: Status | null } | null {
  return (entityId && items.get(entityId)) || null;
}
