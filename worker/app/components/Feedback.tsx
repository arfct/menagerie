import { useEffect } from "react";
import type { ArtifactFeedback } from "../lib/feedback/feedback.js";
import { holdScroll } from "../lib/scrollLock";

// The feedback sheet (#253): a screenshot of the page, markup, and a
// message, filed as an issue in arfct/menagerie through the feedback relay.
// Mounted only for viewers the session says may see it.

let sheet: ArtifactFeedback | null = null;

export function openFeedback(): void {
  void sheet?.open();
}

/** A key code to the character the active layout puts on it (navigator.keyboard.getLayoutMap). */
export type KeyLayout = Pick<Map<string, string>, "get">;

let layout: KeyLayout | null = null;

// Chromium only; Safari and Firefox have no layout map, and the shortcut falls back to the key's position there.
async function loadLayout(): Promise<void> {
  const keyboard = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<KeyLayout> } }).keyboard;
  layout = (await keyboard?.getLayoutMap?.().catch(() => null)) ?? null;
}

/**
 * Option-Shift-F on a Mac, Alt-Shift-F elsewhere, on the key labelled F in
 * whatever layout is active (arfct/ops primer/shortcuts.md). Option changes
 * event.key (Option-Shift-F is "Ï"), so the letter comes from the layout map,
 * and from the US QWERTY position where there's no map. Ctrl is excluded so
 * AltGr typing on Windows, reported as Ctrl+Alt, never matches.
 */
export function isFeedbackShortcut(e: Pick<KeyboardEvent, "altKey" | "shiftKey" | "metaKey" | "ctrlKey" | "code">, keys: KeyLayout | null = layout): boolean {
  if (!e.altKey || !e.shiftKey || e.metaKey || e.ctrlKey) return false;
  const letter = keys ? keys.get(e.code) : e.code === "KeyF" ? "f" : undefined;
  return letter?.toLowerCase() === "f";
}

export function Feedback({ relay }: { relay: string }) {
  useEffect(() => {
    let cancelled = false;
    let release: (() => void) | null = null;
    let watch: MutationObserver | null = null;
    // The module defines a custom element, so it loads in the browser only.
    void import("../lib/feedback/feedback.js").then(() => {
      if (cancelled) return;
      const el = document.createElement("artifact-feedback");
      el.setAttribute("product", "menagerie");
      el.setAttribute("relay", relay);
      el.meta = () => ({ build: __BUILD_SHA__ });
      document.body.appendChild(el);
      sheet = el;
      // The page holds still while the sheet is open (#270). The sheet is a
      // native <dialog> in the element's open shadow root, and it also reopens
      // by itself with a saved draft, so its open attribute is the signal.
      const dialog = el.shadowRoot?.querySelector("dialog");
      if (!dialog) return;
      const sync = () => {
        if (dialog.open && !release) release = holdScroll();
        else if (!dialog.open && release) {
          release();
          release = null;
        }
      };
      watch = new MutationObserver(sync);
      watch.observe(dialog, { attributes: true, attributeFilter: ["open"] });
      sync();
    });
    // Loaded ahead of the key press, so the handler can stop Option's character from being typed; reloaded on focus in case the layout changed.
    void loadLayout();
    window.addEventListener("focus", loadLayout);
    const onKey = (e: KeyboardEvent) => {
      if (!isFeedbackShortcut(e)) return;
      e.preventDefault();
      openFeedback();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelled = true;
      watch?.disconnect();
      release?.();
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("focus", loadLayout);
      sheet?.remove();
      sheet = null;
    };
  }, [relay]);
  return null;
}
