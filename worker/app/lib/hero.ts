import { useSyncExternalStore } from "react";

// The item in motion between its thumbnail and its dialog (plans/10, plans/23).
// The thumbnail carries the shared view-transition name while its item is
// opening or closing; the dialog carries it while open. Set before the
// navigation starts so the old snapshot has it, cleared after the closing
// transition has had time to finish.

let current: string | null = null;
const listeners = new Set<() => void>();
let clearTimer: ReturnType<typeof setTimeout> | undefined;

function emit() {
  for (const l of listeners) l();
}

export const hero = {
  get id() {
    return current;
  },
  set(id: string | null) {
    clearTimeout(clearTimer);
    if (current === id) return;
    current = id;
    emit();
  },
  /** Forgets the item after the transition has run. */
  release(after = 600) {
    clearTimeout(clearTimer);
    clearTimer = setTimeout(() => {
      current = null;
      emit();
    }, after);
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useHero(): string | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}
