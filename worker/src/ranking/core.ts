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

/** The answers prepared once for the searches: latest per pair, and the non-tie edges both ways. */
interface Graph {
  latest: Comparison[];
  beats: Map<string, string[]>;
  beatenBy: Map<string, string[]>;
}

function graphOf(comparisons: Comparison[]): Graph {
  const latest = latestByPair(comparisons);
  const beats = new Map<string, string[]>();
  const beatenBy = new Map<string, string[]>();
  for (const c of latest) {
    if (c.tie) continue;
    (beats.get(c.winner) ?? beats.set(c.winner, []).get(c.winner)!).push(c.loser);
    (beatenBy.get(c.loser) ?? beatenBy.set(c.loser, []).get(c.loser)!).push(c.winner);
  }
  return { latest, beats, beatenBy };
}

/** Bounds from the answers about entityId alone; contradictions trust the nearest item. */
function directBounds(ranked: string[], g: Graph, entityId: string): { lo: number; hi: number } {
  let lo = 0;
  let hi = ranked.length;
  const index = new Map(ranked.map((id, i) => [id, i]));
  for (const c of g.latest) {
    if (c.tie || (c.winner !== entityId && c.loser !== entityId)) continue;
    const i = index.get(c.winner === entityId ? c.loser : c.winner);
    if (i === undefined) continue;
    // Best first: beating the item at i means a slot at or above i; losing means below it.
    if (c.winner === entityId) hi = Math.min(hi, i);
    else lo = Math.max(lo, i + 1);
  }
  if (lo > hi) hi = lo;
  return { lo, hi };
}

function boundsIn(ranked: string[], g: Graph, entityId: string, blocked: Set<string> = new Set()): { lo: number; hi: number } {
  const index = new Map(ranked.map((id, i) => [id, i]));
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
  const below = reach(g.beats);
  const above = reach(g.beatenBy);
  const lo = above.length ? Math.max(...above) + 1 : 0;
  const hi = below.length ? Math.min(...below, ranked.length) : ranked.length;
  return lo <= hi ? { lo, hi } : directBounds(ranked, g, entityId);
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
  return boundsIn(ranked, graphOf(comparisons), entityId, blocked);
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

/** With this many unplaced things in an empty tier, the search pairs them against each other first (plans/54, phase 4). */
export const BULK = 8;

export interface StepOptions {
  /** Things placed in another tier, not walked through. */
  blocked?: Set<string>;
  random?: () => number;
  /**
   * Every unplaced thing in the tier, entityId included. With BULK or more
   * and nothing placed in the tier yet, a thing that hasn't lost is first
   * asked against another that has won as many rounds (merge insertion's
   * pairs), so later answers bound several things at once. Leave it out to
   * place one thing at a time, as the per-thing API does.
   */
  unplaced?: string[];
  /** Unplaced things not to pair with now (skipped on the card). */
  skip?: Set<string>;
}

/**
 * Rounds each unplaced thing has won against other unplaced things, or null
 * once its search has begun: it has lost, tied, or met anything else.
 */
function roundsWon(latest: Comparison[], unplaced: string[]): Map<string, number | null> {
  const inside = new Set(unplaced);
  const rounds = new Map<string, number | null>(unplaced.map((id) => [id, 0]));
  for (const c of latest) {
    const w = rounds.get(c.winner);
    const l = rounds.get(c.loser);
    if (w !== undefined) rounds.set(c.winner, w === null || c.tie || !inside.has(c.loser) ? null : w + 1);
    if (l !== undefined) rounds.set(c.loser, null);
  }
  return rounds;
}

/** An unplaced thing to pair entityId with, when bulk placement applies. */
function partnerFor(ranked: string[], latest: Comparison[], entityId: string, opts: StepOptions, known?: Map<string, number | null>): string | undefined {
  if (ranked.length > 0 || !opts.unplaced || opts.unplaced.length < BULK) return undefined;
  const rounds = known ?? roundsWon(latest, opts.unplaced);
  const mine = rounds.get(entityId);
  if (mine === null || mine === undefined) return undefined;
  const pool = opts.unplaced.filter((id) => id !== entityId && !opts.skip?.has(id) && rounds.get(id) === mine);
  return pool.length ? pool[Math.floor((opts.random ?? Math.random)() * pool.length)] : undefined;
}

/**
 * Where entityId's search stands: a tie with a ranked item places it right
 * after that item; otherwise the bounds and the next step. With `unplaced`
 * given, the step into an empty tier may be another unplaced thing (then
 * `against` is not in `ranked`, and the answer places neither). Pairs are
 * only asked into an empty tier: against a ranked list they cost more
 * questions than they save.
 */
export function stepFor(ranked: string[], comparisons: Comparison[], entityId: string, opts: StepOptions = {}): Step {
  return stepIn(ranked, graphOf(comparisons), entityId, opts);
}

function stepIn(ranked: string[], g: Graph, entityId: string, opts: StepOptions, rounds?: Map<string, number | null>): Step {
  const tie = g.latest.filter((c) => c.tie && (c.winner === entityId || c.loser === entityId)).pop();
  if (tie) {
    const i = ranked.indexOf(tie.winner === entityId ? tie.loser : tie.winner);
    if (i >= 0) return { done: true, position: i + 1 };
  }
  const partner = partnerFor(ranked, g.latest, entityId, opts, rounds);
  if (partner) return { done: false, against: partner };
  return nextStep(ranked, boundsIn(ranked, g, entityId, opts.blocked), opts.random);
}

export interface Candidate {
  id: string;
  /** Its tier's placed things, best first. */
  ranked: string[];
  /** Every unplaced thing in its tier, itself included. */
  unplaced: string[];
  /** Things placed in other tiers. */
  blocked?: Set<string>;
}

/**
 * Which unplaced thing to ask about next when several wait: the card's
 * order, which with stepFor's pairs is merge insertion (Ford and Johnson).
 * Pairs come first. Then the thing that won the most rounds, and among
 * those the one with the fewest questions left, the widest range breaking
 * ties, so a search is finished before the next begins and the later
 * insertions stay short. A thing that lost to an unplaced thing waits until
 * that one is placed, which bounds it. Things already placed by what is
 * known count as zero questions in the same order. Ties go at random.
 */
export function pickNext(candidates: Candidate[], comparisons: Comparison[], opts: { skip?: Set<string>; random?: () => number } = {}): string | undefined {
  const random = opts.random ?? Math.random;
  const g = graphOf(comparisons);
  // Rounds won depend only on the tier's unplaced list, shared by its candidates.
  const roundsBy = new Map<string[], Map<string, number | null>>();
  const keyOf = (c: Candidate): number[] => {
    const unplaced = new Set(c.unplaced);
    const rounds = c.ranked.length === 0 && c.unplaced.length >= BULK ? (roundsBy.get(c.unplaced) ?? roundsBy.set(c.unplaced, roundsWon(g.latest, c.unplaced)).get(c.unplaced)!) : undefined;
    const step = stepIn(c.ranked, g, c.id, { blocked: c.blocked, unplaced: c.unplaced, skip: opts.skip, random: () => 0 }, rounds);
    if (!step.done && unplaced.has(step.against!)) return [0];
    if ((g.beatenBy.get(c.id) ?? []).some((w) => unplaced.has(w))) return [2];
    const won = (g.beats.get(c.id) ?? []).filter((l) => unplaced.has(l)).length;
    if (step.done) return [1, -won, 0, 0];
    const { lo, hi } = boundsIn(c.ranked, g, c.id, c.blocked);
    return [1, -won, step.remaining!, lo - hi];
  };
  const compare = (a: number[], b: number[]) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0);
    return 0;
  };
  let best: number[] | null = null;
  let pool: string[] = [];
  for (const c of candidates) {
    const k = keyOf(c);
    const d = best ? compare(k, best) : -1;
    if (d < 0) {
      best = k;
      pool = [c.id];
    } else if (d === 0) pool.push(c.id);
  }
  return pool.length ? pool[Math.floor(random() * pool.length)] : undefined;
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
