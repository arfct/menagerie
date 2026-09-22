import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { Route } from "./+types/import";
import { apiCall } from "../lib/api.server";
import type { Entity } from "../lib/types";

// Ephemeral link import: the fragment is decoded in the browser and the
// bytes are stored through the API. The fragment never reaches a server
// (plans/02, Ephemeral link).

export function meta() {
  return [{ title: "Import · Collections" }, { name: "robots", content: "noindex" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = await apiCall(context, request, "/me");
  return { signedIn: me.ok };
}

export default function Import({ loaderData }: Route.ComponentProps) {
  const [state, setState] = useState<{ phase: "idle" | "decoding" | "preview" | "saving" | "done" | "error"; title?: string; mediaType?: string; subtype?: string | null; body?: string; error?: string; entity?: Entity }>({ phase: "idle" });
  const [input, setInput] = useState("");
  const navigate = useNavigate();

  async function decode(fragment: string) {
    setState({ phase: "decoding" });
    try {
      const { decodeLink, textOf } = await import("@collections/renderers/link");
      const link = await decodeLink(fragment);
      setState({ phase: "preview", title: link.title, mediaType: link.mediaType, subtype: link.subtype, body: textOf(link.bytes) });
    } catch (e) {
      setState({ phase: "error", error: (e as Error).message });
    }
  }

  useEffect(() => {
    // Decode after paint so the first render is the empty form, not a state change inside the effect.
    if (window.location.hash.length > 1) {
      const t = setTimeout(() => decode(window.location.hash), 0);
      return () => clearTimeout(t);
    }
  }, []);

  async function save() {
    setState((s) => ({ ...s, phase: "saving" }));
    const res = await fetch("/api/entities", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ media_type: state.mediaType, subtype: state.subtype ?? undefined, body: state.body, title: state.title || undefined }),
    });
    if (!res.ok) return setState((s) => ({ ...s, phase: "error", error: `Could not store (${res.status})` }));
    const entity = (await res.json()) as Entity;
    setState((s) => ({ ...s, phase: "done", entity }));
    navigate(`/e/${entity.id}`);
  }

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-6">
      <h1 className="text-2xl font-semibold">Import a link</h1>
      <p className="text-sm muted">Paste an itty-bitty or Collections ephemeral link. It is decoded here in your browser.</p>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); try { decode(new URL(input).hash); } catch { decode(input); } }}>
        <input className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="https://…/#Title/…" aria-label="Link" />
        <button className="btn" type="submit">Decode</button>
      </form>
      {state.phase === "decoding" && <p className="text-sm muted">Decoding…</p>}
      {state.phase === "error" && <p className="text-sm" style={{ color: "var(--danger)" }}>{state.error}</p>}
      {(state.phase === "preview" || state.phase === "saving") && (
        <div className="card flex flex-col gap-2 p-4">
          <p className="font-medium">{state.title || "Untitled"}</p>
          <p className="text-xs muted">{state.mediaType}{state.subtype ? `; ${state.subtype}` : ""} · {state.body?.length} characters</p>
          <pre className="max-h-48 overflow-auto text-xs" style={{ whiteSpace: "pre-wrap" }}>{state.body?.slice(0, 2000)}</pre>
          {loaderData.signedIn ? (
            <button className="btn btn-primary self-start" type="button" disabled={state.phase === "saving"} onClick={save}>Save to my things</button>
          ) : (
            <Link to={`/login?next=/import`} className="btn self-start no-underline">Sign in to save</Link>
          )}
        </div>
      )}
    </main>
  );
}
