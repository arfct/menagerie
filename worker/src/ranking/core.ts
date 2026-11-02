// The ranking search as pure functions (plans/54), shared by the Worker and
// the compare card, so the card can ask the next pair the moment a tap lands
// and the server, replaying the same answers, slots things where the card did.

export type Tier = "liked" | "fine" | "disliked";
export const TIERS: Tier[] = ["liked", "fine", "disliked"];
/** Each tier's share of the 0 to 10 score, best first (Beli's bands, as reported). */
export const BANDS: Record<Tier, [number, number]> = { liked: [6.7, 10], fine: [3.4, 6.6], disliked: [0, 3.3] };

export const isTier = (t: unknown): t is Tier => t === "liked" || t === "fine" || t === "disliked";

export interface Comparison {
  winner: string;
  loser: string;
  at: string;
  /** Too close to call: the thing being placed goes right after the other. */
  tie?: boolean;
}

/** Latest answer per pair: a later answer about the same two things replaces an earlier one. */
export function latestByPair(comparisons: Comparison[]): Comparison[] {
  const byPair = new Map<string, Comparison>();
  for (const c of [...comparisons].sort((a, b) => a.at.localeCompare(b.at))) {
    byPair.set(c.winner < c.loser ? `${c.winner}|${c.loser}` : `${c.loser}|${c.winner}`, c);
  }
  return [...byPair.values()];
}

/** Bounds from the answers about entityId alone; contradictions trust the nearest item. */
function directBounds(ranked: string[], comparisons: Comparison[], entityId: string): { lo: number; hi: number } {
  let lo = 0;
  let hi = ranked.length;
  const index = new Map(ranked.map((id, i) => [id, i]));
  for (const c of latestByPair(comparisons)) {
    if (c.winner !== entityId && c.loser !== entityId) continue;
    const i = index.get(c.winner === entityId ? c.loser : c.winner);
    if (i === undefined) continue;
    // Best first: beating the item at i means a slot at or above i; losing means below it.
    if (c.winner === entityId) hi = Math.min(hi, i);
    else lo = Math.max(lo, i + 1);
  }
  if (lo > hi) hi = lo;
  return { lo, hi };
}

/**
 * Slot bounds [lo, hi] for entityId among `ranked` (ids, best first), from
 * the answers followed transitively: beating something that beat a ranked
 * item places entityId above it without asking. Paths run through unplaced
 * things only; a placed thing's order is its position, and things placed
 * elsewhere (`blocked`, another tier) are not walked through. When the
 * answers contradict one another, only the direct ones count.
 */
export function boundsFor(ranked: string[], comparisons: Comparison[], entityId: string, blocked: Set<string> = new Set()): { lo: number; hi: number } {
  const index = new Map(ranked.map((id, i) => [id, i]));
  const beats = new Map<string, string[]>();
  const beatenBy = new Map<string, string[]>();
  for (const c of latestByPair(comparisons)) {
    if (c.tie) continue;
    beats.set(c.winner, [...(beats.get(c.winner) ?? []), c.loser]);
    beatenBy.set(c.loser, [...(beatenBy.get(c.loser) ?? []), c.winner]);
  }
  const reach = (edges: Map<string, string[]>): number[] => {
    const seen = new Set([entityId]);
    const out: number[] = [];
    const queue = [entityId];
    while (queue.length) {
      for (const next of edges.get(queue.shift()!) ?? []) {
        if (seen.has(next) || blocked.has(next)) continue;
        seen.add(next);
        const i = index.get(next);
        if (i !== undefined) out.push(i);
        else queue.push(next);
      }
    }
    return out;
  };
  const below = reach(beats);
  const above = reach(beatenBy);
  const lo = above.length ? Math.max(...above) + 1 : 0;
  const hi = below.length ? Math.min(...below, ranked.length) : ranked.length;
  return lo <= hi ? { lo, hi } : directBounds(ranked, comparisons.filter((c) => !c.tie), entityId);
}

export interface Step {
  done: boolean;
  /** The id to compare against. */
  against?: string;
  remaining?: number;
  /** The slot index when done. */
  position?: number;
}

/**
 * The next item to compare against, or done with the slot index. The item is
 * picked at random among those that still finish in ceil(log2(slots))
 * questions, so the same middle item doesn't open every insertion.
 */
export function nextStep(ranked: string[], bounds: { lo: number; hi: number }, random: () => number = Math.random): Step {
  const { lo, hi } = bounds;
  if (lo >= hi) return { done: true, position: lo };
  const remaining = Math.ceil(Math.log2(hi - lo + 1));
  const half = 2 ** (remaining - 1);
  // Winning leaves slots lo..p, losing p+1..hi; each side must fit in half.
  const from = Math.max(lo, hi - half);
  const to = Math.min(hi - 1, lo + half - 1);
  const p = from + Math.floor(random() * (to - from + 1));
  return { done: false, against: ranked[p]!, remaining };
}

/**
 * Where entityId's search stands: a tie with a ranked item places it right
 * after that item; otherwise the bounds and the next step.
 */
export function stepFor(ranked: string[], comparisons: Comparison[], entityId: string, blocked: Set<string> = new Set(), random: () => number = Math.random): Step {
  const tie = latestByPair(comparisons).filter((c) => c.tie && (c.winner === entityId || c.loser === entityId)).pop();
  if (tie) {
    const i = ranked.indexOf(tie.winner === entityId ? tie.loser : tie.winner);
    if (i >= 0) return { done: true, position: i + 1 };
  }
  return nextStep(ranked, boundsFor(ranked, comparisons, entityId, blocked), random);
}

/** A position number for slot `index` among positions sorted best first. */
export function positionForSlot(positions: number[], index: number): number {
  const before = index > 0 ? positions[index - 1]! : null;
  const after = index < positions.length ? positions[index]! : null;
  if (before === null && after === null) return 1;
  if (before === null) return after! - 1;
  if (after === null) return before + 1;
  return (before + after) / 2;
}

/** A 0 to 10 score, one decimal, for the item at `index` of `count` in a tier: spread over the tier's band, the first alone at its middle. */
export function scoreIn(tier: Tier, index: number, count: number): number {
  const [lo, hi] = BANDS[tier];
  if (count <= 0) return lo;
  return Math.round((hi - (hi - lo) * ((index + 0.5) / count)) * 10) / 10;
}

/** Weight of the prior in everyone's score, in people. */
export const PRIOR = 2;

/**
 * Everyone's score for each thing: the mean of the scores people gave it,
 * pulled toward the collection's mean by a prior worth PRIOR people, so one
 * keen ranker can't top the list: (PRIOR·m + Σs) / (PRIOR + n).
 */
export function aggregate(byPerson: Map<string, number>[]): Map<string, { score: number; count: number }> {
  const sums = new Map<string, { sum: number; count: number }>();
  let total = 0;
  let n = 0;
  for (const scores of byPerson) {
    for (const [id, s] of scores) {
      const e = sums.get(id) ?? { sum: 0, count: 0 };
      e.sum += s;
      e.count += 1;
      sums.set(id, e);
      total += s;
      n += 1;
    }
  }
  const mean = n ? total / n : 0;
  return new Map([...sums].map(([id, { sum, count }]) => [id, { score: (PRIOR * mean + sum) / (PRIOR + count), count }]));
}
