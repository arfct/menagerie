import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog } from "./Dialog";

// Small questions a menu entry asks before it acts: a name, a note, a yes or
// no, a choice from a list. One dialog at a time, answered by a promise, so
// an entry reads as a sentence: ask, then do.

type Request =
  | { kind: "prompt"; title: string; label: string; value: string; multiline?: boolean; confirm: string; resolve: (v: string | null) => void }
  | { kind: "confirm"; title: string; body: string; confirm: string; danger?: boolean; resolve: (v: boolean) => void }
  | { kind: "choose"; title: string; options: { value: string; label: string; hint?: string }[]; resolve: (v: string | null) => void };

interface Ask {
  prompt(o: { title: string; label: string; value?: string; multiline?: boolean; confirm?: string }): Promise<string | null>;
  confirm(o: { title: string; body: string; confirm?: string; danger?: boolean }): Promise<boolean>;
  choose(o: { title: string; options: { value: string; label: string; hint?: string }[] }): Promise<string | null>;
}

const Ctx = createContext<Ask | null>(null);

export function useAsk(): Ask {
  const ask = useContext(Ctx);
  if (!ask) throw new Error("useAsk outside AskProvider");
  return ask;
}

export function AskProvider({ children }: { children: ReactNode }) {
  const [req, setReq] = useState<Request | null>(null);
  const api: Ask = {
    prompt: useCallback((o) => new Promise<string | null>((resolve) => setReq({ kind: "prompt", value: "", confirm: "Save", ...o, resolve })), []),
    confirm: useCallback((o) => new Promise<boolean>((resolve) => setReq({ kind: "confirm", confirm: "OK", ...o, resolve })), []),
    choose: useCallback((o) => new Promise<string | null>((resolve) => setReq({ kind: "choose", ...o, resolve })), []),
  };
  const answer = (v: string | boolean | null) => {
    if (!req) return;
    setReq(null);
    if (req.kind === "confirm") req.resolve(Boolean(v));
    else req.resolve(typeof v === "string" ? v : null);
  };
  return (
    <Ctx.Provider value={api}>
      {children}
      {req && <AskDialog req={req} onAnswer={answer} />}
    </Ctx.Provider>
  );
}

function AskDialog({ req, onAnswer }: { req: Request; onAnswer: (v: string | boolean | null) => void }) {
  const [value, setValue] = useState(req.kind === "prompt" ? req.value : "");
  const settled = useRef(false);
  // A native dialog focuses its first control, the close button; the question's own field or answer should have it.
  useEffect(() => {
    const t = setTimeout(() => document.getElementById("ask-focus")?.focus());
    return () => clearTimeout(t);
  }, []);
  const done = (v: string | boolean | null) => {
    if (settled.current) return;
    settled.current = true;
    onAnswer(v);
  };
  if (req.kind === "choose") {
    return (
      <Dialog title={req.title} onClose={() => done(null)}>
        <div className="flex flex-col">
          {req.options.length === 0 && <p className="body-medium muted">Nothing to choose from.</p>}
          {req.options.map((o) => (
            <button key={o.value} type="button" className="row-item w-full text-left" onClick={() => done(o.value)}>
              <span className="min-w-0 grow">
                <span className="title-medium block truncate">{o.label}</span>
                {o.hint && <span className="label-medium muted block truncate">{o.hint}</span>}
              </span>
            </button>
          ))}
        </div>
      </Dialog>
    );
  }
  if (req.kind === "confirm") {
    return (
      <Dialog
        title={req.title}
        onClose={() => done(false)}
        actions={
          <>
            <button type="button" className="btn btn-text" onClick={() => done(false)}>Cancel</button>
            <button id="ask-focus" type="button" className={`btn ${req.danger ? "btn-error" : "btn-filled"}`} onClick={() => done(true)}>{req.confirm}</button>
          </>
        }
      >
        <p className="body-medium">{req.body}</p>
      </Dialog>
    );
  }
  return (
    <Dialog title={req.title} onClose={() => done(null)}>
      <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); done(value); }}>
        <div>
          <label className="field-label" htmlFor="ask-focus">{req.label}</label>
          {req.multiline ? (
            <textarea id="ask-focus" className="field" rows={4} value={value} onChange={(e) => setValue(e.target.value)} maxLength={5000} />
          ) : (
            <input id="ask-focus" className="field" value={value} onChange={(e) => setValue(e.target.value)} maxLength={200} onFocus={(e) => e.currentTarget.select()} />
          )}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-text" onClick={() => done(null)}>Cancel</button>
          <button type="submit" className="btn btn-filled" disabled={!req.multiline && !value.trim()}>{req.confirm}</button>
        </div>
      </form>
    </Dialog>
  );
}
