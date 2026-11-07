import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useDimPage } from "../lib/dim";
import { hero } from "../lib/hero";
import { Icon } from "./Icon";
import { Menu } from "./Menu";

// An open item over its list (plans/10, URLs): a dialog in front of the
// page, which recedes behind it. The clicked thumbnail turns into the dialog
// by a view transition: both carry the name "item-hero", the thumbnail in
// the old snapshot and this panel in the new one, and back again on close.
// On a phone it fills the screen.

const noop = () => () => {};

export function ItemOverlay({ id, title, subtitle, icon, menu, onClose, onPrev, onNext, wide = false, children }: {
  id: string; title: ReactNode; subtitle?: ReactNode; icon?: ReactNode; menu?: ReactNode; onClose: () => void; onPrev?: () => void; onNext?: () => void; /** Room for two columns (a map beside the details) on wide screens. */ wide?: boolean; children: ReactNode;
}) {
  useDimPage();
  const host = useSyncExternalStore(noop, () => document.body, () => null);
  const panel = useRef<HTMLDivElement>(null);
  const returnTo = useRef<Element | null>(null);

  // Remembered for the closing transition, which lands on this item's thumbnail.
  useEffect(() => {
    hero.set(id);
    return () => hero.release();
  }, [id]);

  useEffect(() => {
    returnTo.current = document.activeElement;
    panel.current?.focus({ preventScroll: true });
    return () => (returnTo.current as HTMLElement | null)?.focus?.({ preventScroll: true });
  }, []);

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

  if (!host) return null;
  return createPortal(
    <>
      <div className="item-overlay-backdrop" aria-hidden onClick={onClose} />
      <div ref={panel} className={`item-overlay${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : "Item"} tabIndex={-1}>
        <header className="item-overlay-head">
          {icon}
          <div className="min-w-0 grow">
            <div className="title-medium truncate">{title}</div>
            {subtitle && <div className="label-medium muted truncate">{subtitle}</div>}
          </div>
          {onPrev && <button type="button" className="btn btn-icon" aria-label="Previous item" onClick={onPrev}><Icon name="prev" /></button>}
          {onNext && <button type="button" className="btn btn-icon" aria-label="Next item" onClick={onNext}><Icon name="next" /></button>}
          {menu && <Menu label="Item options">{menu}</Menu>}
          <button type="button" className="btn btn-icon item-overlay-close" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="item-overlay-body">{children}</div>
      </div>
    </>,
    host,
  );
}
