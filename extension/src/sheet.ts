import { ORIGIN } from "./config";
import { el } from "./dom";
import { deliverable, pageMessage, type SharePayload } from "./share";

// The share sheet in a frame (plans/41), for the popup and the side panel
// alike: the website's /share page, handed its payload by message once it
// says it is ready, and its messages turned into the caller's handlers. Only
// the frame's own window, from the site's origin, is listened to.

export interface SheetHandlers {
  /** Done or cancel: the sheet is finished. */
  close(): void;
  /** Open in Menagerie, or the page itself: a URL to show in a tab. */
  openTab(url: string): void;
  signIn(): void;
  error(message: string): void;
}

/** `token` gives the extension's access token, renewed when near expiry; each delivery carries a fresh one (#224). */
export function sheetFrame(payload: SharePayload, token: () => Promise<string>, on: SheetHandlers, height = 560): { frame: HTMLIFrameElement; dispose(): void } {
  const frame = el("iframe", { className: "share-frame", src: `${ORIGIN}/share`, title: "Save to Menagerie", allow: "clipboard-read; clipboard-write" });
  frame.style.height = `${height}px`;
  const listen = (e: MessageEvent) => {
    if (e.origin !== ORIGIN || e.source !== frame.contentWindow) return;
    const m = pageMessage(e.data);
    if (!m) return;
    switch (m.type) {
      case "ready":
        // Sent on every ready: the page buffers, so a second delivery is harmless.
        void deliverable(payload, token).then(
          (fresh) => (fresh ? frame.contentWindow?.postMessage({ menagerieHost: { payload: fresh } }, ORIGIN) : on.signIn()),
          (e: unknown) => on.error(e instanceof Error ? e.message : "Menagerie could not save that."),
        );
        return;
      case "done":
      case "cancel":
        on.close();
        return;
      case "open":
      case "browse":
        on.openTab(m.url);
        return;
      case "signin":
        on.signIn();
        return;
      case "error":
        on.error(m.message ?? "Menagerie could not save that.");
    }
  };
  window.addEventListener("message", listen);
  return { frame, dispose: () => window.removeEventListener("message", listen) };
}
