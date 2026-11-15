import { api } from "./client";
import { ORIGIN } from "./config";
import { busy, el, wordmark } from "./dom";
import { errorText, signIn as requestSignIn, signOut as requestSignOut } from "./flow";
import { step, startFollowing, type FollowEvent, type FollowState } from "./follow";
import { SignedOut } from "./http";
import { platform } from "./platform";
import type { Tab } from "./platform/types";
import { deliverable, pageMessage, payloadFor, type SharePayload } from "./share";
import { tokenStore, TOKENS_KEY } from "./tokens";
import type { PageData } from "./types";

// The Chrome side panel is the website (plans/41): a bar with the name, and
// the site's /panel page in a frame, kept told which tab is in front. Save on
// that page asks for the share sheet, which this shows in the same frame for
// that tab; Done comes back. A collection opens the site's own page in the
// frame, and the name in the bar goes back to /panel. What stays here: sign-in,
// the tabs permission, and following the tabs.

const app = document.getElementById("app")!;

let mode: "loading" | "signedOut" | "signingIn" | "signedIn" = "loading";
let follow: FollowState | null = null;
let frame: HTMLIFrameElement | null = null;
/** Which page the frame says it is showing: tab updates go only to the panel, never to the share sheet, which saves what it is handed. */
let showing: "panel" | "share" | null = null;
/** The payload the share sheet gets when it says it is ready. */
let sharing: SharePayload | null = null;
const notice = el("p", { class: "panel-notice muted" });

const tab = (): Tab | null => follow?.tab ?? null;
const isWebPage = (t: Tab | null): t is Tab & { id: number; url: string } => t?.id !== undefined && !!t.url && /^https?:/.test(t.url);
/**
 * Whether the panel may read the tab in front of it. The tab the person
 * opened the panel from is readable through activeTab; any other needs the
 * optional tabs permission, asked for only when the panel is looking at one.
 */
const unreadable = (t: Tab | null): boolean => t !== null && t.id !== undefined && t.url === undefined;

// ---------------------------------------------------------------- views

function render(): void {
  if (mode === "loading") return app.replaceChildren(busy("Loading…"));
  if (mode !== "signedIn") return app.replaceChildren(signedOutView());
  frame = el("iframe", { className: "panel-frame", src: `${ORIGIN}/panel`, title: "Menagerie" });
  showing = null;
  app.replaceChildren(bar(), permissionView(), notice, frame);
}

/** The name, which brings the frame back to /panel, and the settings. */
function bar(): HTMLElement {
  return el(
    "header",
    { class: "panel-bar" },
    el("button", { class: "home", ariaLabel: "Menagerie: back to the panel", onclick: () => home() }, wordmark()),
    el("button", { class: "link", onclick: () => void platform.runtime.openOptions() }, "Settings"),
    el("button", { class: "link", onclick: () => void signOut() }, "Sign out"),
  );
}

/** Asked for here, not in the frame: the permission prompt needs a click in the extension's own page. */
function permissionView(): HTMLElement {
  const box = el("div", { class: "panel-permission" });
  if (unreadable(tab())) {
    box.append(
      el("p", { class: "muted" }, "Menagerie can see the tab you opened it from. To follow the tabs you switch to, let it read them."),
      el("button", { class: "primary", onclick: () => void allowTabs() }, "Allow reading tabs"),
    );
  }
  return box;
}

function signedOutView(): HTMLElement {
  return el(
    "div",
    { class: "stack signed-out" },
    wordmark(),
    el("p", { class: "muted" }, mode === "signingIn" ? "Finish signing in in the window that opened." : "Sign in to see your collections and save pages, links, and selections to Menagerie."),
    el("div", { class: "actions" }, el("button", { class: "primary", onclick: () => void signIn() }, "Sign in")),
  );
}

function refreshPermission(): void {
  const old = app.querySelector(".panel-permission");
  if (old) old.replaceWith(permissionView());
}

// ---------------------------------------------------------------- the frame

function post(payload: SharePayload): void {
  frame?.contentWindow?.postMessage({ menagerieHost: { payload } }, ORIGIN);
}

function home(): void {
  if (!frame) return;
  sharing = null;
  showing = null;
  notice.textContent = "";
  frame.src = `${ORIGIN}/panel`;
}

/** The tab in front, for the panel's card: its address and title, with a fresh token for the frame's session. */
async function tellTab(): Promise<void> {
  if (showing !== "panel") return;
  const t = tab();
  try {
    const token = await api.accessToken();
    post({ version: 1, token, capabilities: ["browse"], ...(isWebPage(t) ? { url: t.url, title: t.title || undefined } : {}) });
  } catch (e) {
    if (e instanceof SignedOut) void boot();
  }
}

/** The share sheet for the tab in front: the page as the content script reads it, then the frame goes to /share. */
async function share(): Promise<void> {
  const t = tab();
  if (!frame || !isWebPage(t)) return;
  try {
    const page = await platform.runtime.sendMessage<PageData>({ type: "collect", tabId: t.id }).catch(() => undefined);
    sharing = payloadFor({ kind: "page", url: t.url, tabId: t.id }, page, await api.accessToken());
    showing = null;
    frame.src = `${ORIGIN}/share`;
  } catch (e) {
    if (e instanceof SignedOut) return void boot();
    notice.textContent = errorText(e);
  }
}

// The frame's messages, from the site's origin and the frame's own window only.
window.addEventListener("message", (e) => {
  if (e.origin !== ORIGIN || !frame || e.source !== frame.contentWindow) return;
  const m = pageMessage(e.data);
  if (!m) return;
  switch (m.type) {
    case "ready":
      showing = m.page;
      if (m.page === "panel") void tellTab();
      else if (sharing) void deliverable(sharing, () => api.accessToken()).then((fresh) => (fresh ? post(fresh) : void boot()), (e: unknown) => (notice.textContent = errorText(e)));
      return;
    case "save":
      void share();
      return;
    case "done":
    case "cancel":
      home();
      return;
    case "open":
    case "browse":
      void platform.tabs.create(m.url);
      return;
    case "signin":
      void signIn();
      return;
    case "error":
      notice.textContent = m.message ?? "Menagerie could not save that.";
  }
});

// ---------------------------------------------------------------- tabs

async function allowTabs(): Promise<void> {
  if (!(await platform.permissions.request("tabs"))) return;
  const windowId = follow?.windowId;
  const t = windowId === undefined ? undefined : await platform.tabs.activeIn(windowId);
  if (t) dispatch({ type: "activated", tab: t });
}

/** The tab moved on: the panel's card follows it, page or title; the share sheet, if showing, keeps the tab it was opened for. */
function dispatch(e: FollowEvent): void {
  if (!follow) return;
  const { state, change } = step(follow, e);
  follow = state;
  if (!change || mode !== "signedIn") return;
  refreshPermission();
  void tellTab();
}

async function startFollowingTabs(): Promise<void> {
  const windowId = await platform.windows.current();
  if (windowId === undefined) return;
  follow = startFollowing(windowId, (await platform.tabs.activeIn(windowId)) ?? null);
  platform.tabs.onActivated((tabId, wid) => {
    if (wid !== windowId) return;
    void platform.tabs.get(tabId).then((t) => t && dispatch({ type: "activated", tab: t }));
  });
  platform.tabs.onUpdated((t) => dispatch({ type: "updated", tab: t }));
  if (mode === "signedIn") {
    refreshPermission();
    void tellTab();
  }
}

// ---------------------------------------------------------------- sign-in

async function boot(): Promise<void> {
  const signedIn = !!(await tokenStore.get());
  if (!signedIn) {
    if (mode !== "signingIn") mode = "signedOut";
    frame = null;
    return render();
  }
  if (mode === "signedIn") return;
  mode = "signedIn";
  render();
}

async function signIn(): Promise<void> {
  mode = "signingIn";
  render();
  try {
    await requestSignIn();
  } catch (e) {
    mode = "signedOut";
    render();
    app.prepend(el("p", {}, errorText(e)));
    return;
  }
  await boot();
}

async function signOut(): Promise<void> {
  mode = "loading";
  render();
  await requestSignOut();
  mode = "signedOut";
  await boot();
}

// Sign-in and sign-out from the popup or the worker reach the panel through storage.
platform.local.watch(TOKENS_KEY, () => {
  void tokenStore.get().then((t) => {
    if (!!t !== (mode === "signedIn")) {
      if (!t) mode = "signedOut";
      void boot();
    }
  });
});

void startFollowingTabs();
void boot();
