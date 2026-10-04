import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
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
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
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
