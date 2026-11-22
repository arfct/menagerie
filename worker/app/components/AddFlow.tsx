import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Link, useGo } from "../lib/nav";
import { afterWrite } from "../lib/queries";
import { Icon } from "./Icon";
import { DraftDrawing, Renderer } from "./Renderer";
import { loadFrom } from "../lib/madeFrom";
import { entries as catalogEntries } from "@menagerie/spec/catalog";
import { useSnackbar } from "./Snackbar";
import registry from "@menagerie/renderers/renderers.json";
import { makers } from "@menagerie/renderers/registry";
import type { Draft, MadeFrom } from "@menagerie/renderers/index";
import { sameType, TYPE_OPTIONS, typeFromKey, typeKey, typeLabel, typeMeta, type Candidate, type CollectionSummary, type IconName, type LinkJoin, type TypeRef } from "../lib/types";
import { collectionPath, entityPath } from "../lib/urls";
import { ACCEPT, textType } from "../lib/file-types";
import { useSeen } from "../lib/seen";
import { takePending } from "../lib/pending";

/** The line at a person's first save (#127): once per account, in the save's confirmation. */
export const FIRST_SAVE_LINE = "Saved. Things you save live in Saved. Make a collection when you want to order them and share.";

// The Add flow (plans/09, Add; plans/10, Structure; plans/11), as one
// composer box wherever it appears: the popover behind every plus, the Add
// page, and the share sheet. Like a message box, every control lives in it:
// the type picker top left (anything, a note, a type to make, or a type to
// look for), Add top right, the message in the middle, the less frequent
// actions (upload, photo, paste, import) bottom left, and where the save
// goes bottom right. Candidates, the picker for several, and the snackbar
// follow as before. The "composer" variant also takes files dropped
// anywhere on the page.

const MAX_BYTES = 25 * 1024 * 1024;
/** The types a person can make here: every renderer with an edit mode. */
const MAKERS = makers(registry);

function toBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** A file as a candidate: photos as their bytes; notes, map data, a small site, and contact cards as text. */
async function fileCandidate(f: File): Promise<Candidate> {
  if (f.size > MAX_BYTES) throw new Error(`${f.name} is over 25 MB.`);
  const named = f.name.replace(/\.[^.]+$/, "");
  const title = !named || /^image$/i.test(named) ? "Pasted image" : named;
  const size = f.size >= 1e6 ? `${(f.size / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1e3))} KB`;
  if (f.type.startsWith("image/") && f.type !== "image/svg+xml") {
    return { media_type: f.type, confidence: 1, title, subtitle: `Photo · ${size}`, entity_input: { media_type: f.type, bytes_base64: await toBase64(f), title } };
  }
  const media_type = textType(f.name, f.type);
  if (media_type) {
    return { media_type, confidence: 1, title, subtitle: size, entity_input: { media_type, body: await f.text(), title } };
  }
  throw new Error(`${f.name}: Menagerie can't save this type of file. A font or a route saves as a link to its page.`);
}

/** The field's prompt, in the words of the type being added. */
function placeholderFor(t: TypeRef | null): string {
  if (!t) return "Paste a link, drop a photo, or type anything";
  const m = typeMeta(t);
  switch (m.key) {
    case "place": return "Type a place, or paste a map link";
    case "recipe": return "Paste a recipe link, or type a dish";
    case "link": return "Paste a link";
    case "text": return "Paste or type a note";
    case "image": return "Paste an image link, or attach a photo";
    case "palette": return "Paste colors, such as #1f5a3f #eceee4";
    case "marble": return "Paste a link, or make one below";
    case "contact": return "Add one below, or drop a .vcf card";
    case "font": return "Paste a typeface's page, such as fonts.google.com/specimen/Inter";
    case "trail": return "Paste a route's page on AllTrails, Strava, or Komoot";
    case "book": return "Type a book's name or ISBN, or paste its link";
    case "film": return "Type a film's name, or paste its link";
    case "music": return "Type an album or a song, or paste its link";
    case "app": return "Type an app's name, or paste its App Store link";
    default: return `Paste a link to a ${m.label.toLowerCase()}, or type its name`;
  }
}

/** Set by the collection page; the global Add defaults to the collection last open. */
export const LAST_OPEN_KEY = "menagerie:last-collection";

type Phase = { kind: "field" } | { kind: "resolving" } | { kind: "pick"; candidates: Candidate[]; chosen: Set<number> } | { kind: "joined"; candidate: Candidate } | { kind: "saving" };

/** At most this many links make one thing (plans/69). */
const MAX_JOINED = 10;

/** The links in the field when it holds two or more and nothing else, one per line (plans/69). */
export function linesOfLinks(text: string): string[] | null {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2 || lines.length > MAX_JOINED) return null;
  return lines.every((l) => /^https?:\/\/\S+$/i.test(l)) ? lines : null;
}

/** Each link's state, in words (plans/69, decision 7). */
const LINK_STATE: Record<LinkJoin["state"], string> = {
  joined: "Joined",
  unrecognized: "Kept as a link",
  conflict: "Another thing",
  title_mismatch: "Title doesn't match",
  title_unread: "No title to check",
};

/** Whether a link goes onto the thing that is made: one that joined, or one no source recognizes. */
const kept = (a: LinkJoin) => a.state === "joined" || a.state === "unrecognized";

const confidenceWord = (c: number) => (c >= 0.9 ? "exact" : c >= 0.6 ? "likely" : "possible");

/** What a save landed in, for a host that shows its own result (plans/16). */
/** What a save did: how many were new, where they went, and each item it placed or found there (plans/40). */
export interface SaveResult {
  added: number;
  name: string;
  path: string | null;
  collectionId: string;
  items: { item_id: string; entity_id: string; status: "added" | "already" | "duplicate"; media_type: string; subtype: string | null }[];
}

/** What a host already has of the page it shares (plans/10, step 3): sent with the URL so a bot wall does not cost the save its title and image. */
export interface PageHint { url?: string; title?: string; description?: string; site_name?: string; canonical_url?: string; og?: Record<string, string>; jsonld?: unknown[]; image?: string }

export function AddFlow({ collections, inCollection, section = null, initial = "", initialFiles, initialPage, onDone, variant = "inline", make = null, from = null, startWithMaker = false, announce = true, bare = false, resolveInitial = true, pending = false }: { /** Saves what a signed-out visitor pasted before signing in (#126; lib/pending.ts). */ pending?: boolean; /** False puts `initial` in the field without looking it up (plans/52: dropped text). */ resolveInitial?: boolean; collections: CollectionSummary[]; inCollection?: CollectionSummary | null; /** The section of inCollection to add to (plans/30); null is the default. */ section?: string | null; initial?: string; initialFiles?: File[]; initialPage?: PageHint | null; onDone?: (result: SaveResult) => void; variant?: "composer" | "inline"; make?: string | null; /** The thing a type made from things is made from (plans/58): its editor gets it, and its credits when the type asks, as `params.from`. */ from?: string | null; startWithMaker?: boolean; /** False when the host shows the result itself, as the share sheet does. */ announce?: boolean; /** Only the flow's progress, errors, and pick list: the host draws the rest, as the share sheet does (plans/41). */ bare?: boolean }) {
  const [text, setText] = useState(initial);
  const [phase, setPhase] = useState<Phase>({ kind: "field" });
  const [error, setError] = useState<string | null>(null);
  // Where a save goes unless the person says otherwise: the collection this
  // flow is inside, else the one they had open last, else Saved.
  const [target, setTarget] = useState<string>(() => {
    if (inCollection) return inCollection.id;
    const canHold = (id: string | null) => Boolean(id && collections.some((c) => c.id === id && (c.role === "admin" || c.role === "edit")));
    let last: string | null = null;
    try {
      last = typeof window !== "undefined" ? window.sessionStorage.getItem(LAST_OPEN_KEY) : null;
    } catch {
      last = null;
    }
    if (canHold(last)) return last!;
    return collections.find((c) => c.kind === "saved")?.id ?? collections[0]?.id ?? "";
  });
  const snackbar = useSnackbar();
  const seen = useSeen();
  const navigate = useGo();
  const router = useRouter();
  const queryClient = useQueryClient();
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const cameraPicker = useRef<HTMLInputElement>(null);
  const [noteMode, setNoteMode] = useState(false);
  // The type being made, as its registry key, with the editing renderer's latest draft.
  // Adding inside a typed collection starts from that type: its maker when it has one.
  const scope = inCollection?.kind === "saved" ? null : (inCollection?.type ?? null);
  const typeMaker = scope ? (MAKERS.find((m) => sameType({ media_type: m.media_type, subtype: m.subtype }, scope)) ?? null) : null;
  const [making, setMaking] = useState<string | null>(() => MAKERS.find((m) => m.key === make || m.media_type === make)?.key ?? (startWithMaker && !initial && !initialFiles?.length ? typeMaker?.key : null) ?? null);
  // A type the person picked to look for, which biases what text resolves to; inside a typed collection it starts as that type.
  const [picked, setPicked] = useState<TypeRef | null>(() => (scope && !typeMaker ? scope : null));
  const fieldHint = placeholderFor(picked ?? scope);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dragging, setDragging] = useState(false);
  const resolvedInitial = useRef(false);

  // The composer takes files dropped or pasted anywhere on the page.
  const addFilesRef = useRef<(files: File[]) => void>(() => {});
  useEffect(() => {
    if (variant !== "composer") return;
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const onEnter = (e: DragEvent) => { if (!hasFiles(e)) return; depth++; setDragging(true); };
    const onOver = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const onLeave = (e: DragEvent) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) setDragging(false); };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      addFilesRef.current(Array.from(e.dataTransfer?.files ?? []));
    };
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length) {
        e.preventDefault();
        addFilesRef.current(files);
      }
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("paste", onPaste);
    };
  }, [variant]);

  const editable = collections.filter((c) => c.role === "admin" || c.role === "edit");
  /** The collection a save is headed for, which biases what text resolves to. */
  const targetCollection = () => inCollection ?? editable.find((c) => c.id === target) ?? null;

  /** The type of what is being saved, from the first candidate (plans/15). */
  const typeOf = (cands: Candidate[]): TypeRef | null => {
    const c = cands[0];
    if (!c) return null;
    return { media_type: c.media_type, subtype: c.entity_input?.subtype ?? (c as { subtype?: string | null }).subtype ?? null };
  };
  /** Saved first, then collections of the thing's type (declared before inferred), then the rest, newest change first. */
  const rank = (c: CollectionSummary, t: TypeRef | null) => (c.kind === "saved" ? 4 : t && sameType(c.type, t) ? (c.type_source === "declared" ? 3 : 2) : 0);
  const ordered = (t: TypeRef | null) => [...editable].sort((a, b) => rank(b, t) - rank(a, t) || b.updated_at.localeCompare(a.updated_at));
  const NEW_TYPED = "__new_typed__";
  async function save(chosen: Candidate[], collectionId: string) {
    setPhase({ kind: "saving" });
    const items = chosen.map((c) => (c.entity_id ? { entity_id: c.entity_id } : { entity: c.entity_input }));
    // The section applies to the collection in view only (plans/30).
    const into = section && inCollection?.id === collectionId ? { section } : {};
    const res = await fetch(`/api/collections/${collectionId}/items`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ items, ...into }) });
    if (!res.ok) {
      setPhase({ kind: "field" });
      setError(`Could not save (${res.status})`);
      return;
    }
    const data = (await res.json()) as { added: unknown[]; skipped: string[]; results?: { index?: number; status: string; item_id?: string | null; entity_id?: string }[] };
    const list = collections.find((c) => c.id === collectionId) ?? inCollection ?? null;
    const n = data.added.length;
    // Saved's types are synthetic collections (plans/15): say which one it landed in.
    const t = list?.kind === "saved" ? typeOf(chosen) : null;
    const name = t ? `Saved · ${typeMeta(t).plural}` : (list?.title ?? "your collection");
    const path = list ? (t ? `/saved?type=${encodeURIComponent(typeKey(t))}` : collectionPath(list)) : null;
    // The first save says where saved things live, once per account (#127); it is recorded wherever the save came from.
    const first = n > 0 && seen.signedIn && !seen.has("first_save");
    if (first) void seen.mark("first_save", { refresh: true });
    if (announce) snackbar.show(n === 0 ? `Already in ${name}` : first ? FIRST_SAVE_LINE : `Saved to ${name}`, path ? { label: "Open", onClick: () => navigate(path) } : undefined, first ? { ms: 12_000 } : undefined);
    void afterWrite(queryClient, router, "items");
    setText("");
    setNoteMode(false);
    setMaking(null);
    setDraft(null);
    setPhase({ kind: "field" });
    const placed = (data.results ?? []).flatMap((r, k) => {
      if (!r.item_id || !r.entity_id || r.status === "unresolved") return [];
      // Each result names its input, so the thing's type comes from the candidate it was.
      const t = typeOf([chosen[r.index ?? k] ?? chosen[0]!]);
      return [{ item_id: r.item_id, entity_id: r.entity_id, status: r.status as SaveResult["items"][number]["status"], media_type: t?.media_type ?? "", subtype: t?.subtype ?? null }];
    });
    onDone?.({ added: n, name, path, collectionId, items: placed });
  }

  /** "New Recipes collection": declared with the type, then saved to in the same step (plans/15). */
  async function saveToNewTyped(chosen: Candidate[]) {
    const t = typeOf(chosen) ?? picked;
    if (!t) return;
    setPhase({ kind: "saving" });
    const meta = typeMeta(t);
    const res = await fetch("/api/collections", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: meta.plural, item_type: t.media_type, ...(t.subtype ? { item_subtype: t.subtype } : {}) }) });
    if (!res.ok) {
      setPhase({ kind: "field" });
      setError(`Could not create the collection (${res.status})`);
      return;
    }
    const created = (await res.json()) as CollectionSummary;
    collections.push(created);
    await save(chosen, created.id);
  }

  /** Saves to the chosen target, making the typed collection first when that was the choice. */
  function saveTo(chosen: Candidate[]) {
    if (inCollection) return save(chosen, inCollection.id);
    if (target === NEW_TYPED) return saveToNewTyped(chosen);
    return save(chosen, target);
  }

  /** Where the save goes is chosen in the box before anything resolves, so a settled thing saves at once. */
  function next(chosen: Candidate[]) {
    return saveTo(chosen);
  }

  /** The target, as one select: Saved, the collections in order, and a new typed collection when none matches. */
  function targetSelect(cands: Candidate[]) {
    const t = typeOf(cands) ?? picked;
    const offerNew = t && !editable.some((c) => c.kind !== "saved" && sameType(c.type, t));
    const value = target === NEW_TYPED && !offerNew ? (editable.find((c) => c.kind === "saved")?.id ?? "") : target;
    return (
      <label className="add-box-target">
        <span className="muted">to</span>
        <select className="add-box-select" aria-label="Collection" value={value} onChange={(e) => setTarget(e.target.value)}>
          {ordered(t).map((c) => (
            <option key={c.id} value={c.id}>{c.title}{c.type && c.kind !== "saved" ? ` · ${typeMeta(c.type).plural.toLowerCase()}` : ""}</option>
          ))}
          {offerNew && <option value={NEW_TYPED}>New {typeMeta(t).plural} collection</option>}
        </select>
      </label>
    );
  }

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
        // Text typed into a collection of places resolves as a place (plans/15);
        // a URL resolves by its page whatever the collection holds, with the host's page when it sent one (plans/10).
        const bias = !isUrl ? (picked ?? targetCollection()?.type ?? null) : null;
        // A link names its own type, but one that doesn't (a Google Knowledge Graph link) is kept as the collection's (plans/50).
        const expect = isUrl ? (picked ?? targetCollection()?.type ?? null) : null;
        const res = await fetch("/api/entities/resolve", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: bias?.media_type ?? "application/ld+json", ...(bias?.subtype ? { subtype: bias.subtype } : {}), hint: isUrl ? { url: hint, ...(initialPage && (initialPage.url === hint || initial === hint) ? { page: initialPage } : {}), ...(expect?.subtype ? { expect: { subtype: expect.subtype } } : {}) } : { text: hint } }) });
        if (!res.ok) throw new Error(`Could not resolve (${res.status})`);
        candidates = ((await res.json()) as { candidates: Candidate[] }).candidates;
      }
      if (candidates.length === 0 && isUrl) {
        // No resolver claimed it: it stores as a link (plans/08, item 1).
        candidates = [{ media_type: "text/uri-list", confidence: 1, title: hint.replace(/^https?:\/\/(www\.)?/, "").slice(0, 80), subtitle: "Saved as a link", entity_input: { media_type: "text/uri-list", body: hint, title: hint.replace(/^https?:\/\/(www\.)?/, "").slice(0, 80), aliases: [hint] } }];
      }
      if (candidates.length === 0) {
        setPhase({ kind: "field" });
        setError("Nothing matched. Try pasting a link instead.");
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

  /** Several links to one thing (plans/69): one candidate, with what each link came to. */
  async function joinLinks(urls: string[]) {
    setError(null);
    setPhase({ kind: "resolving" });
    try {
      const res = await fetch("/api/entities/resolve", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "application/ld+json", hint: { urls } }) });
      if (!res.ok) throw new Error(`Could not resolve (${res.status})`);
      const [candidate] = ((await res.json()) as { candidates: Candidate[] }).candidates;
      if (!candidate) {
        setPhase({ kind: "field" });
        setError("These links don't make a thing Menagerie knows.");
        return;
      }
      setPhase({ kind: "joined", candidate });
    } catch (e) {
      setPhase({ kind: "field" });
      setError((e as Error).message);
    }
  }

  /**
   * Makes the thing the links joined into, with the links that joined, and
   * opens it (plans/69). It lands in Saved, as the share sheet's saves do
   * (decision 10): create_entity puts a new public record there, and a
   * thing that already exists is saved there.
   */
  async function makeJoined(c: Candidate) {
    setPhase({ kind: "saving" });
    const urls = (c.anchors ?? []).filter(kept).map((a) => a.url);
    const json = { method: "POST", credentials: "same-origin" as const, headers: { "content-type": "application/json" } };
    try {
      let id = c.entity_id ?? null;
      let title = c.entity_input?.title ?? null;
      if (id) {
        const saved = collections.find((x) => x.kind === "saved");
        if (saved) await fetch(`/api/collections/${saved.id}/items`, { ...json, body: JSON.stringify({ items: [{ entity_id: id }] }) });
        for (const url of urls) await fetch(`/api/entities/${id}/anchors`, { ...json, body: JSON.stringify({ url }) });
      } else {
        const res = await fetch("/api/entities", { ...json, body: JSON.stringify({ ...c.entity_input, anchors: urls }) });
        if (!res.ok) throw new Error(`Could not make it (${res.status})`);
        const made = (await res.json()) as { id: string; title?: string | null };
        id = made.id;
        title = made.title ?? title;
      }
      void afterWrite(queryClient, router, "items");
      setText("");
      setPhase({ kind: "field" });
      // The readable address (plans/68), so the page needn't redirect.
      navigate(entityPath({ id, title }));
    } catch (e) {
      setPhase({ kind: "joined", candidate: c });
      setError((e as Error).message);
    }
  }

  async function addFiles(files: File[]) {
    if (files.length === 0) return;
    setError(null);
    setPhase({ kind: "resolving" });
    const results = await Promise.allSettled(files.map(fileCandidate));
    const candidates = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const failed = results.flatMap((r) => (r.status === "rejected" ? [(r.reason as Error).message] : []));
    if (failed.length) setError(failed.join(" "));
    if (candidates.length === 0) return setPhase({ kind: "field" });
    next(candidates);
  }

  /** A note saves as Markdown, titled by its first line. */
  function saveNote(body: string) {
    const trimmed = body.trim();
    if (!trimmed) return;
    const title = trimmed.split("\n")[0]!.replace(/^#+\s*/, "").slice(0, 80);
    next([{ media_type: "text/markdown", confidence: 1, title, subtitle: "Note", entity_input: { media_type: "text/markdown", body: trimmed, title } }]);
  }

  /** What an editing renderer drafted saves as a candidate, like anything a resolver found. */
  function saveDraft() {
    const maker = MAKERS.find((m) => m.key === making);
    if (!maker || !draft) return;
    const subtype = draft.subtype ?? maker.subtype ?? undefined;
    const title = draft.title ?? undefined;
    next([{ media_type: maker.media_type, confidence: 1, title, subtitle: maker.entry.label, entity_input: { media_type: maker.media_type, subtype, body: draft.body, title } }]);
  }

  /** Paste from the clipboard by button: images first, then text. */
  async function pasteClipboard() {
    try {
      const files: File[] = [];
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (type) files.push(new File([await item.getType(type)], `image.${type.split("/")[1]}`, { type }));
      }
      if (files.length) return void addFiles(files);
      const pasted = await navigator.clipboard.readText();
      if (pasted.trim()) {
        setText(pasted);
        void resolve(pasted);
      }
    } catch {
      setError("The browser didn't allow reading the clipboard. Paste with the keyboard instead.");
    }
  }

  useEffect(() => {
    addFilesRef.current = (files) => void addFiles(files);
  });

  // Files handed in by a host (plans/16) start the flow the way a drop would.
  useEffect(() => {
    // Deferred: the flow sets state as it starts, which an effect must not do synchronously.
    if (!initial && initialFiles?.length && !resolvedInitial.current) {
      resolvedInitial.current = true;
      queueMicrotask(() => void addFiles(initialFiles));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const busy = phase.kind === "resolving" || phase.kind === "saving";
  const submit = () => (noteMode ? saveNote(text) : void resolve(text));
  const onFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    void addFiles(Array.from(e.target.files ?? []));
    e.target.value = "";
  };
  const pickers = (
    <>
      <input ref={filePicker} type="file" multiple hidden onChange={onFiles} accept={ACCEPT} />
      <input ref={cameraPicker} type="file" hidden onChange={onFiles} accept="image/*" capture="environment" />
    </>
  );

  useEffect(() => {
    if (variant === "composer" && !making) field.current?.focus();
    // Deferred: resolving sets state as it starts, which an effect must not do synchronously.
    // Once per flow: an effect run twice (React's development check, a remount) must not save the same thing twice.
    if (initial && resolveInitial && !resolvedInitial.current) {
      resolvedInitial.current = true;
      queueMicrotask(() => void resolve(initial));
    }
    if (pending && !initial && !resolvedInitial.current) {
      resolvedInitial.current = true;
      const kept = takePending();
      if (kept) queueMicrotask(() => void next([kept]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The picker's value: a type to make, a note, a type to look for, or anything. */
  const kind = making ? `make:${making}` : noteMode ? "note" : picked ? typeKey(picked) : "any";
  const choose = (v: string) => {
    setError(null);
    setDraft(null);
    setMaking(v.startsWith("make:") ? v.slice(5) : null);
    setNoteMode(v === "note");
    setPicked(v === "any" || v === "note" || v.startsWith("make:") ? null : typeFromKey(v));
  };
  const makerKeys = new Set(MAKERS.map((m) => typeMeta({ media_type: m.media_type, subtype: m.subtype }).key));
  const kindIcon: IconName = making ? typeMeta(MAKERS.find((m) => m.key === making)!).icon : noteMode ? "note" : picked ? typeMeta(picked).icon : "add";
  const candidatesInPlay = phase.kind === "pick" ? phase.candidates : phase.kind === "joined" ? [phase.candidate] : [];
  const links = !noteMode && !making ? linesOfLinks(text) : null;

  const joinedView = phase.kind === "joined" && (
    <section className="flex flex-col gap-3" aria-label="One thing from these links">
      <div className="min-w-0">
        <p className="title-medium truncate">{phase.candidate.title ?? typeLabel({ media_type: phase.candidate.media_type, subtype: null })}</p>
        <p className="label-medium muted truncate">{typeLabel({ media_type: phase.candidate.media_type, subtype: phase.candidate.entity_input?.subtype ?? (phase.candidate as { subtype?: string | null }).subtype ?? null })}{phase.candidate.subtitle ? ` · ${phase.candidate.subtitle}` : ""}</p>
      </div>
      <ul className="flex flex-col gap-1" aria-label="Links">
        {(phase.candidate.anchors ?? []).map((a) => (
          <li key={a.url} className="flex items-baseline gap-3">
            <span className="min-w-0 grow">
              <span className="body-medium block truncate">{a.site}</span>
              <span className="label-small muted block truncate">{a.url.replace(/^https?:\/\/(www\.)?/, "")}</span>
            </span>
            <span className={`label-medium flex-none ${kept(a) ? "muted" : "text-error"}`}>{LINK_STATE[a.state]}</span>
          </li>
        ))}
      </ul>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn-text" onClick={() => setPhase({ kind: "field" })}>Back</button>
        <button type="button" className="btn btn-filled" onClick={() => void makeJoined(phase.candidate)}>Make it</button>
      </div>
    </section>
  );

  const pickList = phase.kind === "pick" && (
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
            <button type="button" className="btn btn-filled" disabled={phase.chosen.size === 0} onClick={() => saveTo([...phase.chosen].sort().map((i) => phase.candidates[i]!))}>{`Save ${phase.chosen.size || ""}`.trim()}</button>
          </div>
        </section>
  );

  if (bare) {
    return (
      <div className="add-box-bare flex flex-col gap-3">
        {busy && <p className="body-medium muted">{phase.kind === "saving" ? "Saving…" : "Finding it…"}</p>}
        {error && <p className="body-medium text-error">{error}</p>}
        {pickList}
        {joinedView}
      </div>
    );
  }

  return (
    <div className={`add-box add-box-${variant} ${dragging ? "dragging" : ""}`}>
      {pickers}
      <div className="add-box-top">
        <label className="add-box-kind">
          <Icon name={kindIcon} />
          <select aria-label="Type" value={kind} onChange={(e) => choose(e.target.value)} disabled={busy}>
            <option value="any">Anything</option>
            <option value="note">Note</option>
            {MAKERS.map((m) => <option key={m.key} value={`make:${m.key}`}>{m.entry.label ?? typeLabel({ media_type: m.media_type, subtype: m.subtype })}</option>)}
            <optgroup label="Look for">
              {TYPE_OPTIONS.filter((t) => t.meta.key !== "text" && !makerKeys.has(t.meta.key)).map((t) => <option key={t.key} value={t.key}>{t.meta.label}</option>)}
            </optgroup>
          </select>
          <Icon name="down" className="add-box-chevron" />
        </label>
        <span className="grow" />
        {links && phase.kind === "field" && (
          <button type="button" className="btn btn-tonal btn-sm" disabled={busy} onClick={() => void joinLinks(links)}>Make one thing from these</button>
        )}
        {!making && phase.kind !== "pick" && phase.kind !== "joined" && (
          <button type="button" className="btn btn-filled btn-sm" disabled={busy || !text.trim()} onClick={submit}>{phase.kind === "resolving" ? "Inspecting…" : phase.kind === "saving" ? "Saving…" : noteMode ? "Save" : "Add"}</button>
        )}
      </div>

      {making ? (
        <MakeFlow maker={MAKERS.find((m) => m.key === making)!} from={making === MAKERS.find((m) => m.key === make || m.media_type === make)?.key ? from : null} draft={draft} busy={busy} onDraft={setDraft} onCancel={() => choose("any")} onSave={saveDraft} cancelLabel="Add something else" />
      ) : (
        <textarea
          ref={field}
          className={`add-box-field ${noteMode ? "note" : ""}`}
          value={text}
          rows={noteMode ? 6 : 2}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // A message box: Enter adds, Shift+Enter breaks the line; a note keeps Enter and adds with Cmd or Ctrl+Enter.
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            if (noteMode ? e.metaKey || e.ctrlKey : !e.shiftKey) {
              e.preventDefault();
              if (!busy && text.trim()) submit();
            }
          }}
          onPaste={(e) => { const files = Array.from(e.clipboardData.files); if (files.length) { e.preventDefault(); void addFiles(files); } }}
          onDragOver={(e) => { if (variant !== "composer" && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDragging(true); } }}
          onDragLeave={() => { if (variant !== "composer") setDragging(false); }}
          onDrop={(e) => { if (variant === "composer" || !e.dataTransfer.files.length) return; e.preventDefault(); setDragging(false); void addFiles(Array.from(e.dataTransfer.files)); }}
          placeholder={noteMode ? "Write a note. The first line is its title." : fieldHint}
          aria-label={noteMode ? "Note" : "What to add"}
          disabled={busy}
        />
      )}

      {error && <p className="body-medium text-error">{error}</p>}

      {pickList}
      {joinedView}

      <div className="add-box-bottom">
        <div className="add-actions" role="group" aria-label="Other ways to add">
          <button type="button" onClick={() => filePicker.current?.click()} disabled={busy} title="Upload a file"><Icon name="import" />Upload</button>
          <button type="button" onClick={() => cameraPicker.current?.click()} disabled={busy} title="Take a photo"><Icon name="camera" />Photo</button>
          <button type="button" onClick={() => void pasteClipboard()} disabled={busy} title="Paste from the clipboard"><Icon name="paste" />Paste</button>
          <Link to="/import" title="Import a list"><Icon name="takeout" />Import</Link>
        </div>
        <span className="grow" />
        {inCollection ? (
          <span className="add-box-target"><span className="muted">to</span> {inCollection.kind === "saved" ? "Saved" : inCollection.title}</span>
        ) : (
          targetSelect(candidatesInPlay)
        )}
      </div>
      {dragging && variant === "composer" && <div className="drop-veil" aria-hidden><span className="title-serif">Drop to add</span></div>}
    </div>
  );
}

/** The renderer in edit mode, with the product's Cancel and Save around it (plans/13, Edit), and under it the drawing of the draft when the type draws in the frame (plans/42). */
function MakeFlow({ maker, from = null, draft, busy, onDraft, onCancel, onSave, cancelLabel }: { maker: (typeof MAKERS)[number]; from?: string | null; draft: Draft | null; busy: boolean; onDraft: (d: Draft) => void; onCancel: () => void; onSave: () => void; cancelLabel?: string }) {
  const entity = { id: "", media_type: maker.media_type, subtype: maker.subtype, title: null };
  // Made from a thing (plans/58): the thing and the reads its catalog entry names, fetched before the editor mounts.
  const [made, setMade] = useState<{ id: string; params: MadeFrom | null } | null>(null);
  useEffect(() => {
    if (!from) return;
    let gone = false;
    const reads = (maker.subtype && (catalogEntries as Record<string, { from?: { with: string[] } }>)[maker.subtype]?.from?.with) || [];
    void loadFrom(from, reads).then((params) => { if (!gone) setMade({ id: from, params }); }, () => { if (!gone) setMade({ id: from, params: null }); });
    return () => { gone = true; };
  }, [from, maker.subtype]);
  if (from && made?.id !== from) return <p className="body-medium muted">Reading what it is made from…</p>;
  return (
    <div className="flex flex-col gap-4">
      {from && !made?.params && <p className="body-medium text-error">Could not read the thing this is made from.</p>}
      <Renderer entity={entity} mode="edit" className="bare" from={made?.params ?? undefined} onMessage={(m) => { if (m.draft) onDraft(m.draft); }} />
      <DraftDrawing entity={entity} draft={draft} />
      <div className="flex flex-wrap items-center gap-2">
        {draft?.title && <span className="body-medium muted truncate">{draft.title}</span>}
        <span className="grow" />
        <button type="button" className="btn btn-text" onClick={onCancel} disabled={busy}>{cancelLabel ?? "Cancel"}</button>
        <button type="button" className="btn btn-filled" onClick={onSave} disabled={busy || !draft}>Save</button>
      </div>
    </div>
  );
}
