import type { Env } from "../../workers/env";
import type { Viewer } from "../auth/viewer";
import { nowIso, ulid } from "../db/ids";
import type { CollectionRow } from "../collections/store";
import { aggregate, isTier, positionForSlot, scoreIn, stepFor, TIERS, type Comparison, type Step, type Tier } from "./core";

export { aggregate, boundsFor, BULK, isTier, nextStep, pickNext, positionForSlot, scoreIn, stepFor, TIERS, type Candidate, type Comparison, type Step, type Tier } from "./core";

// Ranking (plans/54; plans/07 step 10). Rank is a sort any one-type
// collection can carry. Each person's placement of a thing is their own
// `rank` relation (from the collection to the thing, `attrs.tier`, a
// position within the tier), so hand order on the member rows is never
// touched. Answers are `beats` relations from winner to loser with the
// collection in attrs, authored by the person; a person's search reads only
// their own answers, and the bounds come from the answers already stored, so
// there is no session to hold. The search itself is ./core, which the
// compare card runs too.

export interface RankRow {
  id: string;
  entity: string;
  tier: Tier | null;
  position: number | null;
  updated_at: string;
}

export interface Ranking {
  /** Each tier's placed things, best first. */
  tiers: Record<Tier, RankRow[]>;
  /** Rank rows with a tier and no place yet. */
  pending: Map<string, RankRow>;
  /** The collection's things, in hand order. */
  members: string[];
  answers: Comparison[];
}

/** The tier every placement in a collection takes without asking, when it has one (plans/54: a list of things liked). */
export function impliedTier(row: CollectionRow): Tier | null {
  const t = (JSON.parse(row.body ?? "{}") as { rank_tier?: unknown }).rank_tier;
  return isTier(t) ? t : null;
}

/** One person's ranking of one collection: placements by tier, pending tiers, members, and their answers. */
export async function rankingOf(env: Env, collectionId: string, personId: string): Promise<Ranking> {
  const [members, ranks, beats] = await env.DB.batch([
    env.DB.prepare("SELECT to_id FROM relation WHERE kind = 'member' AND from_id = ? ORDER BY section IS NOT NULL, position, id").bind(collectionId),
    env.DB.prepare("SELECT id, to_id, position, attrs, updated_at FROM relation WHERE kind = 'rank' AND from_id = ? AND author_id = ? ORDER BY position").bind(collectionId, personId),
    env.DB.prepare("SELECT from_id, to_id, attrs, created_at FROM relation WHERE kind = 'beats' AND author_id = ? AND json_extract(attrs, '$.collection_id') = ?").bind(personId, collectionId),
  ]);
  const memberIds = (members!.results as { to_id: string }[]).map((m) => m.to_id);
  const inside = new Set(memberIds);
  const tiers: Record<Tier, RankRow[]> = { liked: [], fine: [], disliked: [] };
  const pending = new Map<string, RankRow>();
  for (const r of ranks!.results as { id: string; to_id: string; position: number | null; attrs: string | null; updated_at: string }[]) {
    if (!inside.has(r.to_id)) continue;
    const tier = (JSON.parse(r.attrs ?? "{}") as { tier?: unknown }).tier;
    const row: RankRow = { id: r.id, entity: r.to_id, tier: isTier(tier) ? tier : null, position: r.position, updated_at: r.updated_at };
    if (row.position !== null) tiers[row.tier ?? "liked"].push(row);
    else pending.set(row.entity, row);
  }
  const answers = (beats!.results as { from_id: string; to_id: string; attrs: string | null; created_at: string }[]).map((b) => {
    const a = JSON.parse(b.attrs ?? "{}") as { at?: string; tie?: boolean };
    return { winner: b.from_id, loser: b.to_id, at: a.at ?? b.created_at, ...(a.tie ? { tie: true } : {}) };
  });
  return { tiers, pending, members: memberIds, answers };
}

/** The placed rows best first across tiers. */
export const placedInOrder = (r: Ranking): RankRow[] => TIERS.flatMap((t) => r.tiers[t]);

/** The tier a thing's placement is in, or waits in: its own, else the collection's implied one. */
export function tierOf(r: Ranking, collection: CollectionRow, entityId: string): Tier | null {
  for (const t of TIERS) if (r.tiers[t].some((x) => x.entity === entityId)) return t;
  return r.pending.get(entityId)?.tier ?? impliedTier(collection);
}

export type Advance = Step | { done: false; ask: "tier" };

async function writeRank(env: Env, personId: string, collectionId: string, entityId: string, tier: Tier | null, position: number | null): Promise<void> {
  const now = nowIso();
  await env.DB.prepare(
    `INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, position, attrs, visibility, created_at, updated_at) VALUES (?, 'rank', ?, ?, 'entity', ?, ?, ?, 'inherit', ?, ?)
     ON CONFLICT (from_id, to_id, author_id) WHERE kind = 'rank' DO UPDATE SET position = excluded.position, attrs = excluded.attrs, updated_at = excluded.updated_at`,
  )
    .bind(ulid(), collectionId, entityId, personId, position, JSON.stringify(tier ? { tier } : {}), now, now)
    .run();
}

/**
 * Advances one person's placement of entityId: asks the tier when there is
 * none, else derives bounds from their answers and returns the next pair or
 * slots the thing. Returns the slot as an index across all tiers. This is
 * one thing at a time; bulk placement's pairs come from a caller holding the
 * whole ranking (the compare card), and their answers place nothing here.
 */
export async function advance(env: Env, collection: CollectionRow, personId: string, entityId: string, random?: () => number): Promise<Advance> {
  const r = await rankingOf(env, collection.id, personId);
  if (!r.members.includes(entityId)) throw new Error("not_a_member");
  const placed = placedInOrder(r);
  const at = placed.findIndex((x) => x.entity === entityId);
  if (at >= 0) return { done: true, position: at };
  const tier = tierOf(r, collection, entityId);
  if (!tier) return { done: false, ask: "tier" };
  const list = r.tiers[tier];
  const blocked = new Set(placed.filter((x) => !list.includes(x)).map((x) => x.entity));
  const step = stepFor(list.map((x) => x.entity), r.answers, entityId, { blocked, random });
  if (!step.done) return step;
  await writeRank(env, personId, collection.id, entityId, tier, positionForSlot(list.map((x) => x.position!), step.position!));
  const before = TIERS.slice(0, TIERS.indexOf(tier)).reduce((n, t) => n + r.tiers[t].length, 0);
  return { done: true, position: before + step.position! };
}

/** Sets the tier a person puts a thing in; a change of tier drops its place, to be found again. Null clears it. */
export async function setTier(env: Env, personId: string, collectionId: string, entityId: string, tier: Tier | null): Promise<void> {
  if (tier === null) {
    await env.DB.prepare("DELETE FROM relation WHERE kind = 'rank' AND from_id = ? AND to_id = ? AND author_id = ?").bind(collectionId, entityId, personId).run();
    return;
  }
  await writeRank(env, personId, collectionId, entityId, tier, null);
}

/** Rerank: takes a thing out of one person's ranking and forgets their answers about it, so it's placed afresh. */
export async function forget(env: Env, personId: string, collectionId: string, entityId: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM relation WHERE kind = 'rank' AND from_id = ? AND to_id = ? AND author_id = ?").bind(collectionId, entityId, personId),
    env.DB.prepare("DELETE FROM relation WHERE kind = 'beats' AND author_id = ? AND (from_id = ? OR to_id = ?) AND json_extract(attrs, '$.collection_id') = ?").bind(personId, entityId, entityId, collectionId),
  ]);
}

export async function recordComparison(env: Env, viewer: Viewer, collectionId: string, winner: string, loser: string, tie = false): Promise<void> {
  const now = nowIso();
  await env.DB.prepare(
    "INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, via_client_id, attrs, visibility, created_at, updated_at) VALUES (?, 'beats', ?, ?, 'entity', ?, ?, ?, 'me', ?, ?)",
  )
    .bind(ulid(), winner, loser, viewer.personId, viewer.clientId === "session" || viewer.clientId === "personal" ? null : viewer.clientId, JSON.stringify({ collection_id: collectionId, at: now, ...(tie ? { tie: true } : {}) }), now, now)
    .run();
}

/** Re-compare two placed things in one tier: when the answer contradicts the order, move the winner just above the loser. */
export async function applyRecompare(env: Env, collection: CollectionRow, personId: string, winner: string, loser: string): Promise<void> {
  const r = await rankingOf(env, collection.id, personId);
  for (const t of TIERS) {
    const list = r.tiers[t];
    const wi = list.findIndex((x) => x.entity === winner);
    const li = list.findIndex((x) => x.entity === loser);
    if (wi < 0 || li < 0 || wi < li) continue;
    const without = list.filter((_, i) => i !== wi);
    const target = without.findIndex((x) => x.entity === loser);
    await writeRank(env, personId, collection.id, winner, t, positionForSlot(without.map((x) => x.position!), target));
  }
}

/**
 * Undoes a person's latest answer in a collection: the answer is deleted,
 * and a thing placed since it, by it or by bounds it closed, loses its
 * place again (keeping its tier), so the next question is the one undone.
 */
export async function undoLast(env: Env, personId: string, collectionId: string): Promise<{ winner: string; loser: string } | null> {
  const last = await env.DB.prepare("SELECT id, from_id, to_id, created_at FROM relation WHERE kind = 'beats' AND author_id = ? AND json_extract(attrs, '$.collection_id') = ? ORDER BY created_at DESC, id DESC LIMIT 1")
    .bind(personId, collectionId)
    .first<{ id: string; from_id: string; to_id: string; created_at: string }>();
  if (!last) return null;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM relation WHERE id = ?").bind(last.id),
    env.DB.prepare("UPDATE relation SET position = NULL WHERE kind = 'rank' AND from_id = ? AND author_id = ? AND position IS NOT NULL AND updated_at >= ?").bind(collectionId, personId, last.created_at),
  ]);
  return { winner: last.from_id, loser: last.to_id };
}

export interface Placed {
  score: number;
  /** Index across tiers, best first. */
  index: number;
}

/** Each placed thing's score in one person's ranking, and its index across tiers. */
export function scoresOf(r: Ranking): Map<string, Placed> {
  const out = new Map<string, Placed>();
  let index = 0;
  for (const t of TIERS) r.tiers[t].forEach((x, i, list) => out.set(x.entity, { score: scoreIn(t, i, list.length), index: index++ }));
  return out;
}

/** Everyone who has placed something in the collection, and each one's scores. */
export async function allScores(env: Env, collectionId: string): Promise<Map<string, Map<string, Placed>>> {
  const people = await env.DB.prepare("SELECT DISTINCT author_id FROM relation WHERE kind = 'rank' AND from_id = ? AND position IS NOT NULL").bind(collectionId).all<{ author_id: string }>();
  const out = new Map<string, Map<string, Placed>>();
  await Promise.all(people.results.map(async (p) => out.set(p.author_id, scoresOf(await rankingOf(env, collectionId, p.author_id)))));
  return out;
}

/** Everyone's scores (plans/54, decision 8): the shrunk mean over the people who placed each thing. */
export function everyone(all: Map<string, Map<string, Placed>>): Map<string, { score: number; count: number }> {
  return aggregate([...all.values()].map((m) => new Map([...m].map(([id, s]) => [id, s.score]))));
}
