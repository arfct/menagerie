import { useEffect } from "react";
import type { ArtifactFeedback } from "../lib/feedback/feedback.js";

// The feedback sheet (#253): a screenshot of the page, markup, and a
// message, filed as an issue in arfct/menagerie through the feedback relay.
// Mounted only for viewers the session says may see it.

let sheet: ArtifactFeedback | null = null;

export function openFeedback(): void {
  void sheet?.open();
}

/** Option-Shift-F on a Mac, Alt-Shift-F elsewhere; matched by key position, since Option changes the character. */
export function isFeedbackShortcut(e: Pick<KeyboardEvent, "altKey" | "shiftKey" | "metaKey" | "ctrlKey" | "code">): boolean {
  return e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && e.code === "KeyF";
}

export function Feedback({ relay }: { relay: string }) {
  useEffect(() => {
    let cancelled = false;
    // The module defines a custom element, so it loads in the browser only.
    void import("../lib/feedback/feedback.js").then(() => {
      if (cancelled) return;
      const el = document.createElement("artifact-feedback");
      el.setAttribute("product", "menagerie");
      el.setAttribute("relay", relay);
      el.meta = () => ({ build: __BUILD_SHA__ });
      document.body.appendChild(el);
      sheet = el;
    });
    const onKey = (e: KeyboardEvent) => {
      if (!isFeedbackShortcut(e)) return;
      e.preventDefault();
      openFeedback();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelled = true;
      document.removeEventListener("keydown", onKey);
      sheet?.remove();
      sheet = null;
    };
  }, [relay]);
  return null;
}
