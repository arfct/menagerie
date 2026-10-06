import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useDimPage } from "../lib/dim";

const noop = () => () => {};

/**
 * A modal built on <dialog>: focus is trapped by the platform and returned
 * on close. It grows in as it opens, and a click outside it, or Escape,
 * closes it; there is no close box.
 */
export function Dialog({ title, children, onClose, wide, actions }: { title: ReactNode; children: ReactNode; onClose: () => void; wide?: boolean; actions?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // The page behind recedes instead of a scrim; the dialog lives outside it (a portal) so it does not recede too.
  useDimPage();
  // Null on the server and during hydration, the body after: a portal cannot hydrate in place.
  const host = useSyncExternalStore(noop, () => document.body, () => null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    const close = () => onClose();
    d?.addEventListener("close", close);
    return () => d?.removeEventListener("close", close);
  }, [onClose, host]);
  if (!host) return null;
  return createPortal(
    <dialog
      ref={ref}
      className={`dialog ${wide ? "dialog-wide" : ""}`}
      aria-label={typeof title === "string" ? title : undefined}
      // The dialog's own box is what a click outside its content lands on.
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close();
      }}
    >
      <div className="dialog-body">
        <h2 className="headline-small">{title}</h2>
        <div className="mt-4 flex flex-col gap-4">{children}</div>
        {actions && <div className="mt-6 flex justify-end gap-2">{actions}</div>}
      </div>
    </dialog>,
    host,
  );
}
