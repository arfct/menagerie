import { useEffect, useRef, useState } from "react";
import { useNavigate, useRevalidator } from "react-router";
import { Icon } from "./Icon";
import { useSnackbar } from "./Snackbar";
import { typeLabel, type Candidate, type CollectionSummary } from "../lib/types";
import { collectionPath } from "../lib/urls";

// The Add flow (plans/09, Add; plans/10, Structure): one field for a URL, a
// name, or pasted text; the resolver's candidates; a picker when there are
// several; a list step unless the flow started inside a list; a snackbar.

type Phase = { kind: "field" } | { kind: "resolving" } | { kind: "pick"; candidates: Candidate[]; chosen: Set<number> } | { kind: "list"; candidates: Candidate[] } | { kind: "saving" };

const confidenceWord = (c: number) => (c >= 0.9 ? "exact" : c >= 0.6 ? "likely" : "possible");

export function AddFlow({ collections, inCollection, initial = "", onDone }: { collections: CollectionSummary[]; inCollection?: CollectionSummary | null; initial?: string; onDone?: () => void }) {
  const [text, setText] = useState(initial);
  const [phase, setPhase] = useState<Phase>({ kind: "field" });
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<string>(inCollection?.id ?? collections.find((c) => c.kind === "saved")?.id ?? collections[0]?.id ?? "");
  const snackbar = useSnackbar();
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current?.focus();
    if (initial) void resolve(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const editable = collections.filter((c) => c.role === "admin" || c.role === "edit");

  async function resolve(input: string) {
    const hint = input.trim();
    if (!hint) return;
    setError(null);
    setPhase({ kind: "resolving" });
    const isUrl = /^https?:\/\//i.test(hint);
    const isJson = hint.startsWith("{");
    try {
      let candidates: Candidate[] = [];
      if (isJson) {
        const parsed = JSON.parse(hint) as { name?: string; "@type"?: string | string[] };
        const name = parsed.name;
        const t = parsed["@type"];
        const subtype = Array.isArray(t) ? t[0] : t;
        candidates = [{ media_type: "application/ld+json", confidence: 1, title: name ?? "Pasted data", entity_input: { media_type: "application/ld+json", subtype, body: hint, title: name } }];
      } else {
        const res = await fetch("/api/entities/resolve", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "application/ld+json", hint: isUrl ? { url: hint } : { text: hint } }) });
        if (!res.ok) throw new Error(`Could not resolve (${res.status})`);
        candidates = ((await res.json()) as { candidates: Candidate[] }).candidates;
      }
      if (candidates.length === 0 && isUrl) {
        // No resolver claimed it: it stores as a link (plans/08, item 1).
        candidates = [{ media_type: "text/uri-list", confidence: 1, title: hint.replace(/^https?:\/\/(www\.)?/, "").slice(0, 80), subtitle: "Saved as a link", entity_input: { media_type: "text/uri-list", body: hint, title: hint.replace(/^https?:\/\/(www\.)?/, "").slice(0, 80), aliases: [hint] } }];
      }
      if (candidates.length === 0) {
        setPhase({ kind: "field" });
        setError("Nothing matched. Try a URL, or paste the page's JSON-LD.");
        return;
      }
      const clear = candidates.length === 1 || (candidates[0]!.confidence >= 0.9 && (candidates[1]?.confidence ?? 0) < candidates[0]!.confidence - 0.1);
      if (clear && candidates.length === 1) return next([candidates[0]!]);
      setPhase({ kind: "pick", candidates, chosen: new Set(clear ? [0] : []) });
    } catch (e) {
      setPhase({ kind: "field" });
      setError((e as Error).message);
    }
  }

  function next(chosen: Candidate[]) {
    if (inCollection) return save(chosen, inCollection.id);
    setPhase({ kind: "list", candidates: chosen });
  }

  async function save(chosen: Candidate[], collectionId: string) {
    setPhase({ kind: "saving" });
    const items = chosen.map((c) => (c.entity_id ? { entity_id: c.entity_id } : { entity: c.entity_input }));
    const res = await fetch(`/api/collections/${collectionId}/items`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ items }) });
    if (!res.ok) {
      setPhase({ kind: "field" });
      setError(`Could not save (${res.status})`);
      return;
    }
    const data = (await res.json()) as { added: unknown[]; skipped: string[] };
    const list = collections.find((c) => c.id === collectionId) ?? inCollection ?? null;
    const name = list?.title ?? "your collection";
    const n = data.added.length;
    snackbar.show(n === 0 ? `Already in ${name}` : `Saved to ${name}`, list ? { label: "Open", onClick: () => navigate(collectionPath(list)) } : undefined);
    revalidator.revalidate();
    setText("");
    setPhase({ kind: "field" });
    onDone?.();
  }

  return (
    <div className="flex flex-col gap-4">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void resolve(text); }}>
        <input ref={field} className="field" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste a URL, type a name, or paste text" aria-label="What to add" disabled={phase.kind === "resolving" || phase.kind === "saving"} />
        <button type="submit" className="btn btn-filled" disabled={phase.kind === "resolving" || phase.kind === "saving" || !text.trim()}>{phase.kind === "resolving" ? "Looking…" : "Add"}</button>
      </form>
      {error && <p className="body-medium text-error">{error}</p>}

      {phase.kind === "pick" && (
        <section className="flex flex-col gap-2">
          <p className="body-medium muted">{phase.candidates.length === 1 ? "One match." : `${phase.candidates.length} matches. Choose what to add.`}</p>
          <ul className="flex flex-col">
            {phase.candidates.map((c, i) => {
              const on = phase.chosen.has(i);
              return (
                <li key={i}>
                  <button type="button" className={`row-item w-full text-left ${on ? "selected" : ""}`} aria-pressed={on} onClick={() => setPhase({ ...phase, chosen: new Set(on ? [...phase.chosen].filter((x) => x !== i) : [...phase.chosen, i]) })}>
                    <span className={`grid h-6 w-6 flex-none place-items-center rounded-full ${on ? "bg-primary text-on-primary" : "text-on-surface-variant"}`}><Icon name={on ? "check" : "circle"} className="!h-5 !w-5" /></span>
                    <span className="min-w-0 grow">
                      <span className="title-medium block truncate">{c.title ?? typeLabel({ media_type: c.media_type, subtype: null })}</span>
                      <span className="label-medium muted block truncate">{typeLabel({ media_type: c.media_type, subtype: c.entity_input?.subtype ?? null })}{c.subtitle ? ` · ${c.subtitle}` : ""} · {confidenceWord(c.confidence)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-text" onClick={() => setPhase({ kind: "field" })}>Back</button>
            <button type="button" className="btn btn-filled" disabled={phase.chosen.size === 0} onClick={() => next([...phase.chosen].sort().map((i) => phase.candidates[i]!))}>{inCollection ? `Add ${phase.chosen.size || ""}`.trim() : "Next"}</button>
          </div>
        </section>
      )}

      {phase.kind === "list" && (
        <section className="flex flex-col gap-3">
          <p className="body-medium muted">Add {phase.candidates.length === 1 ? (phase.candidates[0]!.title ?? "it") : `${phase.candidates.length} things`} to</p>
          <div className="flex flex-col gap-1">
            {editable.map((c) => (
              <label key={c.id} className={`row-item cursor-pointer ${target === c.id ? "selected" : ""}`}>
                <input type="radio" name="target" value={c.id} checked={target === c.id} onChange={() => setTarget(c.id)} className="sr-only" />
                <Icon name={c.kind === "saved" ? "bookmark" : "bookmarks"} />
                <span className="grow body-large">{c.title}</span>
                {target === c.id && <Icon name="check" />}
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-text" onClick={() => setPhase({ kind: "pick", candidates: phase.candidates, chosen: new Set(phase.candidates.map((_, i) => i)) })}>Back</button>
            <button type="button" className="btn btn-filled" disabled={!target} onClick={() => save(phase.candidates, target)}>Save</button>
          </div>
        </section>
      )}
      {phase.kind === "saving" && <p className="body-medium muted">Saving…</p>}
    </div>
  );
}
