import { Popover as Base } from "@base-ui/react/popover";
import { useRef, type ReactNode } from "react";

// A panel anchored to its trigger (plans/31), for content that is not a
// menu: a list of changes, a form. On Base UI's Popover, which places it,
// keeps it on screen, and closes it on a click outside or Escape; clicks
// inside keep it open. Shares the menu's material.

export function Popover({ trigger, children, label, triggerLabel = label, disabled, align = "end", side = "bottom", triggerClassName = "btn btn-icon", className = "", tooltip, onOpen, open, onOpenChange }: {
  trigger: ReactNode;
  children: ReactNode;
  label: string;
  /** The trigger's name when it says more than the panel's, as a row that names its value does. */
  triggerLabel?: string;
  disabled?: boolean;
  align?: "start" | "end" | "center";
  side?: "top" | "bottom" | "left" | "right";
  triggerClassName?: string;
  className?: string;
  /** The trigger's tooltip, for an icon whose name is hidden. */
  tooltip?: string;
  /** Called the first time the panel opens, for content that loads on demand. */
  onOpen?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const opened = useRef(false);
  return (
    <Base.Root
      open={open}
      onOpenChange={(o) => {
        if (o && !opened.current) {
          opened.current = true;
          onOpen?.();
        }
        onOpenChange?.(o);
      }}
      modal={false}
    >
      <Base.Trigger className={triggerClassName} aria-label={triggerLabel} title={tooltip} disabled={disabled}>{trigger}</Base.Trigger>
      <Base.Portal>
        <Base.Positioner className="menu-positioner" side={side} align={align} sideOffset={4} collisionPadding={8}>
          <Base.Popup className={`popover ${className}`} aria-label={label}>{children}</Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
