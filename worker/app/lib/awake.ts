import { useEffect } from "react";

// Keeps the screen on while a thing asks for it (a recipe being cooked
// from, plans/27). The browser drops the lock whenever the page is hidden,
// and may refuse one before the reader has touched the page, so it is asked
// for again when the page shows and at each tap until it is held.

/** Holds the screen awake until the returned function is called. */
export function keepAwake(doc: Document = document, lock: WakeLock | undefined = navigator.wakeLock): () => void {
  if (!lock) return () => {};
  let held: WakeLockSentinel | null = null;
  let asking = false;
  let over = false;
  const ask = async () => {
    if (over || asking || (held && !held.released) || doc.visibilityState !== "visible") return;
    asking = true;
    try {
      held = await lock.request("screen");
      if (over) void held.release();
    } catch {
      /* refused: low battery, or no tap yet */
    } finally {
      asking = false;
    }
  };
  const again = () => void ask();
  doc.addEventListener("visibilitychange", again);
  doc.addEventListener("click", again);
  again();
  return () => {
    over = true;
    doc.removeEventListener("visibilitychange", again);
    doc.removeEventListener("click", again);
    if (held && !held.released) void held.release();
  };
}

export function useAwake(on: boolean) {
  useEffect(() => (on ? keepAwake() : undefined), [on]);
}
