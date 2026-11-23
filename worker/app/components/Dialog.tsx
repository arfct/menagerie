import { Dialog as Base } from "@base-ui/react/dialog";
import { useEffect, useId, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { useDimPage } from "../lib/dim";
import { useScrollLock } from "../lib/scrollLock";

// A modal (plans/31), on Base UI's Dialog: focus is trapped and returned on
// close; it grows in as it opens; a click outside it, or Escape, closes it;
// there is no close box. The page behind recedes (useDimPage) instead of a
// scrim. A dialog opened over a dialog steps the one beneath back as a
// stack: every open dialog knows how many opened after it, whatever part
// of the tree they were opened from, and sets --nested-dialogs for the CSS.
// Base UI holds the page's scroll while a modal is open; useScrollLock adds
// the touch guard iOS needs and shares its count with the open item's.

const stack: string[] = [];
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
/** The number of dialogs opened after this one. */
function useDepthBelow(id: string): number {
  useEffect(() => {
    stack.push(id);
    notify();
    return () => {
      const i = stack.indexOf(id);
      if (i >= 0) stack.splice(i, 1);
      notify();
    };
  }, [id]);
  return useSyncExternalStore(subscribe, () => (stack.includes(id) ? stack.length - 1 - stack.indexOf(id) : 0), () => 0);
}

export function Dialog({ title, children, onClose, wide, actions }: { title: ReactNode; children: ReactNode; onClose: () => void; wide?: boolean; actions?: ReactNode }) {
  useDimPage();
  useScrollLock();
  const id = useId();
  const below = useDepthBelow(id);
  return (
    <Base.Root open onOpenChange={(o) => { if (!o) onClose(); }} modal>
      <Base.Portal>
        {/* Takes the click outside; sits over the dialogs beneath, so only the top one is live. */}
        <Base.Backdrop className="dialog-backdrop" />
        <Base.Popup
          className={`dialog ${wide ? "dialog-wide" : ""}`}
          data-below={below || undefined}
          style={{ "--nested-dialogs": below } as CSSProperties}
        >
          <div className="dialog-body">
            {/* The title names the dialog for assistive technology, whatever it holds. */}
            <Base.Title className="headline-small">{title}</Base.Title>
            <div className="mt-4 flex flex-col gap-4">{children}</div>
            {actions && <div className="mt-6 flex justify-end gap-2">{actions}</div>}
          </div>
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}
