import { Menu as Base } from "@base-ui/react/menu";
import { useRef, useState, type ReactNode } from "react";
import { Link } from "../lib/nav";
import { Icon } from "./Icon";
import type { IconName } from "../lib/types";

// Menus (plans/31), on Base UI: a trigger and a popup placed beside it,
// with items in rows that keep an icon column at the left, groups with a
// label, radio groups (a pulldown selector in a menu), and submenus. Base
// UI handles placement, dismissal, typeahead, arrow keys, and focus; the
// look is the app's, in app.css on its data attributes. A menu opened
// inside a <dialog> renders inside that dialog, which is in the top
// layer, where a portal to the body would be covered.

type Align = "start" | "end" | "center";
type Side = "top" | "bottom" | "left" | "right" | "inline-start" | "inline-end";

/** On close, focus goes back to the trigger, unless the choice opened a dialog, which has it now. */
export const keepFocusUnlessDialog = () => !document.querySelector(".dialog");

/** The element a popup mounts in: the open <dialog> the trigger sits in, else the body. */
function containerFor(el: HTMLElement | null): HTMLElement | null {
  return (el?.closest("dialog[open]") as HTMLElement | null) ?? null;
}

export function Menu({ trigger, children, align = "end", side = "bottom", label = "More options", triggerClassName = "btn btn-icon", menuClassName = "", open, onOpenChange }: {
  trigger?: ReactNode;
  children: ReactNode;
  align?: Align;
  side?: Side;
  label?: string;
  triggerClassName?: string;
  menuClassName?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  return (
    <Base.Root open={open} onOpenChange={(o) => { if (o) setContainer(containerFor(button.current)); onOpenChange?.(o); }} modal={false}>
      <Base.Trigger ref={button} className={triggerClassName} aria-label={label}>
        {trigger ?? <Icon name="more" />}
      </Base.Trigger>
      <Base.Portal container={container ?? undefined}>
        <Base.Positioner className="menu-positioner" side={side} align={align} sideOffset={4} collisionPadding={8}>
          <Base.Popup className={`menu-popup ${menuClassName}`} finalFocus={keepFocusUnlessDialog}>{children}</Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}

/** The row's parts: the icon column (kept even when empty, so labels align), the label, and what sits at the end. */
function Row({ icon, children, end }: { icon?: IconName; children: ReactNode; end?: ReactNode }) {
  return (
    <>
      <span className="menu-icon">{icon && <Icon name={icon} />}</span>
      <span className="menu-label">{children}</span>
      {end && <span className="menu-end">{end}</span>}
    </>
  );
}

export function MenuItem({ icon, children, onClick, danger, type = "button", disabled, keepOpen }: { icon?: IconName; children: ReactNode; onClick?: () => void; danger?: boolean; type?: "button" | "submit"; disabled?: boolean; keepOpen?: boolean }) {
  return (
    <Base.Item
      className={`menu-item ${danger ? "error" : ""}`}
      disabled={disabled}
      onClick={onClick}
      closeOnClick={!keepOpen}
      // A submit item is a real submit button, so the form around it posts on the click.
      render={type === "submit" ? <button type="submit" /> : undefined}
    >
      <Row icon={icon}>{children}</Row>
    </Base.Item>
  );
}

export function MenuLink({ icon, children, to, href }: { icon?: IconName; children: ReactNode; to?: string; href?: string }) {
  return (
    <Base.LinkItem className="menu-item" closeOnClick render={to ? <Link to={to} /> : <a href={href} />}>
      <Row icon={icon}>{children}</Row>
    </Base.LinkItem>
  );
}

export function MenuSeparator() {
  return <Base.Separator className="menu-sep" />;
}

/** Items under a label. */
export function MenuGroup({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <Base.Group className="menu-group">
      <Base.GroupLabel className="menu-head">{label}</Base.GroupLabel>
      {children}
    </Base.Group>
  );
}

/** A pulldown selector in a menu: the chosen option carries a check in the icon column. */
export function MenuRadio<T extends string>({ label, value, options, onChange, keepOpen }: { label?: ReactNode; value: T; options: { value: T; label: ReactNode; icon?: IconName; hint?: ReactNode }[]; onChange: (v: T) => void; keepOpen?: boolean }) {
  const items = (
    <Base.RadioGroup value={value} onValueChange={(v) => onChange(v as T)}>
      {options.map((o) => (
        <Base.RadioItem key={o.value} value={o.value} className="menu-item menu-radio" closeOnClick={!keepOpen}>
          <span className="menu-icon">
            <Base.RadioItemIndicator className="menu-check"><Icon name="check" /></Base.RadioItemIndicator>
            {o.icon && <Icon name={o.icon} className="menu-radio-icon" />}
          </span>
          <span className="menu-label">{o.label}</span>
          {o.hint && <span className="menu-end muted">{o.hint}</span>}
        </Base.RadioItem>
      ))}
    </Base.RadioGroup>
  );
  return label ? (
    <Base.Group className="menu-group">
      <Base.GroupLabel className="menu-head">{label}</Base.GroupLabel>
      {items}
    </Base.Group>
  ) : items;
}

/** A row that opens another menu beside it (over it, on a touch screen, with this one stepping back). */
export function Submenu({ icon, label, value, children, disabled }: { icon?: IconName; label: ReactNode; /** The current choice, shown at the end of the row: a pulldown selector's face. */ value?: ReactNode; children: ReactNode; disabled?: boolean }) {
  return (
    <Base.SubmenuRoot disabled={disabled}>
      <Base.SubmenuTrigger className="menu-item menu-submenu">
        <Row icon={icon} end={<>{value !== undefined && <span className="muted">{value}</span>}<Icon name="next" className="menu-chevron" /></>}>{label}</Row>
      </Base.SubmenuTrigger>
      <Base.Portal>
        <Base.Positioner className="menu-positioner" side="inline-end" align="start" sideOffset={2} alignOffset={-8} collisionPadding={8}>
          <Base.Popup className="menu-popup">{children}</Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.SubmenuRoot>
  );
}
