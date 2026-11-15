import { useState } from "react";
import { Link } from "../lib/nav";

// A Google Maps shared list from its link (issue #107): the server reads the
// list and settles each place; this shows what came of each one.

interface ListResult {
  collection_id: string;
  list: { title: string; count: number; read: number; truncated: boolean; url: string };
  results: { index: number; name: string; address?: string; status: "added" | "already" | "duplicate" | "unresolved" | "not_reached"; candidates?: { title?: string; subtitle?: string }[] }[];
}

export function MapsListImport({ signedIn }: { signedIn: boolean }) {
  const [url, setUrl] = useState("");
  const [state, setState] = useState<{ phase: "idle" | "running" | "done" | "error"; result?: ListResult; error?: string }>({ phase: "idle" });

  async function run(collectionId?: string) {
    setState((s) => ({ ...s, phase: "running", error: undefined }));
    const res = await fetch("/api/imports/google-maps-list", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: url.trim(), ...(collectionId ? { collection_id: collectionId } : {}) }),
    });
    const body = (await res.json().catch(() => null)) as (ListResult & { message?: string }) | null;
    if (!res.ok || !body) return setState((s) => ({ ...s, phase: "error", error: body?.message ?? `The import failed (${res.status})` }));
    setState({ phase: "done", result: body });
  }

  const r = state.result;
  const count = (status: string) => r?.results.filter((x) => x.status === status).length ?? 0;
  const unresolved = r?.results.filter((x) => x.status === "unresolved") ?? [];
  const notReached = count("not_reached");

  return (
    <section className="flex flex-col gap-3">
      <h1 className="headline-small">Import a Google Maps list</h1>
      <p className="body-medium muted">In Google Maps, open a list you made or follow, choose Share, and paste its link. Each place is matched to its Maps page and added in the list&apos;s order with its notes. Places that cannot be settled are listed for you.</p>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (signedIn && url.trim()) run(); }}>
        <input className="field" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://maps.app.goo.gl/…" aria-label="Google Maps list link" />
        {signedIn ? (
          <button className="btn btn-filled" type="submit" disabled={state.phase === "running" || !url.trim()}>{state.phase === "running" ? "Importing…" : "Import"}</button>
        ) : (
          <Link to="/login?next=/import" className="btn btn-outlined">Sign in to import</Link>
        )}
      </form>
      {state.phase === "running" && <p className="body-medium muted">Reading the list and matching each place. A long list takes up to half a minute.</p>}
      {state.phase === "error" && <p className="body-medium text-error">{state.error}</p>}
      {r && (
        <div className="card flex flex-col gap-2 p-4">
          <p className="font-medium">{r.list.title || "Google Maps list"}</p>
          <p className="text-sm">
            {count("added")} added, {count("already") + count("duplicate")} already present, {unresolved.length} unresolved{notReached ? `, ${notReached} not reached yet` : ""}.{" "}
            <Link to={`/c/${r.collection_id}`}>Open the collection</Link>.
          </p>
          {r.list.truncated && <p className="text-sm muted">The list has {r.list.count} places; the first {r.list.read} were read.</p>}
          {notReached > 0 && (
            <button className="btn btn-tonal self-start" type="button" disabled={state.phase === "running"} onClick={() => run(r.collection_id)}>Continue with the rest</button>
          )}
          {unresolved.length > 0 && (
            <ul className="body-medium muted">
              {unresolved.map((u) => (
                <li key={u.index}>{u.name}{u.address ? `, ${u.address}` : ""}{u.candidates?.length ? `: maybe ${u.candidates.slice(0, 3).map((c) => [c.title, c.subtitle].filter(Boolean).join(", ")).join("; ")}` : ": no match"}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
