import { useLayoutEffect, useRef } from "react";

// A grid's things come in from the middle of what's on screen outwards:
// each card waits in proportion to its distance, in cards, from the center
// of the grid's visible part. The grid renders with `data-reveal-on`, which
// holds its cards back (app.css) until this has measured them, so the
// server's first paint doesn't flash and then animate. Cards added later
// (the next page) just appear.

const STEP_MS = 80;
const MAX_DELAY_MS = 480;
const DURATION_MS = 460;

export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const grid = ref.current;
    if (!grid) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      grid.dataset.reveal = "done";
      return;
    }
    const items = [...grid.children] as HTMLElement[];
    const box = grid.getBoundingClientRect();
    const top = Math.max(box.top, 0);
    const bottom = Math.min(box.bottom, window.innerHeight);
    const cx = box.left + box.width / 2;
    const cy = bottom > top ? (top + bottom) / 2 : box.top + box.height / 2;
    const pitch = items[0]?.getBoundingClientRect().width || 200;
    const distances = items.map((el) => {
      const r = el.getBoundingClientRect();
      const onScreen = r.bottom > 0 && r.top < window.innerHeight;
      return onScreen ? Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy) / pitch : null;
    });
    // The nearest cards start at once, wherever the center falls between them.
    const nearest = Math.min(...distances.filter((d): d is number => d !== null));
    let longest = 0;
    items.forEach((el, i) => {
      const d = distances[i];
      const delay = d === null ? 0 : Math.min(MAX_DELAY_MS, Math.round((d - nearest) * STEP_MS));
      el.style.setProperty("--reveal-delay", `${delay}ms`);
      longest = Math.max(longest, delay);
    });
    grid.dataset.reveal = "running";
    // Done, the cards drop their animation, so nothing replays it (a re-render, a drag, a view transition).
    const done = window.setTimeout(() => {
      grid.dataset.reveal = "done";
      for (const el of items) el.style.removeProperty("--reveal-delay");
    }, longest + DURATION_MS + 50);
    return () => window.clearTimeout(done);
  }, []);
  return ref;
}
