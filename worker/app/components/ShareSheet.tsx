import { useState } from "react";
import { collectionPath } from "../lib/urls";
import type { CollectionSummary } from "../lib/types";
import type { SaveResult } from "./AddFlow";

// The share sheet's two parts besides the Add flow (plans/40): the link as
// the phone passed it in, drawn the way iOS draws a link preview, and the
// saved view, where the thing sits in Saved until the person moves it, the
// way Chrome keeps a new bookmark in its default folder until you pick one.

/** What the host passed in that a link preview shows. */
export interface SharedLink {
  url?: string;
  title?: string;
  description?: string;
  og?: Record<string, string>;
}

/** The fields a preview draws from what was passed in: og: tags first, then the page's plain title and description. */
export function previewOf(link: SharedLink) {
  if (!link.url) return null;
  let u: URL;
  try {
    u = new URL(link.url);
  } catch {
    return null;
  }
  const og = link.og ?? {};
  const raw = og["og:image:secure_url"] ?? og["og:image"] ?? og["og:image:url"] ?? og["twitter:image"];
  let image: string | null = null;
  if (raw) {
    try {
      const abs = new URL(raw.startsWith("//") ? `https:${raw}` : raw, u);
      if (abs.protocol === "https:" || abs.protocol === "http:") image = abs.toString();
    } catch {
      image = null;
    }
  }
  return {
    url: u.toString(),
    domain: u.hostname.replace(/^www\./, ""),
    title: (og["og:title"] ?? link.title ?? "").trim() || null,
    description: (og["og:description"] ?? link.description ?? "").trim() || null,
    site: (og["og:site_name"] ?? "").trim() || null,
    image,
  };
}

/** The link as the phone passed it in, drawn the way iOS draws one: the picture, the title, the description, and the site. */
export function LinkPreviewCard({ link }: { link: SharedLink }) {
  const p = previewOf(link);
  const [broken, setBroken] = useState(false);
  if (!p) return null;
  return (
    <figure className="link-preview" title={p.url}>
      {p.image && !broken && <img src={p.image} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />}
      <figcaption className="lp-text">
        <span className="lp-title">{p.title ?? p.domain}</span>
        {p.description && <span className="lp-desc">{p.description}</span>}
        <span className="lp-domain">{p.site && p.site.toLowerCase() !== p.domain ? `${p.site} · ${p.domain}` : p.domain}</span>
      </figcaption>
    </figure>
  );
}

interface Placed {
  collectionId: string;
  /** Each thing, with its item where it is now; `ours` when this share put it there, so moving it takes it out again. */
  items: { item_id: string; entity_id: string; ours: boolean }[];
}

/**
 * After the save: where the thing is (Saved, at first), a picker to put it
 * somewhere else, and a note and tags for it. Picking a collection moves
 * what this share added; a thing that was already there before stays, and
 * is added to the new place too. The note and tags are written when a field
 * is left and before the sheet closes, and travel when the thing moves.
 */
export function ShareSaved({ result, collections, origin, send }: { result: SaveResult; collections: CollectionSummary[]; origin: string; send: (m: Record<string, unknown>) => void }) {
  const editable = collections.filter((c) => c.role === "admin" || c.role === "edit");
  const ordered = [...editable].sort((a, b) => Number(b.kind === "saved") - Number(a.kind === "saved") || b.updated_at.localeCompare(a.updated_at));
  const [placed, setPlaced] = useState<Placed>(() => ({ collectionId: result.collectionId, items: result.items.map((i) => ({ item_id: i.item_id, entity_id: i.entity_id, ours: i.status === "added" })) }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  const [note, setNote] = useState("");
  const [tags, setTags] = useState("");
  // What has been written to the items where they are now, so a field left unchanged writes nothing.
  const [written, setWritten] = useState({ note: "", tags: "" });
  const [wrote, setWrote] = useState(false);
  const here = editable.find((c) => c.id === placed.collectionId) ?? null;
  const name = (c: CollectionSummary | null) => (!c ? result.name : c.kind === "saved" ? "Saved" : c.title);
  const path = here ? collectionPath(here) : result.path;
  const added = placed.items.some((i) => i.ours);

  const tagList = (t: string) => t.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);

  /**
   * Writes the note and tags to the items where they are now. What this share
   * added takes them as given; a thing that was already there keeps its own
   * tags and gains these, and takes the note only when one was written.
   */
  async function write(at: Placed = placed, force = false): Promise<boolean> {
    const noteChanged = force ? Boolean(note.trim()) : note !== written.note;
    const tagsChanged = force ? tagList(tags).length > 0 : tags !== written.tags;
    if (!noteChanged && !tagsChanged) return true;
    const ours = at.items.filter((i) => i.ours && i.item_id).map((i) => i.item_id);
    const theirs = at.items.filter((i) => !i.ours && i.item_id).map((i) => i.item_id);
    const calls: Record<string, unknown>[] = [];
    if (ours.length) calls.push({ item_ids: ours, ...(noteChanged ? { note: note.trim() || null } : {}), ...(tagsChanged ? { tags: tagList(tags) } : {}) });
    if (theirs.length && ((noteChanged && note.trim()) || (tagsChanged && tagList(tags).length))) calls.push({ item_ids: theirs, ...(noteChanged && note.trim() ? { note: note.trim() } : {}), ...(tagsChanged && tagList(tags).length ? { add_tags: tagList(tags) } : {}) });
    try {
      for (const body of calls) {
        const r = await fetch(`/api/collections/${at.collectionId}/items/update`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        if (!r.ok) throw new Error(String(r.status));
      }
      setWritten({ note, tags });
      if (calls.length) setWrote(true);
      return true;
    } catch {
      setError("Could not save the note and tags. Try again.");
      return false;
    }
  }

  /** Closes the sheet, or opens the app, after the note and tags are written. */
  async function finish(message: Record<string, unknown>) {
    setBusy(true);
    const ok = await write();
    setBusy(false);
    if (ok) send(message);
  }

  async function place(to: string) {
    if (to === placed.collectionId || busy) return;
    setBusy(true);
    setError(null);
    // What is written travels with what this share added; write it first so the move carries it.
    if (!(await write())) {
      setBusy(false);
      return;
    }
    try {
      const ours = placed.items.filter((i) => i.ours && i.item_id);
      const theirs = placed.items.filter((i) => !(i.ours && i.item_id));
      const next: Placed["items"] = [];
      if (ours.length) {
        // What this share added moves: out of where it is, into the new place.
        const r = await fetch(`/api/collections/${placed.collectionId}/items/move`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ item_ids: ours.map((i) => i.item_id), to }) });
        if (!r.ok) throw new Error(String(r.status));
        const d = (await r.json()) as { moved: { id: string; entity: { id: string } }[] };
        const by = new Map(d.moved.map((m) => [m.entity.id, m.id]));
        // A thing the new place already held isn't this share's there.
        for (const i of ours) next.push({ item_id: by.get(i.entity_id) ?? "", entity_id: i.entity_id, ours: by.has(i.entity_id) });
      }
      if (theirs.length) {
        // What was already somewhere before this share stays there, and is added here too.
        const r = await fetch(`/api/collections/${to}/items`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: theirs.map((i) => ({ entity_id: i.entity_id })) }) });
        if (!r.ok) throw new Error(String(r.status));
        const d = (await r.json()) as { results: { status: string; item_id?: string | null; entity_id?: string }[] };
        for (const res of d.results) if (res.entity_id) next.push({ item_id: res.item_id ?? "", entity_id: res.entity_id, ours: res.status === "added" });
      }
      const now = { collectionId: to, items: next };
      setPlaced(now);
      setMoved(true);
      // A thing added to the new place, rather than moved there, gets the note and tags written again.
      if (theirs.length) await write({ collectionId: to, items: now.items.filter((i) => theirs.some((t) => t.entity_id === i.entity_id)) }, true);
    } catch {
      setError("Could not move it there. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Where it is, as an iOS settings row: the label, the value, and the menu chevrons; the native picker lies over the row, so a tap opens iOS's own menu. */}
      <div>
        <div className="ios-group">
          <label className="ios-row">
            <span className="ios-row-label">Collection</span>
            <span className="ios-row-value">{busy ? "Moving…" : name(here)}</span>
            <svg className="ios-row-chevrons" viewBox="0 0 10 16" aria-hidden="true"><path d="M1.5 6 5 2.5 8.5 6M1.5 10 5 13.5 8.5 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <select className="ios-row-select" aria-label="Collection" aria-describedby="share-place-note" value={placed.collectionId} onChange={(e) => void place(e.target.value)} disabled={busy}>
              {ordered.map((c) => (
                <option key={c.id} value={c.id}>{name(c)}</option>
              ))}
            </select>
          </label>
        </div>
        <p id="share-place-note" className="ios-footnote">{moved ? `Moved to ${name(here)}.` : added ? `Saved to ${name(here)}.` : `Already in ${name(here)}.`} Pick a collection to move it there.</p>
      </div>
      <label className="flex flex-col gap-1">
        <span className="field-label">Note</span>
        <textarea className="field margin-note" rows={3} maxLength={5000} value={note} placeholder="Why you kept it" onChange={(e) => setNote(e.target.value)} onBlur={() => void write()} disabled={busy} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="field-label">Tags, separated by commas</span>
        <input className="field" value={tags} placeholder="to try, brunch, seattle" autoComplete="off" autoCapitalize="none" onChange={(e) => setTags(e.target.value)} onBlur={() => void write()} disabled={busy} />
        {wrote && note === written.note && tags === written.tags && <span className="body-small muted">Note and tags saved</span>}
      </label>
      {error && <p className="body-medium text-error">{error}</p>}
      <div className="flex gap-2">
        {path && <button type="button" className="btn btn-filled" disabled={busy} onClick={() => void finish({ type: "open", url: `${origin}${path}` })}>Open in Menagerie</button>}
        <button type="button" className="btn btn-tonal" disabled={busy} onClick={() => void finish({ type: "done", added: placed.items.filter((i) => i.ours).length, name: name(here), path })}>Done</button>
      </div>
    </div>
  );
}
