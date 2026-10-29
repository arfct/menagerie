// The column on a wide screen collapses to its icons (plans/53). A choice the
// person made is kept in localStorage and holds at every width; with none, the
// column is collapsed below 1024 pixels (a folding phone opened, a tablet held
// upright, a narrow window) and open above. The effective state lives on
// <html data-rail>, set before paint so the page never lays out twice.

export type Rail = "open" | "collapsed";

/** Wider than a phone and narrower than this, the column starts collapsed. */
export const RAIL_AUTO_COLLAPSE = "(max-width: 1023px)";

/** Runs in <head> before paint: sets data-rail from the stored choice, else from the width, and follows the width while nothing is stored. */
export const RAIL_SCRIPT = `(function(){var d=document.documentElement,m=matchMedia(${JSON.stringify(RAIL_AUTO_COLLAPSE)});function s(){var r=null;try{r=localStorage.getItem("rail")}catch(e){}d.dataset.rail=r==="open"||r==="collapsed"?r:m.matches?"collapsed":"open";dispatchEvent(new Event("railchange"))}s();m.addEventListener("change",s);addEventListener("storage",function(e){if(e.key==="rail")s()})})();`;

export function subscribeRail(cb: () => void): () => void {
  window.addEventListener("railchange", cb);
  return () => window.removeEventListener("railchange", cb);
}

export const readRail = (): Rail => (document.documentElement.dataset.rail === "collapsed" ? "collapsed" : "open");
export const serverRail = (): Rail => "open";

/** Keeps the person's choice and applies it at once. */
export function setRail(rail: Rail) {
  try {
    localStorage.setItem("rail", rail);
  } catch {
    // Storage may be blocked; the attribute still applies for this page.
  }
  document.documentElement.dataset.rail = rail;
  window.dispatchEvent(new Event("railchange"));
}
