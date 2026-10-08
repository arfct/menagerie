import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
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

// The context menu: one at a time for the whole app, opened by a right
// click, a long press on touch, the keyboard's menu key or Shift+F10, or a
// "more" button, at the pointer or under the button, kept on screen. Arrow
// keys move, Enter or Space chooses, Escape or a press outside closes and
// returns focus where it was. Things declare their entries; the menu does
// the rest.

export type MenuEntry =
  | { label: string; icon?: IconName; onSelect: () => void; danger?: boolean; disabled?: boolean; checked?: boolean }
  | { heading: string }
  | "separator";

type Opened = { entries: MenuEntry[]; x: number; y: number; origin: HTMLElement | null; anchored: boolean };

const Ctx = createContext<((entries: MenuEntry[], at: { x: number; y: number } | HTMLElement) => void) | null>(null);

const MARGIN = 8;
const LONG_PRESS_MS = 500;

export function ContextMenuProvider({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const open = useCallback((entries: MenuEntry[], at: { x: number; y: number } | HTMLElement) => {
    if (entries.length === 0) return;
    const origin = (document.activeElement as HTMLElement | null) ?? null;
    if (at instanceof HTMLElement) {
      const r = at.getBoundingClientRect();
      setOpened({ entries, x: r.right, y: r.bottom + 4, origin: at, anchored: true });
    } else setOpened({ entries, x: at.x, y: at.y, origin, anchored: false });
  }, []);
  return (
    <Ctx.Provider value={open}>
      {children}
      {opened && <MenuSurface key={`${opened.x},${opened.y}`} opened={opened} onClose={() => setOpened(null)} />}
    </Ctx.Provider>
  );
}

function MenuSurface({ opened, onClose }: { opened: Opened; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);

  // Placed at the pointer, flipped left or up when it would run off an edge; under a button, right-aligned to it.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.visualViewport?.height ?? window.innerHeight;
    let left = opened.anchored ? opened.x - r.width : opened.x;
    let top = opened.y;
    if (!opened.anchored && left + r.width > vw - MARGIN) left = opened.x - r.width;
    if (top + r.height > vh - MARGIN) top = opened.anchored ? opened.y - r.height - 40 : opened.y - r.height;
    setAt({ left: Math.max(MARGIN, Math.min(left, vw - r.width - MARGIN)), top: Math.max(MARGIN, Math.min(top, vh - r.height - MARGIN)) });
  }, [opened]);

  const items = () => [...(ref.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]:not(:disabled), [role=menuitemcheckbox]:not(:disabled)") ?? [])];
  useEffect(() => {
    if (at) items()[0]?.focus();
  }, [at]);

  const close = useCallback(
    (refocus = true) => {
      onClose();
      if (refocus) opened.origin?.focus?.();
    },
    [onClose, opened.origin],
  );

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close(false);
    };
    const onAway = () => close(false);
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("resize", onAway);
    window.addEventListener("blur", onAway);
    window.addEventListener("scroll", onAway, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("resize", onAway);
      window.removeEventListener("blur", onAway);
      window.removeEventListener("scroll", onAway, true);
    };
  }, [close]);

  const onKeyDown = (e: ReactKeyboardEvent) => {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    const move = (to: number) => {
      e.preventDefault();
      list[(to + list.length) % list.length]?.focus();
    };
    if (e.key === "ArrowDown") move(i + 1);
    else if (e.key === "ArrowUp") move(i - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(list.length - 1);
    else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") close(false);
    else if (e.key.length === 1 && /\S/.test(e.key)) {
      // Typing a letter jumps to the next entry that starts with it.
      const k = e.key.toLowerCase();
      const next = list.findIndex((b, j) => j > i && b.textContent?.trim().toLowerCase().startsWith(k));
      const first = list.findIndex((b) => b.textContent?.trim().toLowerCase().startsWith(k));
      if (next >= 0 || first >= 0) move(next >= 0 ? next : first);
    }
  };

  return createPortal(
    <div
      ref={ref}
      role="menu"
      className="menu context-menu"
      style={at ? { left: at.left, top: at.top } : { left: 0, top: 0, visibility: "hidden" }}
      onKeyDown={onKeyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {opened.entries.map((entry, i) => {
        if (entry === "separator") return <div key={i} role="separator" className="menu-sep" />;
        if ("heading" in entry) return <div key={i} className="menu-head type-label">{entry.heading}</div>;
        return (
          <button
            key={i}
            type="button"
            role={entry.checked === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-checked={entry.checked}
            className={`menu-item ${entry.danger ? "error" : ""}`}
            disabled={entry.disabled}
            onClick={() => {
              close(false);
              entry.onSelect();
            }}
          >
            <Icon name={entry.checked ? "check" : (entry.icon ?? "circle")} className={entry.icon || entry.checked ? "" : "invisible"} />
            {entry.label}
          </button>
        );
      })}
    </div>,
    document.body,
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
