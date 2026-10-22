import { useEffect, useState, type FormEvent } from "react";
import { collectionPath } from "../lib/urls";
import type { CollectionSummary, Marks } from "../lib/types";
import { CoverMosaic } from "./Cover";
import { Icon } from "./Icon";
import { MarkToggles } from "./MarkToggles";
import { Popover } from "./Popover";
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

/**
 * The link as the phone passed it in, drawn the way iOS draws one: the
 * picture, the title, the description, and the site. With `onBrowse` the
 * card is a button that shows the page inside the sheet (plans/41).
 */
export function LinkPreviewCard({ link, onBrowse }: { link: SharedLink; onBrowse?: (url: string) => void }) {
  const p = previewOf(link);
  const [broken, setBroken] = useState(false);
  if (!p) return null;
  const body = (
    <>
      {p.image && !broken && <img src={p.image} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />}
      <span className="lp-text">
        <span className="lp-title">{p.title ?? p.domain}</span>
        {p.description && <span className="lp-desc">{p.description}</span>}
        <span className="lp-domain">
          <span className="lp-domain-text">{p.site && p.site.toLowerCase() !== p.domain ? `${p.site} · ${p.domain}` : p.domain}</span>
          {onBrowse && <svg className="lp-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1.5 1.5 6.5 7l-5 5.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
        </span>
      </span>
    </>
  );
  return onBrowse ? (
    <button type="button" className="link-preview link-preview-button" title={p.url} aria-label={`View ${p.title ?? p.domain} on ${p.domain}`} onClick={() => onBrowse(p.url)}>{body}</button>
  ) : (
    <figure className="link-preview" title={p.url}>{body}</figure>
  );
}

interface Placed {
  collectionId: string;
  /** Each thing, with its item where it is now; `ours` when this share put it there, so moving it takes it out again. */
  items: { item_id: string; entity_id: string; ours: boolean }[];
}

/**
 * After the save: the options card (plans/41), with where the thing is
 * (Saved, at first) and a picker to put it somewhere else, a note, and a row
 * of what else to keep: tags, which add their row, and the person's marks. Picking a collection moves
 * what this share added; a thing that was already there before stays, and
 * is added to the new place too. The note and tags are written when a field
 * is left and before the sheet closes, and travel when the thing moves.
 */
export function ShareSaved({ result, collections, origin, send }: { result: SaveResult; collections: CollectionSummary[]; origin: string; send: (m: Record<string, unknown>) => void }) {
  // Collections made from the sheet join the list the page loaded with.
  const [made, setMade] = useState<CollectionSummary[]>([]);
  const editable = [...made, ...collections].filter((c) => c.role === "admin" || c.role === "edit");
  const ordered = [...editable].sort((a, b) => Number(b.kind === "saved") - Number(a.kind === "saved") || b.updated_at.localeCompare(a.updated_at));
  const [placed, setPlaced] = useState<Placed>(() => ({ collectionId: result.collectionId, items: result.items.map((i) => ({ item_id: i.item_id, entity_id: i.entity_id, ours: i.status === "added" })) }));
  const [busy, setBusy] = useState<"moving" | "creating" | false>(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  // A new collection's name, kept while the grid is closed, so one that failed to save needn't be typed again.
  const [draft, setDraft] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [tags, setTags] = useState("");
  // What has been written to the items where they are now, so a field left unchanged writes nothing.
  const [written, setWritten] = useState({ note: "", tags: "" });
  const [wrote, setWrote] = useState(false);
  const [showTags, setShowTags] = useState(false);
  // The marks row speaks the thing's type ("Want to go" for a place); the person's marks on it load once.
  const first = result.items[0];
  const thing = first?.media_type ? { id: first.entity_id, media_type: first.media_type, subtype: first.subtype } : null;
  const [marks, setMarks] = useState<Marks | null>(null);
  useEffect(() => {
    if (!thing) return;
    let gone = false;
    fetch(`/api/entities/${thing.id}/marks`, { credentials: "same-origin" })
      .then((r) => (r.ok ? (r.json() as Promise<Marks>) : null))
      .then((m) => !gone && m && setMarks(m))
      .catch(() => undefined);
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thing?.id]);
  const here = editable.find((c) => c.id === placed.collectionId) ?? null;
  const name = (c: CollectionSummary | null) => (!c ? result.name : c.kind === "saved" ? "Saved" : c.title);
  const path = here ? collectionPath(here) : result.path;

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
    setBusy("moving");
    const ok = await write();
    setBusy(false);
    if (ok) send(message);
  }

  async function place(to: string) {
    if (to === placed.collectionId || busy) return;
    setBusy("moving");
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
      // A thing added to the new place, rather than moved there, gets the note and tags written again.
      if (theirs.length) await write({ collectionId: to, items: now.items.filter((i) => theirs.some((t) => t.entity_id === i.entity_id)) }, true);
    } catch {
      setError("Could not move it there. Try again.");
    } finally {
      setBusy(false);
    }
  }

  /**
   * A collection named in the picker, then the move into it as any pick
   * makes. It declares the thing's type when everything shared is one type,
   * as the Add flow's new typed collection does (plans/15); a mix stays open.
   */
  async function create(title: string): Promise<void> {
    if (busy) return;
    setBusy("creating");
    setError(null);
    const one = first?.media_type && result.items.every((i) => i.media_type === first.media_type && i.subtype === first.subtype) ? first : null;
    let created: CollectionSummary;
    try {
      const r = await fetch("/api/collections", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ title, visibility: "private", ...(one ? { item_type: one.media_type, ...(one.subtype ? { item_subtype: one.subtype } : {}) } : {}) }) });
      if (!r.ok) {
        const e = (await r.json().catch(() => null)) as { message?: string } | null;
        setError(e?.message ? `Could not create the collection: ${e.message}` : "Could not create the collection. Try again.");
        return;
      }
      created = (await r.json()) as CollectionSummary;
    } catch {
      setError("Could not create the collection. Try again.");
      return;
    } finally {
      setBusy(false);
    }
    setMade((m) => [created, ...m]);
    setDraft(null);
    // This render's busy is still false, so the move goes ahead.
    await place(created.id);
  }

  return (
    <>
      {/* The options, one floating card: where it is, a note, and a row of what else to keep (plans/41). */}
      <section className="save-options" aria-label="Where and how it's kept">
        {/* An iOS settings row; a tap opens the collections as a grid of covers, where a pick moves the thing (plans/40). */}
        <Popover
          label="Collections"
          triggerLabel={`Collection: ${name(here)}`}
          triggerClassName="ios-row"
          className="collection-picker"
          align="center"
          disabled={Boolean(busy)}
          open={picking}
          onOpenChange={setPicking}
          trigger={
            <>
              <span className="ios-row-label">Collection</span>
              <span className="ios-row-value">{busy === "creating" ? "Creating…" : busy ? "Moving…" : name(here)}</span>
              <svg className="ios-row-chevrons" viewBox="0 0 10 16" aria-hidden="true"><path d="M1.5 6 5 2.5 8.5 6M1.5 10 5 13.5 8.5 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </>
          }
        >
          <CollectionGrid
            collections={ordered}
            current={placed.collectionId}
            name={name}
            onPick={(id) => {
              setPicking(false);
              void place(id);
            }}
            draft={draft}
            onDraft={setDraft}
            onCreate={(title) => {
              setPicking(false);
              void create(title);
            }}
          />
        </Popover>
        <textarea className="opt-note margin-note" aria-label="Note" rows={2} maxLength={5000} value={note} placeholder="Add a note" onChange={(e) => setNote(e.target.value)} onBlur={() => void write()} disabled={Boolean(busy)} />
        {showTags && (
          <label className="opt-row">
            <Icon name="tag" className="opt-row-icon" />
            <input aria-label="Tags, separated by commas" value={tags} placeholder="Tags, separated by commas" autoComplete="off" autoCapitalize="none" autoFocus={!tags} onChange={(e) => setTags(e.target.value)} onBlur={() => void write()} disabled={Boolean(busy)} />
          </label>
        )}
        {/* What else to keep, each a button; one that needs a field adds its row above. */}
        <div className="opt-chips">
          <button type="button" className="btn item-action" aria-pressed={showTags} onClick={() => setShowTags((v) => !v || Boolean(tags.trim()))}><Icon name="tag" />Tags</button>
          {thing && <MarkToggles entity={thing} marks={marks} />}
        </div>
      </section>
      {wrote && note === written.note && tags === written.tags && <p className="body-small muted px-1">Note and tags saved</p>}
      {error && <p className="body-medium text-error px-1">{error}</p>}
      {/* At the bottom of the sheet, whatever scrolls above. */}
      <footer className="share-footer">
        {path && <button type="button" className="btn btn-tonal grow" disabled={Boolean(busy)} onClick={() => void finish({ type: "open", url: `${origin}${path}` })}>Open in Menagerie</button>}
        <button type="button" className="btn btn-filled grow" disabled={Boolean(busy)} onClick={() => void finish({ type: "done", added: placed.items.filter((i) => i.ours).length, name: name(here), path })}>Done</button>
      </footer>
    </>
  );
}

/**
 * The collections as tiles, three across in the sheet's width: each its
 * cover mosaic, as the collections grid draws it, over its name, Saved
 * first after the tile that makes a new collection (named where the tile
 * was), the one the thing is in checked.
 */
function CollectionGrid({ collections, current, name, draft, onDraft, onPick, onCreate }: { collections: CollectionSummary[]; current: string; name: (c: CollectionSummary) => string; draft: string | null; onDraft: (title: string | null) => void; onPick: (id: string) => void; onCreate: (title: string) => void }) {
  function submit(e: FormEvent) {
    e.preventDefault();
    const t = draft?.trim();
    if (t) onCreate(t);
  }
  return (
    <ul className="cp-grid" aria-label="Collections">
      {/* New collection first, as iOS's Add to Album puts New Album, so it's never a scroll away. */}
      {draft === null ? (
        <li>
          <button type="button" className="cp-tile" onClick={() => onDraft("")}>
            <span className="cp-cover cp-new" aria-hidden><Icon name="add" /></span>
            <span className="cp-title">New collection</span>
          </button>
        </li>
      ) : (
        // The name in place of the tile, across the row; left empty, it goes back to the tile.
        <li className="cp-name">
          <form onSubmit={submit}>
            <input value={draft} placeholder="New collection name" aria-label="New collection name" maxLength={200} autoFocus autoComplete="off" enterKeyHint="done" onChange={(e) => onDraft(e.target.value)} onBlur={() => !draft.trim() && onDraft(null)} />
            <button type="submit" className="btn btn-filled btn-sm" disabled={!draft.trim()}>Create</button>
          </form>
        </li>
      )}
      {collections.map((c) => (
        <li key={c.id}>
          <button type="button" className="cp-tile" aria-current={c.id === current ? "true" : undefined} onClick={() => onPick(c.id)}>
            <span className="cp-cover">
              <CoverMosaic previews={c.previews} />
              {c.id === current && <span className="cp-check" aria-hidden><Icon name="check" /></span>}
            </span>
            <span className="cp-title">{name(c)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
