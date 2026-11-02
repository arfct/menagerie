import { useEffect, useState } from "react";
import { EntityImage } from "./Cover";
import { useDnd } from "./ItemDnd";
import { describeEntity, typeLabel, type Item } from "../lib/types";

// This or that (plans/07 step 10): in the ranked order, each thing not yet
// placed is slotted by asking which of two the owner likes more. The server
// keeps every answer and runs the binary search (worker/src/ranking); this
// card asks the pair it names and sends the tap back.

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

/** Asks which of two things comes first until every unplaced item has a slot. */
export function RankCompare({ collectionId, unranked }: { collectionId: string; unranked: Item[] }) {
  const dnd = useDnd();
  // Things passed over for this visit come back on the next one.
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const current = unranked.find((i) => !skipped.has(i.entity.id)) ?? null;
  const [step, setStep] = useState<{ for: string; step: Step } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const entityId = current?.entity.id ?? null;

  useEffect(() => {
    if (!entityId) return;
    let live = true;
    call<Step>(`/collections/${collectionId}/ranking/next?entity_id=${encodeURIComponent(entityId)}`).then(
      (s) => {
        if (!live) return;
        setStep({ for: entityId, step: s });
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
  const shown = step && step.for === current.entity.id ? step.step : null;
  const against = shown && !shown.done ? shown.against : undefined;

  const pick = (winner: string, loser: string) => {
    setBusy(true);
    call<Step>(`/collections/${collectionId}/ranking/compare`, { method: "POST", body: JSON.stringify({ winner, loser }) }).then(
      (s) => {
        setBusy(false);
        setStep({ for: current.entity.id, step: s });
        if (s.done) dnd?.refresh();
      },
      (e: Error) => {
        setBusy(false);
        setError(e.message);
      },
    );
  };

  return (
    <section className="rank-compare mb-6" aria-label="This or that">
      <div className="mb-3 flex items-baseline gap-3">
        <h2 className="title-medium grow">Which do you like more?</h2>
        <button type="button" className="btn btn-text" disabled={busy} onClick={() => {
          setError(null);
          setSkipped((s) => new Set(s).add(current.entity.id));
        }}>Skip</button>
      </div>
      {error ? (
        <p className="body-medium text-error">{error}</p>
      ) : against ? (
        <div className="rank-pair">
          <Choice entity={current.entity} disabled={busy} onPick={() => pick(current.entity.id, against.id)} />
          <span className="label-large muted self-center">or</span>
          <Choice entity={against} disabled={busy} onPick={() => pick(against.id, current.entity.id)} />
        </div>
      ) : (
        <div className="rank-pair" aria-busy="true" />
      )}
    </section>
  );
}
