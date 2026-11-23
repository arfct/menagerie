// The column on a wide screen collapses to its icons (plans/53). A choice the
// person made is kept in localStorage and holds at every width; with none, the
// column is collapsed below 1024 pixels (a folding phone opened, a tablet held
// upright, a narrow window) and open above. The effective state lives on
// <html data-rail>, set before paint so the page never lays out twice.
//
// Inside a frame (plans/70) the column is hidden at every width and the page
// takes the frame's whole width. The person can show it for the tab's
// session; that choice is kept in sessionStorage under its own key, so it
// never touches the one kept for visits at the top level. The same script
// marks <html data-framed>, which the minimal shell's CSS keys on, so the
// first paint in a frame is already the minimal one.

export type Rail = "open" | "collapsed" | "hidden";

/** Wider than a phone and narrower than this, the column starts collapsed. */
export const RAIL_AUTO_COLLAPSE = "(max-width: 1023px)";

/** The person's choice at the top level, in localStorage. */
export const RAIL_KEY = "rail";
/** The person's choice inside a frame, for the tab's session, in sessionStorage. */
export const FRAMED_RAIL_KEY = "framedRail";

/**
 * The column's state. At the top level: the stored choice, else collapsed
 * when the window is narrow. In a frame: open only when the person opened it
 * in this session, else hidden.
 */
export function railFor(framed: boolean, stored: string | null, narrow: boolean): Rail {
  if (framed) return stored === "open" ? "open" : "hidden";
  if (stored === "open" || stored === "collapsed") return stored;
  return narrow ? "collapsed" : "open";
}

/** Where a choice is kept: the frame's session, or the browser's top-level choice. */
export function railStore(framed: boolean): { area: "sessionStorage" | "localStorage"; key: string } {
  return framed ? { area: "sessionStorage", key: FRAMED_RAIL_KEY } : { area: "localStorage", key: RAIL_KEY };
}

/** What closing the column does: hides it in a frame, collapses it to its icons elsewhere. */
export const closedRail = (framed: boolean): Rail => (framed ? "hidden" : "collapsed");

/**
 * Runs in <head> before paint: marks a framed page, sets data-rail as
 * railFor does (written out by hand; tests/framed-shell.test.ts runs it),
 * and at the top level follows the width while nothing is stored.
 */
export const RAIL_SCRIPT = `(function(){var d=document.documentElement,f=window.parent!==window,m=matchMedia(${JSON.stringify(RAIL_AUTO_COLLAPSE)});if(f)d.dataset.framed="";function s(){var r=null;try{r=f?sessionStorage.getItem(${JSON.stringify(FRAMED_RAIL_KEY)}):localStorage.getItem(${JSON.stringify(RAIL_KEY)})}catch(e){}d.dataset.rail=f?(r==="open"?"open":"hidden"):r==="open"||r==="collapsed"?r:m.matches?"collapsed":"open";dispatchEvent(new Event("railchange"))}s();if(!f){m.addEventListener("change",s);addEventListener("storage",function(e){if(e.key===${JSON.stringify(RAIL_KEY)})s()})}})();`;

export function subscribeRail(cb: () => void): () => void {
  window.addEventListener("railchange", cb);
  return () => window.removeEventListener("railchange", cb);
}

export const readRail = (): Rail => {
  const r = document.documentElement.dataset.rail;
  return r === "collapsed" || r === "hidden" ? r : "open";
};
export const serverRail = (): Rail => "open";

/** Whether the head script marked the page framed. False on the server. */
export const isFramedPage = (): boolean => typeof document !== "undefined" && document.documentElement.dataset.framed !== undefined;

/** Keeps the person's choice where it belongs (railStore) and applies it at once. */
export function setRail(rail: Rail) {
  const { area, key } = railStore(isFramedPage());
  try {
    window[area].setItem(key, rail);
  } catch {
    // Storage may be blocked (a sandboxed frame); the attribute still applies for this page.
  }
  document.documentElement.dataset.rail = rail;
  window.dispatchEvent(new Event("railchange"));
}
