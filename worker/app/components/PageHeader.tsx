import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router";
import { Icon } from "./Icon";

// The page's part of the band (plans/11): a back button hanging just left of
// the title; optionally a title in place of the view's; a
// caption beside the title, on the column line after it; and actions at the
// band's right end. On a phone the band has no room for a caption, so it
// and the actions head the page instead; the title stays in the bar.

const noSubscribe = () => () => {};

function useSlot(id: string): HTMLElement | null {
  return useSyncExternalStore(noSubscribe, () => document.getElementById(id), () => null);
}

export function PageHeader({ title, back, caption, actions }: { title?: ReactNode; back?: string; caption?: ReactNode; actions?: ReactNode }) {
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
        <div className="relative z-10 mb-4 flex items-start gap-3 expanded:hidden">
          {caption && <p className="pointer-events-none grow body-medium muted">{caption}</p>}
          {actions && <div className="band-actions-inline ml-auto flex items-center">{actions}</div>}
        </div>
      )}
    </>
  );
}

/** Back one step in history, or to `fallback` when the page was opened directly. */
function BackButton({ fallback }: { fallback: string }) {
  const navigate = useNavigate();
  const goBack = () => (window.history.length > 1 ? navigate(-1) : navigate(fallback));
  return (
    <button type="button" className="band-back" aria-label="Back" title="Back" onClick={goBack}>
      <Icon name="back" />
    </button>
  );
}
