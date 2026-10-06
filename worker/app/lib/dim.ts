import { useEffect } from "react";

// While a dialog is open the page behind it recedes: half opacity and 95%
// scale about the middle of what is on screen, instead of a black scrim.
// Dialogs render outside the page (portals), so only the page moves. A
// count, so two dialogs at once keep the page dimmed until both close.

let open = 0;

export function useDimPage(active = true): void {
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    // The page scales about the middle of the screen; CSS adds half the viewport to where the page is scrolled.
    if (open === 0) root.style.setProperty("--dim-scroll", `${window.scrollY}px`);
    open++;
    root.dataset.dimmed = "true";
    return () => {
      open = Math.max(0, open - 1);
      if (open === 0) delete root.dataset.dimmed;
    };
  }, [active]);
}

/** The item a list last opened, so the closing transition can land on its thumbnail (ItemOverlay). */
export const hero: { id: string | null } = { id: null };
