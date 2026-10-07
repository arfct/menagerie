import { useEffect, useRef } from "react";

// The foot of a long list (plans/24): asks for the next page as it comes
// into view, and offers a button for keyboards, readers, and the time
// before the observer runs. Quiet while a page is on its way.

export function LoadMore({ hasMore, busy, onMore, label = "More" }: { hasMore: boolean; busy: boolean; onMore: () => void; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  // The latest callback, read when the sentinel shows, so the observer is made once per list.
  const latest = useRef({ onMore, busy, hasMore });
  useEffect(() => {
    latest.current = { onMore, busy, hasMore };
  });
  useEffect(() => {
    const el = ref.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver((entries) => {
      const { onMore, busy, hasMore } = latest.current;
      if (entries.some((e) => e.isIntersecting) && hasMore && !busy) onMore();
    }, { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore]);
  if (!hasMore) return null;
  return (
    <div ref={ref} className="load-more">
      <button type="button" className="btn btn-text" disabled={busy} onClick={onMore}>{busy ? "Loading…" : label}</button>
    </div>
  );
}
