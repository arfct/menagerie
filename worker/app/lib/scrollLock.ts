import { useEffect } from "react";

// While a dialog is open the page behind it holds still (plans/10, The open
// item). The root stops scrolling (overflow hidden, which keeps where the page
// was, so closing puts it back exactly), with the scrollbar's gutter kept so
// nothing shifts sideways where scrollbars take room. iOS scrolls and
// rubber-bands the page under a touch whatever the root's overflow says, so a
// touch that moves is let through only when something inside the dialog can
// scroll that way: the dialog's own body, a strip of pictures, a text box.
// Frames (maps, renderers) get their own touches and never reach this. A
// count, so a dialog opened over the item keeps the lock until both close.
// The feedback sheet, a native <dialog> in a shadow root, takes the same hold
// while it is open (#270).

let held = 0;
let undo: (() => void) | null = null;

/** Whether `el` can scroll further along an axis in the direction of `delta` (a finger moving by delta scrolls the other way). */
export function canScroll(el: { scrollTop: number; scrollHeight: number; clientHeight: number; scrollLeft: number; scrollWidth: number; clientWidth: number }, axis: "x" | "y", delta: number, overflow: string): boolean {
  if (!/auto|scroll/.test(overflow) || delta === 0) return false;
  const [pos, size, view] = axis === "y" ? [el.scrollTop, el.scrollHeight, el.clientHeight] : [el.scrollLeft, el.scrollWidth, el.clientWidth];
  if (size - view < 1) return false;
  // The finger moving down (delta > 0) scrolls toward the start.
  return delta > 0 ? pos > 0 : pos < size - view - 1;
}

/** Elements whose own touches are theirs: text fields and sliders, drawing surfaces, frames. */
const OWN_TOUCH = "input, textarea, select, [contenteditable], iframe, canvas, [data-own-touch]";

/**
 * Walks the event's composed path, so a touch inside a shadow root (the
 * feedback sheet, #270) is judged by the element it landed on rather than by
 * the host element the document sees.
 */
function scrollableAlong(path: EventTarget[], axis: "x" | "y", delta: number): boolean {
  for (const node of path) {
    if (!(node instanceof Element)) continue;
    if (node === document.body || node === document.documentElement) break;
    if (node.matches(OWN_TOUCH)) return true;
    const style = getComputedStyle(node);
    if (canScroll(node, axis, delta, axis === "y" ? style.overflowY : style.overflowX)) return true;
  }
  return false;
}

function lock(): () => void {
  const root = document.documentElement;
  const before = { overflow: root.style.overflow, gutter: root.style.scrollbarGutter, overscroll: root.style.overscrollBehavior };
  const scrollbar = window.innerWidth - root.clientWidth;
  if (scrollbar > 0) root.style.scrollbarGutter = "stable";
  root.style.overflow = "hidden";
  root.style.overscrollBehavior = "none";
  root.dataset.scrollLocked = "true";

  let lastX = 0;
  let lastY = 0;
  const onStart = (e: TouchEvent) => {
    const t = e.touches[0];
    if (t) [lastX, lastY] = [t.clientX, t.clientY];
  };
  const onMove = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!t || e.touches.length > 1 || !e.cancelable) return;
    const dx = t.clientX - lastX;
    const dy = t.clientY - lastY;
    [lastX, lastY] = [t.clientX, t.clientY];
    const axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    if (!scrollableAlong(e.composedPath(), axis, axis === "x" ? dx : dy)) e.preventDefault();
  };
  document.addEventListener("touchstart", onStart, { passive: true, capture: true });
  document.addEventListener("touchmove", onMove, { passive: false, capture: true });
  return () => {
    document.removeEventListener("touchstart", onStart, { capture: true });
    document.removeEventListener("touchmove", onMove, { capture: true });
    root.style.overflow = before.overflow;
    root.style.scrollbarGutter = before.gutter;
    root.style.overscrollBehavior = before.overscroll;
    delete root.dataset.scrollLocked;
  };
}

/** Holds the page still until the returned release runs; holds nest, and releasing twice is harmless. */
export function holdScroll(): () => void {
  if (held++ === 0) undo = lock();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    held = Math.max(0, held - 1);
    if (held === 0) {
      undo?.();
      undo = null;
    }
  };
}

export function useScrollLock(active = true): void {
  useEffect(() => {
    if (!active) return;
    return holdScroll();
  }, [active]);
}
