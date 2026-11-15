import { useState } from "react";
import { useGo } from "../lib/nav";
import { saveAfterSignIn } from "../lib/pending";
import { typeMeta, type Candidate, type TypeRef } from "../lib/types";
import { Icon } from "./Icon";

// The paste field on the signed-out Gallery (#126; plans/62, decision 5):
// what is pasted becomes the typed thing it would be saved as, drawn as a
// card under the field with its type lit in the field behind. Nothing is
// stored and no one is searched: POST /entities/preview is narrow on
// purpose. Save is the sign-in, and the thing is saved on return.

export function typeOfCandidate(c: Candidate): TypeRef {
  const subtype = (c as { subtype?: string }).subtype ?? c.entity_input?.subtype ?? null;
  return { media_type: c.media_type, subtype };
}

export function PastePreview({ onType }: { onType?: (t: TypeRef | null) => void }) {
  const [text, setText] = useState("");
  const [shown, setShown] = useState<{ pasted: string; candidate: Candidate } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useGo();

  async function preview(input: string) {
    const pasted = input.trim();
    if (!pasted) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/entities/preview", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: pasted.slice(0, 2000) }) });
      const data = (await res.json().catch(() => null)) as { candidates?: Candidate[]; message?: string } | null;
      if (!res.ok) throw new Error(data?.message ?? `Could not read that (${res.status})`);
      const candidate = data?.candidates?.[0];
      if (!candidate) throw new Error("Nothing to show for that. Try a link.");
      setShown({ pasted, candidate });
      onType?.(typeOfCandidate(candidate));
    } catch (e) {
      setShown(null);
      onType?.(null);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const meta = shown ? typeMeta(typeOfCandidate(shown.candidate)) : null;
  return (
    <div className="flex flex-col gap-3">
      <form
        className="paste-field"
        onSubmit={(e) => {
          e.preventDefault();
          void preview(text);
        }}
      >
        <input
          className="field"
          name="paste"
          aria-label="Paste a link, an address, or a recipe"
          placeholder="Paste a link, an address, or a recipe"
          autoComplete="off"
          value={text}
          onChange={(e) => setText(e.target.value)}
          // A paste is the whole gesture: it shows at once.
          onPaste={(e) => {
            const pasted = e.clipboardData.getData("text");
            if (pasted) queueMicrotask(() => void preview(pasted));
          }}
        />
        <button type="submit" className="btn btn-icon" aria-label="Show what it is" disabled={busy || !text.trim()}>
          <Icon name="next" />
        </button>
      </form>
      {busy && <p className="body-small muted" role="status">Reading…</p>}
      {error && <p className="body-small text-error" role="status">{error}</p>}
      {shown && meta && !busy && (
        <div className="type-card" role="region" aria-label={`${meta.label}: ${shown.candidate.title ?? ""}`}>
          <p className="type-label flex items-center gap-1"><Icon name={meta.icon} className="!h-4 !w-4" />{meta.label}</p>
          <p className="title-serif mt-1 text-[22px] leading-tight break-words">{shown.candidate.title ?? shown.pasted}</p>
          {shown.candidate.subtitle && shown.candidate.subtitle !== meta.label && <p className="body-small muted mt-1 break-words">{shown.candidate.subtitle}</p>}
          <p className="mt-3 flex items-center gap-3">
            <button type="button" className="btn btn-filled" onClick={() => navigate(saveAfterSignIn(shown.pasted, shown.candidate))}>Save</button>
            <span className="body-small muted">Sign in, and it's in your Saved.</span>
          </p>
        </div>
      )}
    </div>
  );
}
