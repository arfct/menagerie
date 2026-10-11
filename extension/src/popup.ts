import { api } from "./client";
import { ORIGIN } from "./config";
import { busy, el, external } from "./dom";
import { errorText, signIn as requestSignIn, signOut as requestSignOut } from "./flow";
import { SignedOut } from "./http";
import { platform } from "./platform";
import { pageMessage, payloadFor, type SharePayload } from "./share";
import { tokenStore } from "./tokens";
import type { PageData, SaveRequest } from "./types";

// The toolbar popup is the share sheet (plans/41): the website's /share page
// in a frame, handed the page the person is looking at over the same bridge
// the iOS share sheet uses (plans/16), so the extension shows the same sheet
// as the phone. The popup only signs in, reads the page, and relays the
// page's messages: done and cancel close it, open and browse open a tab.

type State =
  | { kind: "loading" }
  | { kind: "signedOut"; started?: boolean }
  | { kind: "sheet"; payload: SharePayload }
  | { kind: "error"; message: string; retry?: () => void };

const app = document.getElementById("app")!;
let frame: HTMLIFrameElement | null = null;
let payload: SharePayload | null = null;

// Known before any click: opening the side panel has to happen inside the click's user gesture.
let windowId: number | undefined;
if (platform.sidePanel) void platform.windows.current().then((id) => (windowId = id));

function set(next: State): void {
  document.body.classList.toggle("sheet", next.kind === "sheet");
  app.replaceChildren(view(next));
}

function openSidePanel(): void {
  if (!platform.sidePanel || windowId === undefined) return;
  platform.sidePanel.open(windowId).then(
    () => window.close(),
    (e: unknown) => set({ kind: "error", message: errorText(e) }),
  );
}

function footer(): HTMLElement {
  const panel = platform.sidePanel ? [el("button", { class: "link", onclick: openSidePanel }, "Open side panel")] : [];
  return el("footer", {}, external(ORIGIN, "Open Menagerie"), ...panel, el("button", { class: "link", onclick: () => void signOut() }, "Sign out"));
}

function view(s: State): HTMLElement {
  switch (s.kind) {
    case "loading":
      return busy("Loading…");
    case "signedOut":
      return el(
        "div",
        {},
        el("p", { class: "muted" }, s.started ? "Finish signing in in the window that opened, then open this again." : "Sign in to save pages, links, and selections to Menagerie."),
        el("div", { class: "actions" }, el("button", { class: "primary", onclick: () => void signIn() }, "Sign in")),
      );
    case "sheet": {
      // The share page, framed; it may be framed only by the Menagerie extensions (its frame-ancestors).
      frame = el("iframe", { class: "share-frame", src: `${ORIGIN}/share`, title: "Save to Menagerie", allow: "clipboard-read; clipboard-write" }) as HTMLIFrameElement;
      return el("div", { class: "sheet-wrap" }, frame, footer());
    }
    case "error":
      return el("div", {}, el("p", {}, s.message), el("div", { class: "actions" }, ...(s.retry ? [el("button", { onclick: s.retry }, "Try again")] : [])), footer());
  }
}

// The framed page's messages, from its origin and its window only.
window.addEventListener("message", (e) => {
  if (e.origin !== ORIGIN || !frame || e.source !== frame.contentWindow) return;
  const m = pageMessage(e.data);
  if (!m) return;
  switch (m.type) {
    case "ready":
      // Sent on every ready: the page buffers, so a second delivery is harmless.
      if (payload) frame.contentWindow?.postMessage({ menagerieHost: { payload } }, ORIGIN);
      return;
    case "done":
    case "cancel":
      window.close();
      return;
    case "open":
    case "browse":
      void platform.tabs.create(m.url).then(() => window.close());
      return;
    case "signin":
      void signIn();
      return;
    case "error":
      set({ kind: "error", message: m.message ?? "Menagerie could not save that." });
  }
});

async function start(): Promise<void> {
  if (!(await tokenStore.get())) return set({ kind: "signedOut" });
  set({ kind: "loading" });
  try {
    const pending = await platform.runtime.sendMessage<SaveRequest | null>({ type: "takePending" }).catch(() => null);
    const request = pending ?? (await pageRequest());
    if (!request) return set({ kind: "error", message: "Open a web page to save it." });
    const page = request.kind === "page" ? await platform.runtime.sendMessage<PageData>({ type: "collect", tabId: request.tabId }).catch(() => undefined) : undefined;
    payload = payloadFor(request, page, await api.accessToken());
    set({ kind: "sheet", payload });
  } catch (e) {
    if (e instanceof SignedOut) return set({ kind: "signedOut" });
    set({ kind: "error", message: errorText(e), retry: () => void start() });
  }
}

async function pageRequest(): Promise<SaveRequest | null> {
  const tab = await platform.tabs.active();
  if (tab?.id === undefined) return null;
  return { kind: "page", url: tab.url ?? "", tabId: tab.id };
}

async function signIn(): Promise<void> {
  set({ kind: "signedOut", started: true });
  // In Chrome the popup closes when the sign-in window takes focus; the worker finishes without it.
  try {
    await requestSignIn();
    await start();
  } catch (e) {
    set({ kind: "error", message: errorText(e) });
  }
}

async function signOut(): Promise<void> {
  set({ kind: "loading" });
  await requestSignOut();
  set({ kind: "signedOut" });
}

void start();
