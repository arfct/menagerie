import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";

// Coming back to the page refreshes it: when the tab shows again or the
// window takes focus, the page's data and the session (the rail, the bell)
// load again in place, the old data on screen until the new arrives.
// Nothing polls; this is the only trigger. Not more than every ten seconds,
// and never while a field has focus, so a refresh doesn't land under typing.

const MIN_GAP_MS = 10_000;

/** Whether a refresh on refocus is running, for the band's spinner. */
export function useRefreshOnRefocus(): boolean {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let last = Date.now();
    let busy = false;
    const refresh = async () => {
      if (busy || document.visibilityState !== "visible" || Date.now() - last < MIN_GAP_MS) return;
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.matches("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
      busy = true;
      last = Date.now();
      setRefreshing(true);
      try {
        // Every query goes stale, and the open page's loaders run again;
        // `sync` waits for them, so the spinner lasts as long as the load.
        await queryClient.invalidateQueries();
        await router.invalidate({ sync: true });
      } catch {
        // A failed refresh leaves the page as it was.
      } finally {
        busy = false;
        setRefreshing(false);
      }
    };
    const onRefocus = () => void refresh();
    document.addEventListener("visibilitychange", onRefocus);
    window.addEventListener("focus", onRefocus);
    return () => {
      document.removeEventListener("visibilitychange", onRefocus);
      window.removeEventListener("focus", onRefocus);
    };
  }, [router, queryClient]);

  return refreshing;
}
