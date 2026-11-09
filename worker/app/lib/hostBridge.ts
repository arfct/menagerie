import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { afterWrite } from "./queries";

// The bridge to a host (plans/16, plans/41): a native share sheet (iOS,
// Android) or a browser extension's popup or side panel, which frames the
// page. Host to page: window.menagerie.receive(payload), called as script or
// sent by message from the extension's window. Page to host: send(message)
// through whichever channel the host provides. Shared by /share and /panel.

/** Version 1 of what a host sends. */
export interface HostPayload {
  version?: number;
  token?: string;
  url?: string;
  title?: string;
  /** The page's description, when the host read the page itself. */
  description?: string;
  text?: string;
  jsonld?: string[];
  og?: Record<string, string>;
  images?: { name: string; media_type: string; base64: string }[];
  files?: { name: string; media_type: string; text: string }[];
  /** What the host can do beyond version 1: "browse" shows a page from the sheet (plans/41). */
  capabilities?: string[];
}

interface Bridge {
  payload: HostPayload | null;
  listeners: ((p: HostPayload) => void)[];
  receive(p: HostPayload): void;
  send(m: Record<string, unknown>): void;
}

declare global {
  interface Window {
    menagerie?: Bridge;
    webkit?: { messageHandlers?: { menagerie?: { postMessage(m: unknown): void } } };
    MenagerieHost?: { post(json: string): void };
  }
}

/** The Chrome extension's id, as worker/src/oauth/firstparty.ts pins it (APP_IDS.chromeExtension). */
const EXTENSION_ID = "pkhcmlkoapoebkkppeiidhnbbhdjdffl";

/**
 * The bridge, as an inline script that runs before React mounts, so a host
 * may call receive() at any moment. A browser extension frames the page and
 * hands it payloads by message: only from its own parent window, and only
 * from the origins the pages' frame-ancestors let frame them. That is the
 * Menagerie extension's exactly in Chrome, but any Safari web extension's,
 * since Safari's ids are per install (plans/41 states the trade-off).
 */
export const BRIDGE_SCRIPT = `window.menagerie = window.menagerie || {
  payload: null, listeners: [],
  receive: function (p) { this.payload = p; this.listeners.slice().forEach(function (l) { l(p); }); },
  send: function (m) {
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.menagerie) return window.webkit.messageHandlers.menagerie.postMessage(m);
    if (window.MenagerieHost) return window.MenagerieHost.post(JSON.stringify(m));
    if (window.parent !== window) window.parent.postMessage({ menagerie: m }, "*");
  }
};
window.addEventListener("message", function (e) {
  if (window.parent === window || e.source !== window.parent) return;
  if (e.origin !== "chrome-extension://${EXTENSION_ID}" && e.origin.indexOf("safari-web-extension://") !== 0) return;
  var host = e.data && e.data.menagerieHost;
  if (host && host.payload) window.menagerie.receive(host.payload);
});`;

/** Sends a message to the host, when there is one. */
export const sendToHost = (m: Record<string, unknown>): void => window.menagerie?.send(m);

/**
 * The host's latest payload, and ready sent once listening. `page` tells the
 * host which page it is talking to: the share sheet saves what it is handed,
 * so a host sends it only the payload meant for it, and keeps tab updates for
 * the panel (plans/41).
 */
export function useHostPayload(page: "share" | "panel"): HostPayload | null {
  // A payload the host sent before React mounted is already on the bridge.
  const [payload, setPayload] = useState<HostPayload | null>(() => (typeof window !== "undefined" ? (window.menagerie?.payload ?? null) : null));
  useEffect(() => {
    const bridge = window.menagerie;
    if (!bridge) return;
    const on = (p: HostPayload) => setPayload(p);
    bridge.listeners.push(on);
    bridge.send({ type: "ready", version: 1, page });
    return () => {
      bridge.listeners = bridge.listeners.filter((l) => l !== on);
    };
  }, [page]);
  return payload;
}

/** No session yet: the host's token becomes one (plans/16, Session from a token). True when that failed. */
export function useHostSession(signedIn: boolean, token: string | undefined): boolean {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const exchanging = useRef(false);
  useEffect(() => {
    if (signedIn || !token || exchanging.current) return;
    exchanging.current = true;
    fetch("/api/auth/session", { method: "POST", credentials: "same-origin", headers: { authorization: `Bearer ${token}` } })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        void afterWrite(queryClient, router, "all");
      })
      .catch(() => setFailed(true));
  }, [signedIn, token, queryClient, router]);
  return failed;
}
