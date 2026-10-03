import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "./Icon";

export type SheetMode = "standard" | "modal" | "page";

/** Standard from 840 up, modal with a scrim from 600 to 839, a page on compact (plans/09, Side sheet). */
export function useSheetMode(): SheetMode {
  const [mode, setMode] = useState<SheetMode>("standard");
  useEffect(() => {
    const expanded = window.matchMedia("(min-width: 840px)");
    const medium = window.matchMedia("(min-width: 600px)");
    const update = () => setMode(expanded.matches ? "standard" : medium.matches ? "modal" : "page");
    update();
    expanded.addEventListener("change", update);
    medium.addEventListener("change", update);
    return () => {
      expanded.removeEventListener("change", update);
      medium.removeEventListener("change", update);
    };
  }, []);
  return mode;
}

export function SideSheet({ title, subtitle, icon, onClose, onPrev, onNext, menu, children, mode }: {
  title: ReactNode; subtitle?: ReactNode; icon?: ReactNode; onClose: () => void; onPrev?: () => void; onNext?: () => void; menu?: ReactNode; children: ReactNode; mode: SheetMode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && onPrev) onPrev();
      if (e.key === "ArrowRight" && onNext) onNext();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, onPrev, onNext]);
  return (
    <>
      {mode === "modal" && <div className="scrim" onClick={onClose} aria-hidden />}
      <aside className={`sheet sheet-enter ${mode === "standard" ? "sheet-standard" : mode === "modal" ? "sheet-modal" : "sheet-page"}`} aria-label="Item">
        <header className="sticky top-0 z-10 flex items-center gap-2 px-3 py-2" style={{ background: "inherit" }}>
          {mode === "page" && <button type="button" className="btn btn-icon" aria-label="Back" onClick={onClose}><Icon name="back" /></button>}
          {icon}
          <div className="min-w-0 grow">
            <div className="title-medium truncate">{title}</div>
            {subtitle && <div className="label-medium muted truncate">{subtitle}</div>}
          </div>
          {onPrev && <button type="button" className="btn btn-icon" aria-label="Previous item" onClick={onPrev}><Icon name="prev" /></button>}
          {onNext && <button type="button" className="btn btn-icon" aria-label="Next item" onClick={onNext}><Icon name="next" /></button>}
          {menu}
          {mode !== "page" && <button type="button" className="btn btn-icon" aria-label="Close" onClick={onClose}><Icon name="close" /></button>}
        </header>
        <div className="px-4 pb-6">{children}</div>
      </aside>
    </>
  );
}
