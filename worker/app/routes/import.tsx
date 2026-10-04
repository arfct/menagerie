import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { Route } from "./+types/import";
import { apiCall } from "../lib/api.server";
import { parseTakeout, takeoutItems } from "../lib/takeout";
import type { CollectionSummary, Entity } from "../lib/types";

// Ephemeral link import: the fragment is decoded in the browser and the
// bytes are stored through the API. The fragment never reaches a server
// (plans/02, Ephemeral link).

export function meta() {
  return [{ title: "Import · Menagerie" }, { name: "robots", content: "noindex" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = await apiCall(context, request, "/me");
  const mine = me.ok ? await apiCall<{ items: CollectionSummary[] }>(context, request, "/collections") : null;
  return { signedIn: me.ok, collections: mine?.ok ? mine.data.items.filter((c) => c.role === "admin" || c.role === "edit") : [] };
}

export default function Import({ loaderData }: Route.ComponentProps) {
  const [state, setState] = useState<{ phase: "idle" | "decoding" | "preview" | "saving" | "done" | "error"; title?: string; mediaType?: string; subtype?: string | null; body?: string; error?: string; entity?: Entity }>({ phase: "idle" });
  const [input, setInput] = useState("");
  const navigate = useNavigate();

  async function decode(fragment: string) {
    setState({ phase: "decoding" });
    try {
      const { decodeLink, textOf } = await import("@menagerie/renderers/link");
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
    <main className="page flex max-w-2xl flex-col gap-8">
      <TakeoutImport signedIn={loaderData.signedIn} collections={loaderData.collections} />
      <section className="flex flex-col gap-4">
      <h1 className="headline-small">Import a link</h1>
      <p className="body-medium muted">Paste an itty-bitty or Menagerie ephemeral link. It is decoded here in your browser.</p>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); try { decode(new URL(input).hash); } catch { decode(input); } }}>
        <input className="field" value={input} onChange={(e) => setInput(e.target.value)} placeholder="https://…/#Title/…" aria-label="Link" />
        <button className="btn btn-tonal" type="submit">Decode</button>
      </form>
      {state.phase === "decoding" && <p className="body-medium muted">Decoding…</p>}
      {state.phase === "error" && <p className="body-medium text-error">{state.error}</p>}
      {(state.phase === "preview" || state.phase === "saving") && (
        <div className="card flex flex-col gap-2 p-4">
          <p className="font-medium">{state.title || "Untitled"}</p>
          <p className="text-xs muted">{state.mediaType}{state.subtype ? `; ${state.subtype}` : ""} · {state.body?.length} characters</p>
          <pre className="max-h-48 overflow-auto text-xs" style={{ whiteSpace: "pre-wrap" }}>{state.body?.slice(0, 2000)}</pre>
          {loaderData.signedIn ? (
            <button className="btn btn-filled self-start" type="button" disabled={state.phase === "saving"} onClick={save}>Save to my things</button>
          ) : (
            <Link to={`/login?next=/import`} className="btn btn-outlined self-start">Sign in to save</Link>
          )}
        </div>
      )}
      </section>
    </main>
  );
}

interface AddResult { added: unknown[]; skipped: string[]; unresolved: { index: number; candidates: { title?: string; subtitle?: string; entity_id?: string; entity_input?: unknown }[] }[] }

function TakeoutImport({ signedIn, collections }: { signedIn: boolean; collections: CollectionSummary[] }) {
  const [rows, setRows] = useState<ReturnType<typeof parseTakeout>>([]);
  const [fileName, setFileName] = useState("");
  const [target, setTarget] = useState("__new__");
  const [title, setTitle] = useState("");
  const [progress, setProgress] = useState<{ phase: "idle" | "running" | "done" | "error"; added: number; skipped: number; unresolved: { title: string; candidates: { title?: string; subtitle?: string }[] }[]; collectionId?: string; error?: string }>({ phase: "idle", added: 0, skipped: 0, unresolved: [] });

  async function onFile(f: File | undefined) {
    if (!f) return;
    setFileName(f.name);
    const parsed = parseTakeout(await f.text());
    setRows(parsed);
    if (!title) setTitle(f.name.replace(/\.csv$/i, ""));
  }

  async function run() {
    setProgress({ phase: "running", added: 0, skipped: 0, unresolved: [] });
    let collectionId = target;
    if (target === "__new__") {
      const res = await fetch("/api/collections", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: title || "Imported places", visibility: "private" }) });
      if (!res.ok) return setProgress((p) => ({ ...p, phase: "error", error: "Could not create the collection" }));
      collectionId = ((await res.json()) as { id: string }).id;
    }
    const items = takeoutItems(rows);
    let added = 0, skipped = 0;
    const unresolved: { title: string; candidates: { title?: string; subtitle?: string }[] }[] = [];
    for (let i = 0; i < items.length; i += 50) {
      const batch = items.slice(i, i + 50);
      const res = await fetch(`/api/collections/${collectionId}/items`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: batch }) });
      if (!res.ok) return setProgress((p) => ({ ...p, phase: "error", error: `Batch failed (${res.status})` }));
      const r = (await res.json()) as AddResult;
      added += r.added.length;
      skipped += r.skipped.length;
      for (const u of r.unresolved) unresolved.push({ title: rows[i + u.index]?.title ?? "?", candidates: u.candidates });
      setProgress({ phase: "running", added, skipped, unresolved, collectionId });
    }
    setProgress({ phase: "done", added, skipped, unresolved, collectionId });
  }

  return (
    <section className="flex flex-col gap-3">
      <h1 className="headline-small">Import Google Maps saved places</h1>
      <p className="body-medium muted">Export from <a href="https://takeout.google.com" rel="noopener noreferrer" target="_blank">Google Takeout</a>, choose Maps (your places) or Saved, and pick the CSV for one list. Each row is matched to a place by name and its Maps link; rows that cannot be settled are listed for you.</p>
      <input className="field" type="file" accept=".csv,text/csv" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Takeout CSV" />
      {rows.length > 0 && (
        <div className="card flex flex-col gap-3 p-4">
          <p className="text-sm">{fileName}: {rows.length} rows. First: {rows.slice(0, 3).map((r) => r.title).filter(Boolean).join(", ")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-sm" htmlFor="takeout-target">Add to</label>
              <select id="takeout-target" className="field" value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="__new__">A new collection</option>
                {collections.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </div>
            {target === "__new__" && (
              <div>
                <label className="text-sm" htmlFor="takeout-title">New collection title</label>
                <input id="takeout-title" className="field" value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
            )}
          </div>
          {signedIn ? (
            <button className="btn btn-filled self-start" type="button" disabled={progress.phase === "running"} onClick={run}>{progress.phase === "running" ? "Importing…" : `Import ${rows.length} places`}</button>
          ) : (
            <Link to="/login?next=/import" className="btn btn-outlined self-start">Sign in to import</Link>
          )}
          {progress.phase !== "idle" && (
            <p className="text-sm">
              {progress.added} added, {progress.skipped} already present, {progress.unresolved.length} unresolved.
              {progress.collectionId && <> <Link to={`/c/${progress.collectionId}`}>Open the collection</Link>.</>}
              {progress.error && <span className="text-error"> {progress.error}</span>}
            </p>
          )}
          {progress.unresolved.length > 0 && (
            <ul className="body-medium muted">
              {progress.unresolved.slice(0, 50).map((u, i) => <li key={i}>{u.title}{u.candidates.length ? `: maybe ${u.candidates.slice(0, 3).map((c) => c.title).join(", ")}` : ""}</li>)}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
