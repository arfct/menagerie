import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";

/** A modal built on <dialog>: focus is trapped by the platform and returned on close. */
export function Dialog({ title, children, onClose, wide, actions }: { title: ReactNode; children: ReactNode; onClose: () => void; wide?: boolean; actions?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    const close = () => onClose();
    d?.addEventListener("close", close);
    return () => d?.removeEventListener("close", close);
  }, [onClose]);
  return (
    <dialog ref={ref} className={`dialog ${wide ? "dialog-wide" : ""}`} aria-label={typeof title === "string" ? title : undefined}>
      <div className="flex items-center justify-between gap-4">
        <h2 className="headline-small">{title}</h2>
        <button type="button" className="btn btn-icon -mr-2" aria-label="Close" onClick={() => ref.current?.close()}><Icon name="close" /></button>
      </div>
      <div className="mt-4 flex flex-col gap-4">{children}</div>
      {actions && <div className="mt-6 flex justify-end gap-2">{actions}</div>}
    </dialog>
  );
}
