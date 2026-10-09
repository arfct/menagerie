import { Popover as Base } from "@base-ui/react/popover";
import { useRef, useState, type ReactNode } from "react";

// A panel anchored to its trigger (plans/31), for content that is not a
// menu: a list of changes, a form. On Base UI's Popover, which places it,
// keeps it on screen, and closes it on a click outside or Escape; clicks
// inside keep it open. Shares the menu's material.

export function Popover({ trigger, children, label, align = "end", side = "bottom", triggerClassName = "btn btn-icon", className = "", onOpen, open, onOpenChange }: {
  trigger: ReactNode;
  children: ReactNode;
  label: string;
  align?: "start" | "end" | "center";
  side?: "top" | "bottom" | "left" | "right";
  triggerClassName?: string;
  className?: string;
  /** Called the first time the panel opens, for content that loads on demand. */
  onOpen?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const opened = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const [container, setContainer] = useState<HTMLElement | undefined>(undefined);
  return (
    <Base.Root
      open={open}
      onOpenChange={(o) => {
        if (o) {
          // Inside a native <dialog> the panel must mount in the dialog, which is in the top layer.
          setContainer((button.current?.closest("dialog[open]") as HTMLElement | null) ?? undefined);
          if (!opened.current) {
            opened.current = true;
            onOpen?.();
          }
        }
        onOpenChange?.(o);
      }}
      modal={false}
    >
      <Base.Trigger ref={button} className={triggerClassName} aria-label={label}>{trigger}</Base.Trigger>
      <Base.Portal container={container}>
        <Base.Positioner className="menu-positioner" side={side} align={align} sideOffset={4} collisionPadding={8}>
          <Base.Popup className={`popover ${className}`} aria-label={label}>{children}</Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
