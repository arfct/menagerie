import { Menu as Base } from "@base-ui/react/menu";
import { createContext, useCallback, useContext, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useGo } from "../lib/nav";
import { afterWrite } from "../lib/queries";
import type { MenuDeps } from "../lib/menus";
import type { IconName } from "../lib/types";
import { useRoot } from "../lib/session";
import { useAsk } from "./Ask";
import { useSnackbar } from "./Snackbar";
import { Icon } from "./Icon";
import { keepFocusUnlessDialog, MenuItem, MenuRadio, MenuSeparator, Submenu } from "./Menu";

// The context menu: one at a time for the whole app, opened by a right
// click, a long press on touch, the keyboard's menu key or Shift+F10, or a
// "more" button, at the pointer or under the button, kept on screen.
// Things declare their entries; the menu does the rest. On Base UI's Menu
// (plans/31), with no trigger of its own: the anchor is the point or the
// button it opened from. Arrow keys move, typing jumps, Enter or Space
// chooses, Escape or a press outside closes and returns focus where it was.

export type MenuEntry =
  | { label: string; icon?: IconName; onSelect: () => void; danger?: boolean; disabled?: boolean; checked?: boolean }
  | { label: string; icon?: IconName; submenu: MenuEntry[]; disabled?: boolean }
  | { label: string; icon?: IconName; radio: { value: string; options: { value: string; label: string; icon?: IconName }[]; onChange: (v: string) => void } }
  | { heading: string }
  | "separator";

type Opened = { entries: MenuEntry[]; anchor: HTMLElement | { getBoundingClientRect: () => DOMRect }; origin: HTMLElement | null; anchored: boolean };

const Ctx = createContext<((entries: MenuEntry[], at: { x: number; y: number } | HTMLElement) => void) | null>(null);

const LONG_PRESS_MS = 500;

export function ContextMenuProvider({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const open = useCallback((entries: MenuEntry[], at: { x: number; y: number } | HTMLElement) => {
    if (entries.length === 0) return;
    const origin = (document.activeElement as HTMLElement | null) ?? null;
    if (at instanceof HTMLElement) setOpened({ entries, anchor: at, origin: at, anchored: true });
    else setOpened({ entries, anchor: { getBoundingClientRect: () => new DOMRect(at.x, at.y, 0, 0) }, origin, anchored: false });
  }, []);
  return (
    <Ctx.Provider value={open}>
      {children}
      {opened && <MenuSurface opened={opened} onClose={() => setOpened(null)} />}
    </Ctx.Provider>
  );
}

/** The entries as rows; a submenu's and a radio's nest. */
function Entries({ entries }: { entries: MenuEntry[] }) {
  return (
    <>
      {entries.map((entry, i) => {
        if (entry === "separator") return <MenuSeparator key={i} />;
        if ("heading" in entry) return <div key={i} className="menu-head">{entry.heading}</div>;
        if ("submenu" in entry) return <Submenu key={i} icon={entry.icon} label={entry.label} disabled={entry.disabled}><Entries entries={entry.submenu} /></Submenu>;
        if ("radio" in entry) {
          const current = entry.radio.options.find((o) => o.value === entry.radio.value);
          return (
            <Submenu key={i} icon={entry.icon} label={entry.label} value={current?.label}>
              <MenuRadio value={entry.radio.value} options={entry.radio.options} onChange={entry.radio.onChange} />
            </Submenu>
          );
        }
        return (
          <MenuItem key={i} icon={entry.checked ? "check" : entry.icon} danger={entry.danger} disabled={entry.disabled} onClick={entry.onSelect}>
            {entry.label}
          </MenuItem>
        );
      })}
    </>
  );
}

function MenuSurface({ opened, onClose }: { opened: Opened; onClose: () => void }) {
  // A dialog in the top layer covers a body portal; the menu mounts in the dialog it opened from.
  const container = (opened.origin?.closest("dialog[open]") as HTMLElement | null) ?? undefined;
  return (
    <Base.Root
      open
      onOpenChange={(o) => {
        if (o) return;
        onClose();
        if (keepFocusUnlessDialog()) opened.origin?.focus?.();
      }}
      modal={false}
    >
      <Base.Portal container={container}>
        <Base.Positioner className="menu-positioner" anchor={opened.anchor} side={opened.anchored ? "bottom" : "right"} align={opened.anchored ? "end" : "start"} sideOffset={opened.anchored ? 4 : 2} collisionPadding={8}>
          <Base.Popup
            className="menu-popup context-menu"
            onContextMenu={(e) => e.preventDefault()}
            // Opened from the keyboard, the first row takes focus; from a pointer, the menu itself does, so arrow keys work either way.
            ref={(el) => { if (el && !el.contains(document.activeElement)) (opened.anchored ? (el.querySelector<HTMLElement>("[role^=menuitem]:not([data-disabled])") ?? el) : el).focus({ preventScroll: true }); }}
          >
            <Entries entries={opened.entries} />
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}

/**
 * What a thing spreads on its element to have a context menu: right click,
 * long press, and the menu key. The entries are built when the menu opens,
 * so they always reflect the thing's current state.
 */
export function useContextMenu(entries: () => MenuEntry[]) {
  const open = useContext(Ctx);
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cancel = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };
  return {
    onContextMenu(e: ReactMouseEvent) {
      if (!open) return;
      e.preventDefault();
      e.stopPropagation();
      open(entries(), { x: e.clientX, y: e.clientY });
    },
    onKeyDown(e: ReactKeyboardEvent<HTMLElement>) {
      if (!open || !(e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey))) return;
      e.preventDefault();
      open(entries(), e.currentTarget);
    },
    onPointerDown(e: ReactPointerEvent) {
      fired.current = false;
      if (!open || e.pointerType !== "touch") return;
      const x = e.clientX;
      const y = e.clientY;
      press.current = {
        x,
        y,
        timer: setTimeout(() => {
          fired.current = true;
          press.current = null;
          navigator.vibrate?.(10);
          open(entries(), { x, y });
        }, LONG_PRESS_MS),
      };
    },
    onPointerMove(e: ReactPointerEvent) {
      if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    /** A long press that opened the menu should not also follow the link. */
    onClickCapture(e: ReactMouseEvent) {
      if (fired.current) {
        e.preventDefault();
        e.stopPropagation();
        fired.current = false;
      }
    },
  };
}

/** The same menu from a button, for pointers that hover and for anyone who does not know to right-click. */
export function MoreButton({ entries, label = "More", className = "" }: { entries: () => MenuEntry[]; label?: string; className?: string }) {
  const open = useContext(Ctx);
  return (
    <button
      type="button"
      className={`btn btn-icon more-button ${className}`}
      aria-label={label}
      aria-haspopup="menu"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        open?.(entries(), e.currentTarget);
      }}
    >
      <Icon name="more" />
    </button>
  );
}

/** What the menu builders in lib/menus need, from the app around them. */
export function useMenuDeps(): MenuDeps {
  const ask = useAsk();
  const snackbar = useSnackbar();
  const go = useGo();
  const router = useRouter();
  const queryClient = useQueryClient();
  const root = useRoot();
  return { ask, snack: (m, a) => snackbar.show(m, a), navigate: (to, opts) => void go(to, opts), revalidate: () => void afterWrite(queryClient, router, "all"), origin: root.origin };
}
