import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useGo } from "../lib/nav";
import { Icon } from "./Icon";

// The page's part of the band (plans/11): a back button hanging just left of
// the title; optionally a title in place of the view's; a
// caption beside the title, on the column line after it; and actions at the
// band's right end. On a phone the band has no room for a caption, so it
// and the actions head the page instead, on one row; the title stays in the
// bar. There the caption is `brief` when the page gives one: the one fact
// that matters most (a count), on one line and cut short with an ellipsis
// before it would wrap. What it leaves out goes in a menu's status line.

const noSubscribe = () => () => {};

function useSlot(id: string): HTMLElement | null {
  return useSyncExternalStore(noSubscribe, () => document.getElementById(id), () => null);
}

export function PageHeader({ title, back, caption, brief, actions }: { title?: ReactNode; back?: string; caption?: ReactNode; /** The caption on a phone: one line. */ brief?: ReactNode; actions?: ReactNode }) {
  const titleSlot = useSlot("band-title");
  const backSlot = useSlot("band-back");
  const captionSlot = useSlot("band-caption");
  const actionsSlot = useSlot("band-actions");
  return (
    <>
      {back && backSlot && createPortal(<BackButton fallback={back} />, backSlot)}
      {title && titleSlot && createPortal(<h1 className="view-title page-title">{title}</h1>, titleSlot)}
      {caption && captionSlot && createPortal(caption, captionSlot)}
      {actions && actionsSlot && createPortal(actions, actionsSlot)}
      {(caption || actions) && (
        <div className="page-meta expanded:hidden">
          {(brief ?? caption) && <p className={`page-caption body-medium muted${brief ? " brief" : ""}`}>{brief ?? caption}</p>}
          {actions && <div className="band-actions-inline">{actions}</div>}
        </div>
      )}
    </>
  );
}

/** Back one step in history, or to `fallback` when the page was opened directly. */
function BackButton({ fallback }: { fallback: string }) {
  const navigate = useGo();
  const goBack = () => (window.history.length > 1 ? navigate(-1) : navigate(fallback));
  return (
    <button type="button" className="band-back" aria-label="Back" title="Back" onClick={goBack}>
      <Icon name="back" />
    </button>
  );
}
