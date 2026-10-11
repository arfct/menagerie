import { api } from "./client";
import { APP_REDIRECT } from "./config";
import { SignedOut } from "./http";
import { authorizeUrl, codeChallenge, exchangeCode, randomToken, revokeToken } from "./oauth";
import { platform } from "./platform";
import type { MenuClick, MenuItem, Tab } from "./platform/types";
import { findCandidates } from "./save";
import { getSettings, SETTINGS_KEY, type Settings } from "./settings";
import { tokenStore } from "./tokens";
import type { PageData, SaveRequest, WorkerMessage } from "./types";

/** The right-click items, which the settings can turn off (plans/41). */
const SAVE_MENUS: readonly MenuItem[] = [
  { id: "page", title: "Save page to Menagerie", contexts: ["page"] },
  { id: "link", title: "Save link to Menagerie", contexts: ["link"] },
  { id: "selection", title: "Save selection to Menagerie", contexts: ["selection"] },
  { id: "image", title: "Save image to Menagerie", contexts: ["image"] },
];
/** On the toolbar button's own menu, always: the side panel (Chrome only, as Safari has none), and the share sheet when the button opens the panel. */
const actionMenus = (s: Settings): MenuItem[] => [
  ...(platform.sidePanel ? [{ id: "sidepanel", title: "Open side panel", contexts: ["action"] } satisfies MenuItem] : []),
  ...(s.toolbar === "panel" ? [{ id: "sheet", title: "Save this page", contexts: ["action"] } satisfies MenuItem] : []),
];

const POPUP = "popup.html";

/** The settings, in force: the right-click items, and what the toolbar button opens. */
async function applySettings(): Promise<void> {
  const s = await getSettings();
  await platform.contextMenus.reset([...(s.menus ? SAVE_MENUS : []), ...actionMenus(s)]);
  // The side panel opens from the button only when the button has no popup.
  await platform.action.setPopup(s.toolbar === "panel" ? "" : POPUP);
  await platform.sidePanel?.setOpenOnAction(s.toolbar === "panel").catch(() => undefined);
}

/** A context-menu request waiting for the popup to pick it up. */
const PENDING_KEY = "pending";
/** The tab-based sign-in's verifier and state; the worker may restart before the return. */
const OAUTH_KEY = "oauth_pending";

interface PendingOAuth {
  verifier: string;
  state: string;
  redirectUri: string;
}

platform.onInstalled(() => void applySettings());
platform.onStartup(() => void applySettings());
platform.local.watch(SETTINGS_KEY, () => void applySettings());

// The side panel's own shortcut (plans/41); straight away, while the key press still counts as a user gesture.
platform.commands?.onCommand((name, tab) => {
  if (name === "open-side-panel" && platform.sidePanel && tab?.windowId !== undefined) void platform.sidePanel.open(tab.windowId).catch(() => undefined);
});

platform.contextMenus.onClicked((click, tab) => {
  if (click.menuItemId === "sheet") {
    // The toolbar opens the panel, so this item is how the share sheet opens from the button.
    void openSheet();
    return;
  }
  if (click.menuItemId === "sidepanel") {
    // Straight away, while the click still counts as a user gesture.
    if (platform.sidePanel && tab?.windowId !== undefined) void platform.sidePanel.open(tab.windowId).catch(() => undefined);
    return;
  }
  const request = requestFor(click, tab);
  if (request) void handleMenu(request);
});

platform.runtime.onMessage((message, sender) => {
  const m = message as WorkerMessage;
  switch (m.type) {
    case "collect":
      return collect(m.tabId);
    case "signIn":
      return signIn();
    case "signOut":
      return signOut();
    case "takePending":
      return takePending();
    case "oauthReturn":
      return finishTabSignIn(m.code, m.state, sender.tabId);
    default:
      return undefined;
  }
});

/** The page data from a tab; pages the browser will not script still have a URL and title. */
async function collect(tabId?: number): Promise<PageData> {
  const tab = tabId === undefined ? await platform.tabs.active() : await platform.tabs.get(tabId);
  if (tab?.id === undefined) throw new Error("No active tab");
  try {
    await platform.tabs.inject(tab.id, "content.js");
    return await platform.tabs.sendMessage<PageData>(tab.id, { type: "collect" });
  } catch {
    if (!tab.url || !/^https?:/.test(tab.url)) throw new Error("Open a web page to save it");
    return { url: tab.url, title: tab.title ?? "", selection: "", jsonld: [], og: {} };
  }
}

async function signIn(): Promise<void> {
  const verifier = randomToken();
  const state = randomToken(16);
  const challenge = await codeChallenge(verifier);
  if (platform.identity) {
    const redirectUri = platform.identity.redirectUrl("oauth");
    const returned = await platform.identity.launchWebAuthFlow(authorizeUrl({ redirectUri, state, challenge }));
    const code = codeFrom(returned, state);
    await tokenStore.set(await exchangeCode({ code, verifier, redirectUri }));
    return;
  }
  // No identity API (Safari): sign in in a tab; the content script on /oauth/app reports the code.
  const pending: PendingOAuth = { verifier, state, redirectUri: APP_REDIRECT };
  await platform.local.set(OAUTH_KEY, pending);
  await platform.tabs.create(authorizeUrl({ redirectUri: APP_REDIRECT, state, challenge }));
}

function codeFrom(returnedUrl: string, expectedState: string): string {
  const q = new URL(returnedUrl).searchParams;
  const error = q.get("error");
  if (error) throw new Error(q.get("error_description") ?? error);
  const code = q.get("code");
  if (!code || q.get("state") !== expectedState) throw new Error("The sign-in response was not the one asked for");
  return code;
}

async function finishTabSignIn(code: string, state: string, tabId?: number): Promise<void> {
  const pending = await platform.local.get<PendingOAuth>(OAUTH_KEY);
  // Not ours, or already finished.
  if (!pending || pending.state !== state) return;
  await platform.local.remove(OAUTH_KEY);
  await tokenStore.set(await exchangeCode({ code, verifier: pending.verifier, redirectUri: pending.redirectUri }));
  if (tabId !== undefined) await platform.tabs.remove(tabId).catch(() => undefined);
}

async function signOut(): Promise<void> {
  const tokens = await tokenStore.get();
  await tokenStore.clear();
  // Best effort: the local copy is gone either way, and Settings on the site can revoke too.
  if (tokens) await revokeToken(tokens.refresh).catch(() => undefined);
}

function requestFor(click: MenuClick, tab?: Tab): SaveRequest | null {
  switch (click.menuItemId) {
    case "link":
      return click.linkUrl ? { kind: "link", url: click.linkUrl } : null;
    case "image":
      return click.srcUrl ? { kind: "image", url: click.srcUrl } : null;
    case "selection":
      return click.selectionText ? { kind: "selection", text: click.selectionText, url: click.pageUrl ?? tab?.url ?? "" } : null;
    case "page": {
      const url = click.pageUrl ?? tab?.url;
      return url ? { kind: "page", url, tabId: tab?.id } : null;
    }
    default:
      return null;
  }
}

/**
 * Opens the share sheet in the popup. When the toolbar button opens the side
 * panel it has no popup, so the popup is set for this one opening and taken
 * away again once it is showing.
 */
async function openSheet(): Promise<boolean> {
  const panel = (await getSettings()).toolbar === "panel";
  if (panel) await platform.action.setPopup(POPUP);
  const opened = await platform.action.openPopup();
  if (panel) await platform.action.setPopup("");
  return opened;
}

async function handleMenu(request: SaveRequest): Promise<void> {
  await platform.session.set(PENDING_KEY, request);
  if (await openSheet()) return;
  // No popup to show from here (Safari, older Chrome): save to Saved and say so on the badge.
  await platform.session.remove(PENDING_KEY);
  await headlessSave(request);
}

async function headlessSave(request: SaveRequest): Promise<void> {
  try {
    const page = request.kind === "page" ? await collect(request.tabId) : undefined;
    const [first] = await findCandidates(api, request, page);
    if (!first) throw new Error("Nothing matched");
    const saved = await api.saved();
    await api.addItems(saved.id, [first]);
    await flash("✓");
  } catch (e) {
    await flash(e instanceof SignedOut ? "!" : "✕");
  }
}

async function flash(text: string): Promise<void> {
  await platform.action.setBadge(text);
  setTimeout(() => void platform.action.setBadge(""), 3000);
}

async function takePending(): Promise<SaveRequest | null> {
  const request = await platform.session.get<SaveRequest>(PENDING_KEY);
  if (request) await platform.session.remove(PENDING_KEY);
  return request ?? null;
}
