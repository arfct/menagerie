import { useEffect, useState } from "react";
import { EntityImage } from "./Cover";
import { useDnd } from "./ItemDnd";
import { describeEntity, typeLabel, type Item } from "../lib/types";

// This or that (plans/07 step 10): in the ranked order, each thing not yet
// placed is slotted by asking which of two the owner likes more. The server
// keeps every answer and runs the binary search, following answers
// transitively (worker/src/ranking); this card asks the pair it names and
// sends the tap back.

type Entity = Item["entity"];
interface Step {
  done: boolean;
  against?: Entity;
  remaining?: number;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, { credentials: "same-origin", ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const data = (await res.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!res.ok) throw new Error(data?.message ?? `The server said ${res.status}`);
  return data as T;
}

function Choice({ entity, onPick, disabled }: { entity: Entity; onPick: () => void; disabled: boolean }) {
  const words = describeEntity(entity);
  return (
    <button type="button" className="rank-choice" onClick={onPick} disabled={disabled}>
      <span className="cover has-image"><EntityImage entity={entity} /></span>
      <span className="title-medium line-clamp-2">{words.title ?? typeLabel(entity)}</span>
    </button>
  );
}

/** A random one of `ids` other than `not`, when there is another. */
function another(ids: string[], not: string | null): string | null {
  const rest = ids.filter((id) => id !== not);
  return rest.length ? rest[Math.floor(Math.random() * rest.length)]! : (ids[0] ?? null);
}

/**
 * Asks which of two things comes first until every unplaced item has a slot.
 * The questions move between the unplaced things at random, one question
 * each, rather than finishing one thing before the next; which side each
 * thing shows on is random too. The server keeps every answer, so taking
 * up a thing again picks up where its search left off.
 */
export function RankCompare({ collectionId, unranked }: { collectionId: string; unranked: Item[] }) {
  const dnd = useDnd();
  // Things passed over for this visit come back on the next one.
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const candidates = unranked.filter((i) => !skipped.has(i.entity.id));
  const ids = candidates.map((i) => i.entity.id);
  const [seed] = useState(() => Math.random());
  const [chosen, setChosen] = useState<string | null>(null);
  const current = candidates.find((i) => i.entity.id === chosen) ?? candidates[Math.floor(seed * candidates.length)] ?? null;
  const [step, setStep] = useState<{ for: string; step: Step; flip: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const entityId = current?.entity.id ?? null;

  useEffect(() => {
    if (!entityId) return;
    let live = true;
    call<Step>(`/collections/${collectionId}/ranking/next?entity_id=${encodeURIComponent(entityId)}`).then(
      (s) => {
        if (!live) return;
        setStep({ for: entityId, step: s, flip: Math.random() < 0.5 });
        // The first thing in an empty order needs no question.
        if (s.done) dnd?.refresh();
      },
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [collectionId, entityId, dnd]);

  if (!current) return null;
  const shown = step && step.for === current.entity.id ? step : null;
  const against = shown && !shown.step.done ? shown.step.against : undefined;

  const pick = (winner: string, loser: string) => {
    setBusy(true);
    const was = current.entity.id;
    call<Step>(`/collections/${collectionId}/ranking/compare`, { method: "POST", body: JSON.stringify({ winner, loser }) }).then(
      (s) => {
        setBusy(false);
        if (s.done) dnd?.refresh();
        // The next question is about another thing, when there is one; this one waits its turn.
        const next = another(s.done ? ids.filter((id) => id !== was) : ids, was);
        if (next && next !== was) setChosen(next);
        else setStep({ for: was, step: s, flip: Math.random() < 0.5 });
      },
      (e: Error) => {
        setBusy(false);
        setError(e.message);
      },
    );
  };

  const pair = against ? (shown!.flip ? [against, current.entity] : [current.entity, against]) : null;
  return (
    <section className="rank-compare mb-6" aria-label="This or that">
      <div className="mb-3 flex items-baseline gap-3">
        <h2 className="title-medium grow">Which do you like more?</h2>
        <button type="button" className="btn btn-text" disabled={busy} onClick={() => {
          setError(null);
          setSkipped((s) => new Set(s).add(current.entity.id));
          setChosen(another(ids.filter((id) => id !== current.entity.id), null));
        }}>Skip</button>
      </div>
      {error ? (
        <p className="body-medium text-error">{error}</p>
      ) : pair ? (
        <div className="rank-pair">
          <Choice entity={pair[0]!} disabled={busy} onPick={() => pick(pair[0]!.id, pair[1]!.id)} />
          <span className="label-large muted self-center">or</span>
          <Choice entity={pair[1]!} disabled={busy} onPick={() => pick(pair[1]!.id, pair[0]!.id)} />
        </div>
      ) : (
        <div className="rank-pair" aria-busy="true" />
      )}
    </section>
  );
}
