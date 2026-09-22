import type { Env } from "../../workers/env";
import type { Viewer } from "../auth/viewer";
import { nowIso, ulid } from "../db/ids";
import type { RelationRow } from "../collections/store";

// Stack ranking (distillation, Stack ranking; plans/07 step 10). A ranked
// collection's order is derived from stored pairwise answers: `beats`
// relations from winner to loser, scoped to the collection. Inserting an
// entity is a binary search over the ranked items; the search bounds are
// derived from the answers already stored, so no session object is needed.
// Scores are a display artifact of position.

export interface Comparison {
  winner: string;
  loser: string;
  at: string;
}

export interface RankedList {
  /** Members with a position, best first. */
  ranked: RelationRow[];
  /** Members not yet slotted. */
  unranked: RelationRow[];
}

export async function rankedMembers(env: Env, collectionId: string): Promise<RankedList> {
  const rows = await env.DB.prepare("SELECT * FROM relation WHERE kind = 'member' AND from_id = ? ORDER BY position IS NULL, position, id").bind(collectionId).all<RelationRow>();
  const ranked = rows.results.filter((r) => r.position !== null);
  const unranked = rows.results.filter((r) => r.position === null);
  return { ranked, unranked };
}

export async function comparisonsFor(env: Env, collectionId: string, entityId?: string): Promise<Comparison[]> {
  const rows = entityId
    ? await env.DB.prepare("SELECT * FROM relation WHERE kind = 'beats' AND (from_id = ? OR to_id = ?) AND json_extract(attrs, '$.collection_id') = ?").bind(entityId, entityId, collectionId).all<RelationRow>()
    : await env.DB.prepare("SELECT * FROM relation WHERE kind = 'beats' AND json_extract(attrs, '$.collection_id') = ?").bind(collectionId).all<RelationRow>();
  return rows.results.map((r) => ({ winner: r.from_id, loser: r.to_id!, at: r.created_at }));
}

/** Slot bounds [lo, hi] for entityId among the ranked items, from the stored answers. */
export function boundsFor(ranked: RelationRow[], comparisons: Comparison[], entityId: string): { lo: number; hi: number } {
  let lo = 0;
  let hi = ranked.length;
  const index = new Map(ranked.map((r, i) => [r.to_id!, i]));
  // Later answers win over earlier ones about the same pair.
  const byPair = new Map<string, Comparison>();
  for (const c of [...comparisons].sort((a, b) => a.at.localeCompare(b.at))) {
    const other = c.winner === entityId ? c.loser : c.winner;
    byPair.set(other, c);
  }
  for (const [other, c] of byPair) {
    const i = index.get(other);
    if (i === undefined) continue;
    // Best first: beating the item at i means a slot at or above i; losing means below it.
    if (c.winner === entityId) hi = Math.min(hi, i);
    else lo = Math.max(lo, i + 1);
  }
  if (lo > hi) {
    // Contradictory answers: trust the most recent one about the nearest item.
    hi = lo;
  }
  return { lo, hi };
}

export interface NextStep {
  done: boolean;
  against?: RelationRow;
  remaining?: number;
  position?: number;
}

/** The next item to compare against, or done with the slot index. */
export function nextStep(ranked: RelationRow[], bounds: { lo: number; hi: number }): NextStep {
  if (bounds.lo >= bounds.hi) return { done: true, position: bounds.lo };
  const mid = Math.floor((bounds.lo + bounds.hi) / 2);
  return { done: false, against: ranked[mid]!, remaining: Math.ceil(Math.log2(bounds.hi - bounds.lo + 1)) };
}

/** A fractional position for slot `index` among `ranked`. */
export function positionForSlot(ranked: RelationRow[], index: number): number {
  const before = index > 0 ? ranked[index - 1]!.position! : null;
  const after = index < ranked.length ? ranked[index]!.position! : null;
  if (before === null && after === null) return 1;
  if (before === null) return after! - 1;
  if (after === null) return before + 1;
  return (before + after) / 2;
}

export async function slot(env: Env, item: RelationRow, position: number): Promise<void> {
  await env.DB.prepare("UPDATE relation SET position = ?, updated_at = ? WHERE id = ?").bind(position, nowIso(), item.id).run();
  await env.DB.prepare("UPDATE entity SET updated_at = ? WHERE id = ?").bind(nowIso(), item.from_id).run();
}

export async function recordComparison(env: Env, viewer: Viewer, collectionId: string, winner: string, loser: string): Promise<void> {
  const now = nowIso();
  await env.DB.prepare(
    "INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, via_client_id, attrs, visibility, created_at, updated_at) VALUES (?, 'beats', ?, ?, 'entity', ?, ?, ?, 'me', ?, ?)",
  )
    .bind(ulid(), winner, loser, viewer.personId, viewer.clientId === "session" || viewer.clientId === "personal" ? null : viewer.clientId, JSON.stringify({ collection_id: collectionId, at: now }), now, now)
    .run();
}

/**
 * Advances the insertion of entityId: derives bounds from stored answers and
 * either returns the next pair or slots the item.
 */
export async function advance(env: Env, collectionId: string, entityId: string): Promise<NextStep> {
  const { ranked, unranked } = await rankedMembers(env, collectionId);
  const item = unranked.find((r) => r.to_id === entityId) ?? ranked.find((r) => r.to_id === entityId);
  if (!item) throw new Error("not_a_member");
  if (item.position !== null) return { done: true, position: ranked.findIndex((r) => r.id === item.id) };
  const bounds = boundsFor(ranked, await comparisonsFor(env, collectionId, entityId), entityId);
  const step = nextStep(ranked, bounds);
  if (step.done) await slot(env, item, positionForSlot(ranked, step.position!));
  return step;
}

/** Re-compare two ranked items: when the answer contradicts the order, move the winner just above the loser. */
export async function applyRecompare(env: Env, collectionId: string, winner: string, loser: string): Promise<void> {
  const { ranked } = await rankedMembers(env, collectionId);
  const wi = ranked.findIndex((r) => r.to_id === winner);
  const li = ranked.findIndex((r) => r.to_id === loser);
  if (wi < 0 || li < 0 || wi < li) return;
  const without = ranked.filter((_, i) => i !== wi);
  const target = without.findIndex((r) => r.to_id === loser);
  await slot(env, ranked[wi]!, positionForSlot(without, target));
}

/** Score 0 to 10, one decimal, from position: top is 10.0. */
export function scoreFor(index: number, count: number): number {
  if (count <= 0) return 0;
  return Math.round((10 * (count - index)) / count * 10) / 10;
}

/**
 * The order the stored answers imply, for checking the stored order:
 * a topological sort of the beats graph over ranked members, ties broken by
 * the stored position. Returns entity ids best first.
 */
export async function recomputeOrder(env: Env, collectionId: string): Promise<string[]> {
  const { ranked } = await rankedMembers(env, collectionId);
  const ids = ranked.map((r) => r.to_id!);
  const pos = new Map(ids.map((id, i) => [id, i]));
  const comparisons = await comparisonsFor(env, collectionId);
  const latest = new Map<string, Comparison>();
  for (const c of [...comparisons].sort((a, b) => a.at.localeCompare(b.at))) {
    if (!pos.has(c.winner) || !pos.has(c.loser)) continue;
    latest.set([c.winner, c.loser].sort().join("|"), c);
  }
  const beats = new Map<string, Set<string>>(ids.map((id) => [id, new Set<string>()]));
  const indegree = new Map(ids.map((id) => [id, 0]));
  for (const c of latest.values()) {
    beats.get(c.winner)!.add(c.loser);
    indegree.set(c.loser, indegree.get(c.loser)! + 1);
  }
  const out: string[] = [];
  const ready = ids.filter((id) => indegree.get(id) === 0).sort((a, b) => pos.get(a)! - pos.get(b)!);
  while (ready.length) {
    const id = ready.shift()!;
    out.push(id);
    for (const l of beats.get(id)!) {
      indegree.set(l, indegree.get(l)! - 1);
      if (indegree.get(l) === 0) {
        ready.push(l);
        ready.sort((a, b) => pos.get(a)! - pos.get(b)!);
      }
    }
  }
  // A cycle (contradictory answers) leaves items out; append them in stored order.
  for (const id of ids) if (!out.includes(id)) out.push(id);
  return out;
}
