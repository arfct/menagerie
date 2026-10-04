import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

// The page's part of the band (plans/11): a caption beside the view's title,
// on the column line after it, and actions at the band's right end. On a
// phone the band has no room for a caption, so it heads the page instead;
// actions stay in the bar.

const noSubscribe = () => () => {};

function useSlot(id: string): HTMLElement | null {
  return useSyncExternalStore(noSubscribe, () => document.getElementById(id), () => null);
}

export function PageHeader({ caption, actions }: { caption?: ReactNode; actions?: ReactNode }) {
  const captionSlot = useSlot("band-caption");
  const actionsSlot = useSlot("band-actions");
  return (
    <>
      {caption && captionSlot && createPortal(caption, captionSlot)}
      {actions && actionsSlot && createPortal(actions, actionsSlot)}
      {caption && <p className="pointer-events-none relative z-10 body-medium muted expanded:hidden">{caption}</p>}
    </>
  );
}
