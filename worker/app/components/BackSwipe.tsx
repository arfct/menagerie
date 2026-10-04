import { useEffect } from "react";
import { useNavigate } from "react-router";

// A swipe from the left edge zooms out one level (plans/09, Navigation). The
// page tracks the finger, then completes or cancels. It arms only from the
// page's own surface: a touch that lands on a renderer frame is left to the
// frame, so a map keeps its pan.
export function BackSwipe({ enabled, targetSelector = "#app-main" }: { enabled: boolean; targetSelector?: string }) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!enabled) return;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    let dx = 0;
    const target = () => document.querySelector<HTMLElement>(targetSelector);
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || t.clientX > 24) return;
      if ((e.target as HTMLElement | null)?.closest("iframe")) return;
      startX = t.clientX;
      startY = t.clientY;
      tracking = true;
      dx = 0;
      target()?.classList.add("swiping");
    };
    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      const t = e.touches[0];
      if (!t) return;
      dx = Math.max(0, t.clientX - startX);
      const dy = Math.abs(t.clientY - startY);
      if (dy > 40 && dx < 40) {
        tracking = false;
        reset();
        return;
      }
      const el = target();
      if (el) {
        const p = Math.min(1, dx / window.innerWidth);
        el.style.transform = `translateX(${dx * 0.6}px) scale(${1 - p * 0.06})`;
        el.style.opacity = String(1 - p * 0.3);
        el.style.transformOrigin = "left center";
      }
    };
    const reset = () => {
      const el = target();
      if (el) {
        el.classList.remove("swiping");
        el.style.transition = "transform 200ms cubic-bezier(0.2,0,0,1), opacity 200ms";
        el.style.transform = "";
        el.style.opacity = "";
        setTimeout(() => { if (el) el.style.transition = ""; }, 220);
      }
    };
    const onEnd = () => {
      if (!tracking) return;
      tracking = false;
      const commit = dx > 96;
      reset();
      if (commit) navigate(-1);
    };
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: true });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", onEnd);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onEnd);
    };
  }, [enabled, navigate, targetSelector]);
  return null;
}
