import { useEffect } from "react";

// Whether the page now rendering is the one the browser asked for by its
// address (plans/74): the server's render, and every render in the browser
// until the app first moves to another address. An item opened that way
// fills the screen; one opened from its list is a dialog over it. The first
// move ends it, not the first effect: a route's code can arrive after the
// root has hydrated.

let settled = false;

/** True on the server, and in the browser until the first navigation inside the app. */
export function arrivedByAddress(): boolean {
  return !settled;
}

/** Called once by the root with the router's history: its first change settles arrival. */
export function useArrivalSettles(history: { subscribe: (cb: () => void) => () => void }): void {
  useEffect(() => {
    const stop = history.subscribe(() => {
      settled = true;
      stop();
    });
    return stop;
  }, [history]);
}
