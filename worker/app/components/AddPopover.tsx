import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CollectionSummary } from "../lib/types";
import { AddFlow } from "./AddFlow";
import { Icon } from "./Icon";

// The standard Add: a plus that opens the Add flow in a popover under it,
// scoped to a collection when there is one. The flow starts from the
// collection's type (its maker, or a field worded for it). On a phone the
// popover is a sheet along the bottom edge.

const MARGIN = 12;

export function AddPopover({ collection, collections, className = "band-action" }: { collection?: CollectionSummary | null; collections: CollectionSummary[]; className?: string }) {
  const [open, setOpen] = useState(false);
  // Bumped on every open so the flow starts fresh each time.
  const [session, setSession] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const [sheet, setSheet] = useState(false);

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
      const left = Math.max(MARGIN, Math.min(b.right - r.width, vw - r.width - MARGIN));
      const below = b.bottom + 8;
      const top = below + r.height + MARGIN <= vh ? below : Math.max(MARGIN, vh - r.height - MARGIN);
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
  }, [open, session]);

  // Focus the field once the popover is placed (a hidden element cannot take focus).
  useEffect(() => {
    if (!open || !at) return;
    panel.current?.querySelector<HTMLInputElement>("input.field:not([type=file])")?.focus();
  }, [open, at]);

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
  }, [open]);

  const title = collection ? (collection.kind === "saved" ? "Saved" : collection.title) : null;
  const toggle = () => {
    if (!open) {
      setAt(null);
      setSession((n) => n + 1);
    }
    setOpen((v) => !v);
  };

  return (
    <>
      <button ref={button} type="button" className={className} aria-label={title ? `Add to ${title}` : "Add"} title="Add" aria-expanded={open} aria-haspopup="dialog" onClick={toggle}>
        <Icon name="add" />
      </button>
      {open &&
        createPortal(
          <>
            {sheet && <div className="add-popover-scrim" aria-hidden onClick={() => setOpen(false)} />}
            <div
              ref={panel}
              role="dialog"
              aria-label={title ? `Add to ${title}` : "Add"}
              className={`add-popover ${sheet ? "sheet" : ""}`}
              style={sheet ? undefined : at ? { left: at.left, top: at.top } : { left: MARGIN, top: MARGIN, visibility: "hidden" }}
            >
              <div className="mb-3 flex items-center gap-2">
                <p className="type-label grow truncate">{title ? `Add to ${title}` : "Add"}</p>
                <button type="button" className="btn btn-icon -my-2 -mr-2" aria-label="Close" onClick={() => setOpen(false)}><Icon name="close" /></button>
              </div>
              <AddFlow key={session} collections={collections} inCollection={collection ?? null} onDone={() => setOpen(false)} startWithMaker />
            </div>
          </>,
          document.body,
        )}
    </>
  );
}
