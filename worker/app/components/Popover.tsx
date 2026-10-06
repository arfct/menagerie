import { useEffect, useRef, useState, type ReactNode } from "react";

// A panel anchored under (or over) its trigger, for content that is not a
// menu: a list of changes, a set of settings. Closes on a click outside or
// Escape; clicks inside keep it open.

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
  const ref = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (!open) return;
    if (!opened.current) {
      opened.current = true;
      onOpen?.();
    }
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onOpen]);
  return (
    <div ref={ref} className="relative inline-block">
      <button type="button" className={triggerClassName} aria-haspopup="dialog" aria-expanded={open} aria-label={label} onClick={() => setOpen((v) => !v)}>
        {trigger}
      </button>
      {open && (
        <div role="dialog" aria-label={label} className={`popover ${className} absolute z-50 ${side === "top" ? "bottom-full mb-1" : "top-full mt-1"} ${align === "end" ? "right-0" : "left-0"}`}>
          {children}
        </div>
      )}
    </div>
  );
}
