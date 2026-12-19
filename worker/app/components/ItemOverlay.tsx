import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useDimPage } from "../lib/dim";
import { hero } from "../lib/hero";
import { useScrollLock } from "../lib/scrollLock";
import { useDragToDismiss } from "../lib/sheetDrag";
import { Icon } from "./Icon";
import { Menu } from "./Menu";

// An open item over its list (plans/10, URLs): a dialog in front of the
// page, which recedes behind it. The clicked thumbnail turns into the dialog
// by a view transition: both carry the name "item-hero", the thumbnail in
// the old snapshot and this panel in the new one, and back again on close.
// On a phone it fills the screen, and pulling it down sends it away. While
// it is open the page behind it holds still (lib/scrollLock.ts).
//
// No title bar (plans/74): the controls float at the top right, over the
// thing's picture when it has one, and the thing's title is the first line
// of the content (EntityDetail). Opened by its address, or expanded, the
// item fills the window (`full`): rendered in place, so the server's page
// holds it, with a button back to the collection it is in.

const noop = () => () => {};

export function ItemOverlay({ id, label, back, menu, onClose, onDismiss = onClose, onPrev, onNext, onExpand, full = false, document: reads = false, wide = false, children }: {
  id: string;
  /** The dialog's name for assistive technology: the thing's title. */ label: string;
  /** Full screen: the collection the way back returns to, named on its button. */ back?: string;
  menu?: ReactNode; onClose: () => void;
  /** Closing after a drag has carried it off: no transition back into the thumbnail, which would start from wherever the finger left it. */ onDismiss?: () => void;
  onPrev?: () => void; onNext?: () => void;
  /** Shows the dialog's item full screen, at the address it already has. */ onExpand?: () => void;
  full?: boolean;
  /** A thing that reads as a document (a recipe): its picture under the controls, on the neutral surface. */ document?: boolean;
  /** Room for two columns (a map beside the details) on wide screens. */ wide?: boolean;
  children: ReactNode;
}) {
  useDimPage(!full);
  useScrollLock();
  const client = useSyncExternalStore(noop, () => document.body, () => null);
  const panel = useRef<HTMLDivElement>(null);
  const returnTo = useRef<Element | null>(null);
  // The phone's full-screen layout (app.css), where the dialog is a sheet: the bar and the picture under it pull it down.
  useDragToDismiss(panel, { enabled: Boolean(client) && !full, media: "(max-width: 599px)", handle: ".item-overlay-bar, .detail-hero", onDismiss });

  // Remembered for the closing transition, which lands on this item's thumbnail.
  useEffect(() => {
    if (full) return;
    hero.set(id);
    return () => hero.release();
  }, [id, full]);

  // Once the panel is in the document: on an item opened by address the first pass renders nothing.
  useEffect(() => {
    if (!client) return;
    returnTo.current = document.activeElement;
    panel.current?.focus({ preventScroll: true });
    return () => (returnTo.current as HTMLElement | null)?.focus?.({ preventScroll: true });
  }, [client]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const typing = (e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]");
      if (e.key === "Escape") onClose();
      else if (!typing && e.key === "ArrowLeft" && onPrev) onPrev();
      else if (!typing && e.key === "ArrowRight" && onNext) onNext();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, onPrev, onNext]);

  const bar = (
    <div className="item-overlay-bar">
      {full && back && <button type="button" className="btn item-overlay-back" onClick={onClose}><Icon name="back" /><span className="truncate">{back}</span></button>}
      <span className="grow" />
      {onPrev && <button type="button" className="btn btn-icon" aria-label="Previous item" onClick={onPrev}><Icon name="prev" /></button>}
      {onNext && <button type="button" className="btn btn-icon" aria-label="Next item" onClick={onNext}><Icon name="next" /></button>}
      {!full && onExpand && <button type="button" className="btn btn-icon item-overlay-expand" aria-label="Full screen" title="Full screen" onClick={onExpand}><Icon name="expand" /></button>}
      {menu && <Menu label="Item options">{menu}</Menu>}
      {!(full && back) && <button type="button" className="btn btn-icon item-overlay-close" aria-label="Close" onClick={onClose}><Icon name="close" /></button>}
    </div>
  );

  if (full) {
    return (
      <div ref={panel} className={`item-overlay full${wide ? " wide" : ""}${reads ? " doc surface-neutral" : ""}`} role="region" aria-label={label} tabIndex={-1}>
        {bar}
        <div className="item-overlay-body">{children}</div>
      </div>
    );
  }
  if (!client) return null;
  return createPortal(
    <>
      <div className="item-overlay-backdrop" aria-hidden onClick={onClose} />
      <div ref={panel} className={`item-overlay${wide ? " wide" : ""}${reads ? " doc surface-neutral" : ""}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        {bar}
        <div className="item-overlay-body">{children}</div>
      </div>
    </>,
    client,
  );
}
