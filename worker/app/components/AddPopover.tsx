import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { CollectionSummary } from "../lib/types";
import { useDimPage } from "../lib/dim";
import { AgentInvite } from "./AgentInvite";
import { AddFlow } from "./AddFlow";
import { Icon } from "./Icon";

// The standard Add: a plus that opens the Add flow in a popover under it,
// scoped to a collection when there is one. The flow starts from the
// collection's type (its maker, or a field worded for it). On a phone the
// popover is a sheet along the bottom edge. Given an anchor and an open
// state, it draws no plus of its own and opens from whatever the caller
// shows, such as the rail's New menu.

const MARGIN = 12;

export function AddPopover({ collection, collections, section = null, className = "band-action", hint, label = "Add", anchor, open: openProp, onOpenChange, initial, initialFiles, resolveInitial = true }: { collection?: CollectionSummary | null; collections?: CollectionSummary[]; /** The section to add to (plans/30). */ section?: string | null; className?: string; hint?: string; label?: string; anchor?: RefObject<HTMLElement | null>; open?: boolean; onOpenChange?: (open: boolean) => void; /** What a drop or paste brought (plans/52): text to start from, and files to save. */ initial?: string; initialFiles?: File[]; /** False puts the text in the field without looking it up. */ resolveInitial?: boolean }) {
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = useCallback((next: boolean) => (openProp === undefined ? setOpenState(next) : onOpenChange?.(next)), [openProp, onOpenChange]);
  // The global plus has no page data to lean on: Saved and the person's collections load on first open.
  const [loaded, setLoaded] = useState<CollectionSummary[] | null>(null);
  const lists = collections ?? loaded;
  useEffect(() => {
    if (!open || collections || loaded) return;
    let cancelled = false;
    Promise.all([fetch("/api/me/saved?limit=0", { credentials: "same-origin" }), fetch("/api/collections", { credentials: "same-origin" })])
      .then(async ([saved, mine]) => {
        const out: CollectionSummary[] = [];
        if (saved.ok) out.push((await saved.json()) as CollectionSummary);
        if (mine.ok) out.push(...((await mine.json()) as { items: CollectionSummary[] }).items);
        if (!cancelled) setLoaded(out);
      })
      .catch(() => !cancelled && setLoaded([]));
    return () => {
      cancelled = true;
    };
  }, [open, collections, loaded]);
  // Bumped on every open so the flow starts fresh each time, and placed anew.
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  const own = useRef<HTMLButtonElement>(null);
  const button = anchor ?? own;
  const panel = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setAt(null);
      setSession((n) => n + 1);
    }
  }
  const [sheet, setSheet] = useState(false);
  // On a phone the popover is a sheet, and the page recedes behind it as it does for a dialog.
  useDimPage(open && sheet);

  // Placed after it renders and again whenever its size changes (a maker opening, a pick list growing).
  useLayoutEffect(() => {
    if (!open) return;
    const el = panel.current;
    const trigger = button.current;
    if (!el || !trigger) return;
    const place = () => {
      const narrow = window.innerWidth < 640;
      setSheet(narrow);
      if (narrow) return setAt({ left: 0, top: 0 });
      const b = trigger.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      const clampTop = (t: number) => Math.max(MARGIN, Math.min(t, vh - r.height - MARGIN));
      // A plus in the rail opens to its right, level with it; one in the band opens below, right-aligned.
      if (b.right < vw * 0.3) return setAt({ left: Math.min(b.right + 8, vw - r.width - MARGIN), top: clampTop(b.top - 8) });
      const left = Math.max(MARGIN, Math.min(b.right - r.width, vw - r.width - MARGIN));
      const below = b.bottom + 8;
      const top = below + r.height + MARGIN <= vh ? below : clampTop(vh - r.height - MARGIN);
      setAt({ left, top });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    window.addEventListener("resize", place);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [open, session, button]);

  // Focus the field once the popover is placed (a hidden element cannot take focus).
  useEffect(() => {
    if (!open || !at) return;
    panel.current?.querySelector<HTMLTextAreaElement>("textarea.add-box-field")?.focus();
  }, [open, at, lists]);

  // Escape and a press outside close it; the trigger toggles.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || button.current?.contains(t)) return;
      // The snackbar and native pickers live outside; only a press on the page closes.
      if ((t as Element).closest?.(".snackbar")) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open, button, setOpen]);

  const title = collection ? (collection.kind === "saved" ? "Saved" : collection.title) : null;
  return (
    <>
      {!anchor && (
        <button ref={own} type="button" className={className} aria-label={title ? `${label} to ${title}` : label} title={label} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
          <Icon name="add" />
          {label !== "Add" && label}
          {hint && <span className="rail-hint">{hint}</span>}
        </button>
      )}
      {open &&
        createPortal(
          <>
            {sheet && <div className="add-popover-backdrop" aria-hidden onClick={() => setOpen(false)} />}
            <div
              ref={panel}
              role="dialog"
              aria-label={title ? `Add to ${title}` : "Add"}
              className={`add-popover ${sheet ? "sheet" : ""}`}
              style={sheet ? undefined : at ? { left: at.left, top: at.top } : { left: MARGIN, top: MARGIN, visibility: "hidden" }}
            >
              {lists ? (
                <>
                  <AddFlow key={session} collections={lists} inCollection={collection ?? null} section={section} onDone={() => setOpen(false)} startWithMaker={!initial && !initialFiles?.length} initial={initial} initialFiles={initialFiles} resolveInitial={resolveInitial} />
                  <AgentInvite what="add" className="add-popover-invite" />
                </>
              ) : (
                <p className="body-medium muted p-5">Loading…</p>
              )}
            </div>
          </>,
          document.body,
        )}
    </>
  );
}
