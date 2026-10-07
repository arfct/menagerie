import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "../lib/nav";
import { Icon } from "./Icon";
import type { IconName } from "../lib/types";

// A menu anchored to its trigger. Closes on outside click and Escape.
export function Menu({ trigger, children, align = "end", side = "bottom", label = "More options", triggerClassName = "btn btn-icon", menuClassName = "" }: { trigger?: ReactNode; children: ReactNode; align?: "start" | "end"; side?: "top" | "bottom"; label?: string; triggerClassName?: string; menuClassName?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    // Escape closes the menu and nothing under it: heard first, in the capture phase, and marked handled for the dialog it may sit in.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  return (
    <div ref={ref} className={triggerClassName === "btn btn-icon" ? "relative inline-block" : "relative block"}>
      <button type="button" className={triggerClassName} aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen((v) => !v)}>
        {trigger ?? <Icon name="more" />}
      </button>
      {open && (
        <div role="menu" className={`menu ${menuClassName} absolute z-50 ${side === "top" ? "bottom-full mb-1" : "top-full mt-1"} ${align === "end" ? "right-0" : "left-0"}`} onClick={() => setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  );
}

export function MenuItem({ icon, children, onClick, danger, type = "button", disabled }: { icon?: IconName; children: ReactNode; onClick?: () => void; danger?: boolean; type?: "button" | "submit"; disabled?: boolean }) {
  return (
    <button type={type} role="menuitem" className={`menu-item ${danger ? "error" : ""}`} onClick={onClick} disabled={disabled}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export function MenuLink({ icon, children, to }: { icon?: IconName; children: ReactNode; to: string }) {
  return (
    <Link to={to} role="menuitem" className="menu-item">
      {icon && <Icon name={icon} />}
      {children}
    </Link>
  );
}
