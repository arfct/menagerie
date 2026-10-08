import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

// A panel anchored to its trigger, for content that is not a menu: a list
// of changes, a set of settings. It renders at the top of the document, so
// nothing around the trigger can clip it, and sits just under (or over)
// the trigger, kept on screen. Closes on a click outside or Escape; clicks
// inside keep it open.

const MARGIN = 8;

export function Popover({ trigger, children, label, align = "end", side = "bottom", triggerClassName = "btn btn-icon", className = "", onOpen }: {
  trigger: ReactNode;
  children: ReactNode;
  label: string;
  align?: "start" | "end";
  side?: "top" | "bottom";
  triggerClassName?: string;
  className?: string;
  /** Called the first time the panel opens, for content that loads on demand. */
  onOpen?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);

  // Placed against the trigger once the panel has a size, and again when the page moves.
  const place = () => {
    const t = button.current?.getBoundingClientRect();
    const p = panel.current?.getBoundingClientRect();
    if (!t || !p) return;
    const vw = window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    let left = align === "end" ? t.right - p.width : t.left;
    let top = side === "bottom" ? t.bottom + 4 : t.top - p.height - 4;
    if (side === "bottom" && top + p.height > vh - MARGIN && t.top - p.height - 4 >= MARGIN) top = t.top - p.height - 4;
    left = Math.max(MARGIN, Math.min(left, vw - p.width - MARGIN));
    top = Math.max(MARGIN, Math.min(top, vh - p.height - MARGIN));
    setAt({ left, top });
  };
  useLayoutEffect(() => {
    if (!open) return;
    place();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (!opened.current) {
      opened.current = true;
      onOpen?.();
    }
    const onDown = (e: MouseEvent) => {
      const n = e.target as Node;
      if (!panel.current?.contains(n) && !button.current?.contains(n)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onMove = () => place();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
    // place reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, onOpen]);

  return (
    <>
      <button ref={button} type="button" className={triggerClassName} aria-haspopup="dialog" aria-expanded={open} aria-label={label} onClick={() => setOpen((v) => !v)}>
        {trigger}
      </button>
      {open &&
        createPortal(
          <div ref={panel} role="dialog" aria-label={label} className={`popover ${className}`} style={at ? { position: "fixed", left: at.left, top: at.top, zIndex: 60 } : { position: "fixed", left: 0, top: 0, zIndex: 60, visibility: "hidden" }} onClick={(e) => { if ((e.target as Element).closest("[role^=menuitem]")) setOpen(false); }}>
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}
