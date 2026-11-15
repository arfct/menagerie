import type { Effect } from "./drop";
import type { Item } from "./types";

// The calls a drop makes (plans/52), and the calls that undo them. Every
// drop that changes a collection offers Undo, so each action returns its own.

async function post<T>(path: string, json: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(json) });
  const data = (await res.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!res.ok) throw new Error(data?.message ?? `The server said ${res.status}`);
  return data as T;
}

/** Where a thing sat, so Undo can put it back: its section and the item before it there (null: first). */
export interface Spot {
  id: string;
  section: string | null;
  after: string | null;
}

/** Each item's spot in a list shown in order, by the API's section (null for the default). */
export function spotsOf(list: Item[], ids: string[], sectionFor: (i: Item) => string | null): Spot[] {
  const wanted = new Set(ids);
  const out: Spot[] = [];
  const lastIn = new Map<string | null, string>();
  for (const item of list) {
    const section = sectionFor(item);
    if (wanted.has(item.id)) out.push({ id: item.id, section, after: lastIn.get(section) ?? null });
    lastIn.set(section, item.id);
  }
  return out;
}

/** Puts items back where they were, one at a time in their old order, each after the one that was before it (renamed where it came back with a new id). */
async function restore(fromCollection: string, toCollection: string, spots: Spot[], idNow: (id: string) => string) {
  const back = new Map<string, string>();
  for (const s of spots) {
    const after = s.after ? (back.get(s.after) ?? s.after) : null;
    const res = await post<{ moved: Item[] }>(`/collections/${fromCollection}/items/move`, { item_ids: [idNow(s.id)], to: toCollection, section: s.section, after });
    back.set(s.id, res.moved[0]?.id ?? s.id);
  }
}

/** Within one collection: the items go after `after` (null: the start of `section`). */
export async function moveWithin(collectionId: string, ids: string[], section: string | null, after: string | null, was: Spot[]): Promise<() => Promise<void>> {
  await post(`/collections/${collectionId}/items/move`, { item_ids: ids, to: collectionId, section, after });
  return () => restore(collectionId, collectionId, was, (id) => id);
}

/** To another collection, moved or copied; `after` undefined appends. Without `was`, a move's Undo puts the things back at the end. */
export async function transfer(effect: Effect, from: string, ids: string[], to: string, place: { section?: string | null; after?: string | null }, was?: Spot[]): Promise<{ count: number; undo: () => Promise<void> }> {
  const body = { item_ids: ids, to, ...(place.section !== undefined ? { section: place.section } : {}), ...(place.after !== undefined ? { after: place.after } : {}) };
  if (effect === "copy") {
    const res = await post<{ copied: Item[] }>(`/collections/${from}/items/copy`, body);
    const made = res.copied.map((i) => i.id);
    return { count: made.length, undo: async () => void (made.length && (await post(`/collections/${to}/items/remove`, { item_ids: made }))) };
  }
  const res = await post<{ moved: Item[]; skipped: string[] }>(`/collections/${from}/items/move`, body);
  // The new items answer in the order sent, less those the target already held, which stay removed.
  const renamed = new Map<string, string>();
  let k = 0;
  for (const id of ids) {
    const item = res.moved[k];
    if (item) {
      renamed.set(id, item.id);
      k++;
    }
  }
  if (!was) return { count: ids.length, undo: async () => void (renamed.size && (await post(`/collections/${to}/items/move`, { item_ids: [...renamed.values()], to: from }))) };
  return { count: ids.length, undo: () => restore(to, from, was.filter((s) => renamed.has(s.id)), (id) => renamed.get(id)!) };
}

/** A new collection holding what was dropped on the rail's plus, named for the first thing. */
export async function intoNew(effect: Effect, from: string, ids: string[], title: string): Promise<{ id: string; slug: string; undo: () => Promise<void> }> {
  // A collection's title is at most 80 characters (plans/10); a long thing name is cut to fit.
  const made = await post<{ id: string; slug: string }>("/collections", { title: title.length > 80 ? `${title.slice(0, 79).trimEnd()}…` : title });
  const done = await transfer(effect, from, ids, made.id, {});
  return { ...made, undo: done.undo };
}

interface Candidate { entity_id?: string; entity_input?: Record<string, unknown> }

/**
 * Links saved straight into a collection, resolved as a pasted link is, and
 * as the Add flow settles them: a link with one candidate saves it; one
 * nothing claims is kept as a link (plans/08); the ones with several
 * candidates come back in `choose`.
 */
export async function addLinks(collectionId: string, urls: string[], section: string | null): Promise<{ added: number; choose: string[] }> {
  const into = section ? { section } : {};
  const res = await post<{ added: unknown[]; unresolved: { index: number; candidates: Candidate[] }[] }>(`/collections/${collectionId}/items`, { items: urls.map((url) => ({ resolve: { type: "application/ld+json", hint: { url } } })), ...into });
  const settled = res.unresolved.flatMap((u): ({ entity_id: string } | { entity: Record<string, unknown> })[] => {
    const url = urls[u.index]!;
    const only = u.candidates.length === 1 ? u.candidates[0]! : null;
    if (only?.entity_id) return [{ entity_id: only.entity_id }];
    if (only?.entity_input) return [{ entity: only.entity_input }];
    if (u.candidates.length === 0) return [{ entity: { media_type: "text/uri-list", body: url, title: url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 80), aliases: [url] } }];
    return [];
  });
  const choose = res.unresolved.filter((u) => u.candidates.length > 1).map((u) => urls[u.index]!);
  let added = res.added.length;
  if (settled.length) added += (await post<{ added: unknown[] }>(`/collections/${collectionId}/items`, { items: settled, ...into })).added.length;
  return { added, choose };
}
