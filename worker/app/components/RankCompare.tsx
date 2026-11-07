import { useCallback, useEffect, useRef, useState } from "react";
import { EntityImage } from "./Cover";
import { useDnd } from "./ItemDnd";
import { describeEntity, typeLabel, type Item } from "../lib/types";
import { RERANK_EVENT } from "../lib/menus";
import { pickNext, stepFor, TIERS, type Candidate, type Comparison, type Tier } from "../../src/ranking/core";

// This or that (plans/54). The card loads the viewer's whole ranking in one
// call and runs the search here, with the same code the server runs
// (src/ranking/core), so the next pair is on screen the moment a tap lands
// and its pictures are already loaded. Each answer is sent behind the tap, in
// order; the server replays it and slots things where the card did.
// Tiers are asked first. With eight or more things unplaced in an empty
// tier, the card pairs them against each other before placing any, so the
// answers place several at once (plans/54, phase 4); core's pickNext picks
// which thing to ask about, and which side a thing shows on is random.

type Entity = Item["entity"];

interface Loaded {
  implied: Tier | null;
  tiers: Record<Tier, string[]>;
  /** Unplaced things and the tier each was given, if any. */
  unplaced: Map<string, Tier | null>;
  answers: Comparison[];
  entities: Record<string, Entity>;
}

type Question = { id: string; kind: "tier" } | { id: string; kind: "pair"; against: string; flip: boolean };
/** What Undo takes back. */
type Done = { kind: "answer"; id: string; placed: Tier | null } | { kind: "tier"; id: string } | { kind: "placed"; id: string; tier: Tier };

const TIER_LABEL: Record<Tier, string> = { liked: "Liked it", fine: "It was fine", disliked: "Didn't like it" };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, { credentials: "same-origin", ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const data = (await res.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!res.ok) throw new Error(data?.message ?? `The server said ${res.status}`);
  return data as T;
}

const preloaded = new Set<string>();
function preload(e: Entity | undefined) {
  const url = e?.preview_url;
  if (!url || preloaded.has(url) || typeof Image === "undefined") return;
  preloaded.add(url);
  const img = new Image();
  img.referrerPolicy = "no-referrer";
  img.src = url;
}

const tierOf = (s: Loaded, id: string): Tier | null => s.unplaced.get(id) ?? s.implied;
const blockedFor = (s: Loaded, tier: Tier) => new Set(TIERS.filter((t) => t !== tier).flatMap((t) => s.tiers[t]));
/** Every unplaced thing given this tier, skipped ones included, as the server counts them. */
const unplacedIn = (s: Loaded, tier: Tier) => [...s.unplaced.keys()].filter((id) => tierOf(s, id) === tier);

/** The question for one thing, or null when it is placed by what is already known (then `place` says where). */
function questionFor(s: Loaded, id: string, skip: Set<string>): { q: Question } | { place: number; tier: Tier } {
  const tier = tierOf(s, id);
  if (!tier) return { q: { id, kind: "tier" } };
  const step = stepFor(s.tiers[tier], s.answers, id, { blocked: blockedFor(s, tier), unplaced: unplacedIn(s, tier), skip });
  if (step.done) return { place: step.position!, tier };
  return { q: { id, kind: "pair", against: step.against!, flip: Math.random() < 0.5 } };
}

/** The next thing to ask about: one still without a tier, else the one core's pickNext orders first. */
function nextThing(s: Loaded, open: string[], skip: Set<string>): string {
  const untiered = open.filter((id) => !tierOf(s, id));
  if (untiered.length) return untiered[Math.floor(Math.random() * untiered.length)]!;
  const lists = new Map(TIERS.map((t) => [t, unplacedIn(s, t)]));
  const candidates: Candidate[] = open.map((id) => {
    const tier = tierOf(s, id)!;
    return { id, ranked: s.tiers[tier], unplaced: lists.get(tier)!, blocked: blockedFor(s, tier) };
  });
  return pickNext(candidates, s.answers, { skip }) ?? open[0]!;
}

function Choice({ entity, onPick }: { entity: Entity; onPick: () => void }) {
  const words = describeEntity(entity);
  return (
    <button type="button" className="rank-choice" onClick={onPick}>
      <span className="cover has-image"><EntityImage entity={entity} /></span>
      <span className="title-medium line-clamp-2">{words.title ?? typeLabel(entity)}</span>
    </button>
  );
}

/** Asks which of two things the viewer likes more until everything they can rank here is placed. */
export function RankCompare({ collectionId }: { collectionId: string }) {
  const dnd = useDnd();
  const [s, setS] = useState<Loaded | null>(null);
  const [q, setQ] = useState<Question | null>(null);
  const [error, setError] = useState<string | null>(null);
  // How many steps Undo can take back, mirrored from `history` for drawing.
  const [depth, setDepth] = useState(0);
  // A Rerank from an item's menu reloads the ranking, and the card asks about that thing first.
  const [reload, setReload] = useState<{ n: number; first: string | null }>({ n: 0, first: null });
  useEffect(() => {
    const on = (ev: Event) => {
      const d = (ev as CustomEvent<{ collectionId: string; entityId: string }>).detail;
      if (d?.collectionId !== collectionId) return;
      skipped.current.delete(d.entityId);
      // Answers queued behind the taps land before the reload reads the ranking.
      void chain.current.then(() => setReload((r) => ({ n: r.n + 1, first: d.entityId })));
    };
    window.addEventListener(RERANK_EVENT, on);
    return () => window.removeEventListener(RERANK_EVENT, on);
  }, [collectionId]);
  const skipped = useRef(new Set<string>());
  const history = useRef<Done[]>([]);
  // Answers go to the server one after another, behind the taps.
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const send = useCallback((path: string, init?: RequestInit) => {
    chain.current = chain.current.then(() => call(`/collections/${collectionId}/ranking${path}`, init)).catch((e: Error) => setError(e.message));
  }, [collectionId]);

  /** The list below shows the new order once the taps pause and the answers are in. */
  const refreshSoon = useCallback(() => {
    dirty.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void chain.current.then(() => {
        if (!dirty.current) return;
        dirty.current = false;
        dnd?.refresh();
      });
    }, 1200);
  }, [dnd]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  /** Moves on to the next question, placing any things that need none on the way. */
  const moveOn = useCallback((state: Loaded): [Loaded, Question | null] => {
    let st = state;
    for (;;) {
      const open = [...st.unplaced.keys()].filter((id) => !skipped.current.has(id));
      if (open.length === 0) return [st, null];
      const id = nextThing(st, open, skipped.current);
      const r = questionFor(st, id, skipped.current);
      if ("q" in r) {
        if (r.q.kind === "pair") preload(st.entities[r.q.against]);
        preload(st.entities[id]);
        return [st, r.q];
      }
      // The first thing in a tier, or a tie already answered: placed without asking.
      st = placeAt(st, id, r.tier, r.place);
      history.current.push({ kind: "placed", id, tier: r.tier });
      send(`/next?entity_id=${encodeURIComponent(id)}`);
      refreshSoon();
    }
  }, [send, refreshSoon]);

  useEffect(() => {
    let live = true;
    call<{ implied_tier: Tier | null; tiers: Record<Tier, string[]>; unplaced: { entity_id: string; tier: Tier | null }[]; answers: Comparison[]; entities: Record<string, Entity> }>(`/collections/${collectionId}/ranking`).then(
      (d) => {
        if (!live) return;
        const loaded: Loaded = { implied: d.implied_tier, tiers: { liked: d.tiers.liked ?? [], fine: d.tiers.fine ?? [], disliked: d.tiers.disliked ?? [] }, unplaced: new Map(d.unplaced.map((u) => [u.entity_id, u.tier])), answers: d.answers, entities: d.entities };
        // Small rankings load every picture now, so no tap waits on one.
        Object.values(d.entities).slice(0, 120).forEach(preload);
        history.current = [];
        setDepth(0);
        const first = reload.first && loaded.unplaced.has(reload.first) ? questionFor(loaded, reload.first, skipped.current) : null;
        if (first && "q" in first) {
          if (first.q.kind === "pair") preload(loaded.entities[first.q.against]);
          setS(loaded);
          setQ(first.q);
          return;
        }
        const [st, next] = moveOn(loaded);
        setS(st);
        setQ(next);
      },
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [collectionId, moveOn, reload]);

  if (error) return <section className="rank-compare mb-6"><p className="body-medium text-error">{error}</p></section>;
  if (!s || !q) return null;
  const current = s.entities[q.id];
  if (!current) return null;

  const answer = (winner: string, loser: string, tie = false) => {
    const tier = tierOf(s, q.id)!;
    const answers = [...s.answers, { winner, loser, at: new Date().toISOString(), ...(tie ? { tie: true } : {}) }];
    send("/compare", { method: "POST", body: JSON.stringify({ winner, loser, ...(tie ? { tie: true } : {}) }) });
    let st: Loaded = { ...s, answers };
    // A pair of unplaced things places neither (the server does the same); each is placed when asked about.
    const step = q.kind === "pair" && s.unplaced.has(q.against) ? null : stepFor(st.tiers[tier], answers, q.id, { blocked: blockedFor(st, tier) });
    if (step?.done) {
      st = placeAt(st, q.id, tier, step.position!);
      refreshSoon();
    }
    history.current.push({ kind: "answer", id: q.id, placed: step?.done ? tier : null });
    const [after, next] = moveOn(st);
    setDepth(history.current.length);
    setS(after);
    setQ(next);
  };

  const chooseTier = (tier: Tier) => {
    send("/tier", { method: "POST", body: JSON.stringify({ entity_id: q.id, tier }) });
    history.current.push({ kind: "tier", id: q.id });
    let st: Loaded = { ...s, unplaced: new Map(s.unplaced).set(q.id, tier) };
    // The server places the thing now if what is known places it (the first in an empty tier); so does the card.
    const step = stepFor(st.tiers[tier], st.answers, q.id, { blocked: blockedFor(st, tier) });
    if (step.done) {
      st = placeAt(st, q.id, tier, step.position!);
      refreshSoon();
    }
    // Then the other tiers, so a tier's things are known before its pairs; then pickNext's order.
    const [after, next] = moveOn(st);
    setDepth(history.current.length);
    setS(after);
    setQ(next);
  };

  const undo = () => {
    let st: Loaded = s;
    let last = history.current.pop();
    // Things placed without a question go back with the step before them.
    while (last?.kind === "placed") {
      st = unplace(st, last.id, last.tier);
      send("/tier", { method: "POST", body: JSON.stringify({ entity_id: last.id, tier: st.implied ? null : last.tier }) });
      last = history.current.pop();
    }
    setDepth(history.current.length);
    if (!last) {
      const [after, next] = moveOn(st);
      setS(after);
      setQ(next);
      return;
    }
    if (last.kind === "answer") {
      send("/last", { method: "DELETE" });
      st = { ...st, answers: st.answers.slice(0, -1) };
      if (last.placed) st = unplace(st, last.id, last.placed);
    } else if (last.kind === "tier") {
      send("/tier", { method: "POST", body: JSON.stringify({ entity_id: last.id, tier: null }) });
      const id = last.id;
      st = { ...st, tiers: { liked: st.tiers.liked.filter((x) => x !== id), fine: st.tiers.fine.filter((x) => x !== id), disliked: st.tiers.disliked.filter((x) => x !== id) }, unplaced: new Map(st.unplaced).set(id, null) };
    }
    refreshSoon();
    const r = questionFor(st, last.id, skipped.current);
    setS(st);
    setQ("q" in r ? r.q : null);
  };

  const skip = () => {
    skipped.current.add(q.id);
    const [st, next] = moveOn(s);
    setS(st);
    setQ(next);
  };

  const against = q.kind === "pair" ? s.entities[q.against] : undefined;
  const pair = q.kind === "pair" && against ? (q.flip ? [against, current] : [current, against]) : null;
  return (
    <section className="rank-compare mb-6" aria-label="This or that">
      <div className="mb-3 flex items-baseline gap-1">
        <h2 className="title-medium grow">{q.kind === "tier" ? "How was it?" : "Which do you like more?"}</h2>
        {depth > 0 && <button type="button" className="btn btn-text" onClick={undo}>Undo</button>}
        <button type="button" className="btn btn-text" onClick={skip}>Skip</button>
      </div>
      {q.kind === "tier" ? (
        <div className="rank-tier">
          <span className="rank-choice static"><span className="cover has-image"><EntityImage entity={current} /></span><span className="title-medium line-clamp-2">{describeEntity(current).title ?? typeLabel(current)}</span></span>
          <div className="flex flex-col justify-center gap-2">
            {TIERS.map((t) => <button key={t} type="button" className="btn btn-tonal" onClick={() => chooseTier(t)}>{TIER_LABEL[t]}</button>)}
          </div>
        </div>
      ) : pair ? (
        <>
          <div className="rank-pair">
            <Choice entity={pair[0]!} onPick={() => answer(pair[0]!.id, pair[1]!.id)} />
            <span className="label-large muted self-center">or</span>
            <Choice entity={pair[1]!} onPick={() => answer(pair[1]!.id, pair[0]!.id)} />
          </div>
          <div className="rank-close"><button type="button" className="btn btn-text" onClick={() => answer(q.id, (q as { against: string }).against, true)}>Too close to call</button></div>
        </>
      ) : null}
    </section>
  );
}

function placeAt(s: Loaded, id: string, tier: Tier, index: number): Loaded {
  const list = [...s.tiers[tier]];
  list.splice(index, 0, id);
  const unplaced = new Map(s.unplaced);
  unplaced.delete(id);
  return { ...s, tiers: { ...s.tiers, [tier]: list }, unplaced };
}

function unplace(s: Loaded, id: string, tier: Tier): Loaded {
  return { ...s, tiers: { ...s.tiers, [tier]: s.tiers[tier].filter((x) => x !== id) }, unplaced: new Map(s.unplaced).set(id, s.implied ? null : tier) };
}
