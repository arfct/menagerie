import { useEffect, useRef, type RefObject } from "react";

// Drag down to dismiss (plans/10, The open item): on a phone, where the open
// item fills the screen, it is a sheet that the finger can pull away. The drag
// starts on the header, or anywhere once the body is scrolled to its top, and
// only downward and mostly vertical, so sideways swipes (back, a strip of
// pictures) and scrolling the body up stay what they were. The panel follows
// the finger over the plain surface (the page behind isn't drawn while the
// item covers it, plans/74); let go past a quarter of the screen, or flick
// down, and it leaves, otherwise it springs back. Text fields, frames (maps), and canvases keep their own touches.

/** Movement under this many pixels doesn't yet say which way the finger is going. */
export const SLOP = 8;
/** Let go past this share of the screen's height and the sheet leaves. */
export const DISTANCE = 0.25;
/** Or flicked down at least this fast (pixels per millisecond), past the slop. */
export const FLICK = 0.5;

/** What a touch that has moved by dx, dy becomes: a drag, nothing yet, or not ours. */
export function intent(dx: number, dy: number, canStart: boolean): "drag" | "wait" | "no" {
  if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return "wait";
  if (!canStart || dy <= 0 || Math.abs(dx) >= Math.abs(dy)) return "no";
  return "drag";
}

/** Whether a drag let go at `dy` pixels down, moving at `velocity` px/ms, dismisses on a screen `height` tall. */
export function dismisses(dy: number, velocity: number, height: number): boolean {
  return dy >= height * DISTANCE || (velocity >= FLICK && dy > SLOP);
}

const OWN_TOUCH = "input, textarea, select, [contenteditable], iframe, canvas, [data-own-touch], [role=menu], [role=slider]";

/** True when something between the touch and the panel is scrolled down, so the finger means to scroll it back up. */
function innerScrolled(target: Element, panel: HTMLElement): boolean {
  for (let el: Element | null = target; el && el !== panel; el = el.parentElement) {
    if (el.scrollTop > 0 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true;
  }
  return false;
}

export function useDragToDismiss(panel: RefObject<HTMLElement | null>, { enabled, media, handle, onDismiss }: {
  /** False until the panel is in the document (a portal renders nothing on the server's pass). */ enabled: boolean;
  /** When it applies: the media query under which the panel fills the screen. */ media: string;
  /** The part that drags whatever the body's scroll (the header). */ handle: string;
  onDismiss: () => void;
}): void {
  // Read when the sheet leaves, so a new callback each render doesn't restart a drag in progress.
  const dismiss = useRef(onDismiss);
  useEffect(() => {
    dismiss.current = onDismiss;
  }, [onDismiss]);
  useEffect(() => {
    const el = panel.current;
    if (!enabled || !el) return;
    const fills = window.matchMedia(media);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const root = document.documentElement;
    let state: "idle" | "wait" | "drag" | "leaving" = "idle";
    let canStart = false;
    let onHandle = false;
    let x0 = 0;
    let y0 = 0;
    let dy = 0;
    let samples: { t: number; y: number }[] = [];

    const place = (y: number, animate: boolean) => {
      el.style.transition = animate && !still.matches ? "translate 240ms cubic-bezier(0.2, 0, 0, 1)" : "none";
      el.style.translate = y ? `0 ${y}px` : "";
      root.style.setProperty("--dismiss", String(Math.min(1, Math.max(0, y / window.innerHeight))));
    };
    const settle = () => {
      root.removeAttribute("data-dragging");
      el.classList.remove("dragging");
    };

    const onStart = (e: TouchEvent) => {
      state = "idle";
      if (!fills.matches || e.touches.length !== 1) return;
      const target = e.target as Element;
      if (target.closest(OWN_TOUCH)) return;
      onHandle = Boolean(target.closest(handle));
      canStart = onHandle || (el.scrollTop <= 0 && !innerScrolled(target, el));
      if (!canStart) return;
      const t = e.touches[0]!;
      [x0, y0, dy] = [t.clientX, t.clientY, 0];
      samples = [{ t: e.timeStamp, y: t.clientY }];
      state = "wait";
    };
    const onMove = (e: TouchEvent) => {
      if (state !== "wait" && state !== "drag") return;
      const t = e.touches[0];
      if (!t || e.touches.length !== 1) return;
      if (state === "wait") {
        // The body may have scrolled since the touch began; a drag only takes it from the top.
        const next = intent(t.clientX - x0, t.clientY - y0, canStart && (onHandle || el.scrollTop <= 0));
        if (next === "wait") {
          // A drag from the header mustn't start the body scrolling under it before it's known to be a drag.
          if (onHandle && e.cancelable) e.preventDefault();
          return;
        }
        if (next === "no") {
          state = "idle";
          return;
        }
        state = "drag";
        // From here the finger's travel is the panel's, measured from where the drag began.
        y0 = t.clientY;
        root.dataset.dragging = "true";
        el.classList.add("dragging");
      }
      if (e.cancelable) e.preventDefault();
      dy = Math.max(0, t.clientY - y0);
      samples.push({ t: e.timeStamp, y: t.clientY });
      while (samples.length > 2 && e.timeStamp - samples[0]!.t > 100) samples.shift();
      place(dy, false);
    };
    const onEnd = (e: TouchEvent) => {
      if (state !== "drag") {
        if (state === "wait") state = "idle";
        return;
      }
      const first = samples[0]!;
      const last = samples[samples.length - 1]!;
      // A finger that stopped before it lifted isn't flicking.
      const velocity = last.t > first.t && e.timeStamp - last.t < 100 ? (last.y - first.y) / (last.t - first.t) : 0;
      if (dismisses(dy, velocity, window.innerHeight)) {
        state = "leaving";
        el.style.pointerEvents = "none";
        // The page comes the rest of the way forward on its own transition.
        root.removeAttribute("data-dragging");
        if (still.matches) {
          dismiss.current();
          return;
        }
        place(window.innerHeight, true);
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          el.removeEventListener("transitionend", onEnded);
          dismiss.current();
        };
        const onEnded = (e: TransitionEvent) => {
          if (e.target === el) finish();
        };
        el.addEventListener("transitionend", onEnded);
        setTimeout(finish, 300);
      } else {
        state = "idle";
        settle();
        place(0, true);
      }
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
      settle();
      root.style.removeProperty("--dismiss");
    };
  }, [enabled, panel, media, handle]);
}
