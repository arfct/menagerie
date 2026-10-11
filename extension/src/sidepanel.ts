import { linkTitle, mediaLabel } from "./candidates";
import { api } from "./client";
import { panelCollections } from "./collections";
import { collectionUrl, entityUrl, ORIGIN } from "./config";
import { busy, el, external, wordmark } from "./dom";
import { errorText, signIn as requestSignIn, signOut as requestSignOut } from "./flow";
import { step, startFollowing, type FollowEvent, type FollowState } from "./follow";
import { SignedOut } from "./http";
import { platform } from "./platform";
import type { Tab } from "./platform/types";
import { tokenStore, TOKENS_KEY } from "./tokens";
import { payloadFor } from "./share";
import { sheetFrame } from "./sheet";
import type { CollectionSummary, CollectionWithItems, ItemEntity, PageData } from "./types";

// The Chrome side panel: the person's collections, one opened in place, and
// the tab that is active in this window, with Save, which opens the same
// share sheet as the popup and the phone (plans/41). Plain DOM, as the popup.

type AddState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "sheet"; frame: HTMLIFrameElement; dispose(): void }
  | { kind: "error"; message: string; retry?: () => void };

type ListState =
  | { kind: "loading" }
  | { kind: "list" }
  | { kind: "open"; summary: CollectionSummary; collection?: CollectionWithItems }
  | { kind: "error"; message: string };

const app = document.getElementById("app")!;
const addSection = el("section", { ariaLabel: "Add this tab" });
const listSection = el("section", { ariaLabel: "Your collections" });

let mode: "loading" | "signedOut" | "signingIn" | "signedIn" = "loading";
let follow: FollowState | null = null;
let add: AddState = { kind: "idle" };
/** Bumped when the add starts over, so a sheet opening for the page before is dropped. */
let addRun = 0;
let list: ListState = { kind: "loading" };
let collections: CollectionSummary[] = [];
/** Object URLs for preview images, by entity id; the previews need the token, so they load through fetch. */
const thumbs = new Map<string, Promise<string>>();

// ---------------------------------------------------------------- views

function render(): void {
  if (mode === "loading") return app.replaceChildren(busy("Loading…"));
  if (mode !== "signedIn") return app.replaceChildren(signedOutView());
  renderAdd();
  renderList();
  app.replaceChildren(head(), addSection, listSection, footer());
}

/** The name at the top, as the website's band has it. */
const head = (): HTMLElement => el("header", { class: "panel-head" }, wordmark());

function signedOutView(): HTMLElement {
  return el(
    "div",
    { class: "stack" },
    head(),
    el("p", { class: "muted" }, mode === "signingIn" ? "Finish signing in in the window that opened." : "Sign in to see your collections and save pages, links, and selections to Menagerie."),
    el("div", { class: "actions" }, el("button", { class: "primary", onclick: () => void signIn() }, "Sign in")),
  );
}

function footer(): HTMLElement {
  return el("footer", {}, external(ORIGIN, "Open Menagerie"), el("button", { class: "link", onclick: () => void platform.runtime.openOptions() }, "Settings"), el("button", { class: "link", onclick: () => void signOut() }, "Sign out"));
}

const tab = (): Tab | null => follow?.tab ?? null;
const isWebPage = (t: Tab | null): t is Tab & { id: number; url: string } => t?.id !== undefined && !!t.url && /^https?:/.test(t.url);

/**
 * Whether the panel may read the tab in front of it. The tab the person
 * opened the panel from is readable through activeTab; any other needs the
 * optional tabs permission, asked for only when the panel is looking at one.
 */
const unreadable = (t: Tab | null): boolean => t !== null && t.id !== undefined && t.url === undefined;

async function allowTabs(): Promise<void> {
  if (!(await platform.permissions.request("tabs"))) return;
  const windowId = follow?.windowId;
  const t = windowId === undefined ? undefined : await platform.tabs.activeIn(windowId);
  if (t) dispatch({ type: "activated", tab: t });
  renderAdd();
}

function renderAdd(): void {
  const t = tab();
  const children: HTMLElement[] = [el("h3", {}, "This tab")];
  if (unreadable(t)) {
    children.push(
      el("p", { class: "muted" }, "Menagerie can see the tab you opened it from. To follow the tabs you switch to, let it read them."),
      el("button", { class: "primary", onclick: () => void allowTabs() }, "Allow reading tabs"),
    );
  } else if (!isWebPage(t)) {
    children.push(el("p", { class: "muted" }, "Open a web page to add it."));
  } else {
    children.push(el("div", { class: "card" }, el("span", { class: "title", title: t.title ?? "" }, t.title || linkTitle(t.url)), el("span", { class: "meta" }, new URL(t.url).host)));
    children.push(addBody(t));
  }
  addSection.replaceChildren(...children);
}

function addBody(t: Tab & { id: number; url: string }): HTMLElement {
  switch (add.kind) {
    case "idle":
      return el("div", { class: "actions" }, el("button", { class: "primary", onclick: () => void openSheet(t) }, "Save"));
    case "loading":
      return busy("Looking at the page…");
    case "sheet":
      return add.frame;
    case "error":
      return el(
        "div",
        { class: "list" },
        el("p", {}, add.message),
        el("div", { class: "actions" }, ...(add.retry ? [el("button", { onclick: add.retry }, "Try again")] : []), el("button", { class: "link", onclick: () => setAdd({ kind: "idle" }) }, "Cancel")),
      );
  }
}

function renderList(): void {
  switch (list.kind) {
    case "loading":
      return listSection.replaceChildren(el("h3", {}, "Collections"), busy("Loading…"));
    case "error":
      return listSection.replaceChildren(
        el("h3", {}, "Collections"),
        el("p", {}, list.message),
        el("div", { class: "actions" }, el("button", { onclick: () => void loadCollections() }, "Try again")),
      );
    case "list":
      return listSection.replaceChildren(
        el("h3", {}, "Collections"),
        el(
          "ul",
          { class: "list" },
          ...collections.map((c) =>
            el("li", {}, el("button", { onclick: () => void openCollection(c) }, el("span", { class: "title" }, c.title), el("span", { class: "meta" }, countLabel(c.item_count)))),
          ),
        ),
      );
    case "open": {
      const { summary, collection } = list;
      const bar = el(
        "div",
        { class: "bar" },
        el("button", { class: "link", onclick: () => showList(), ariaLabel: "Back to collections" }, "‹ Back"),
        el("h2", { title: summary.title }, summary.title),
        external(collectionUrl(summary), "Open in Menagerie"),
      );
      if (!collection) return listSection.replaceChildren(bar, busy("Loading…"));
      const items = collection.items.length
        ? el("ul", { class: "list" }, ...collection.items.map((i) => el("li", {}, itemRow(i.entity))))
        : el("p", { class: "muted" }, "Nothing here yet.");
      const more = collection.next ? [el("p", { class: "muted" }, external(collectionUrl(summary), `See all ${collection.item_count} on Menagerie`))] : [];
      return listSection.replaceChildren(bar, items, ...more);
    }
  }
}

const countLabel = (n: number): string => (n === 1 ? "1 item" : `${n} items`);

function itemRow(e: ItemEntity): HTMLElement {
  return el(
    "a",
    { class: "row", href: entityUrl(e.id), target: "_blank", rel: "noopener" },
    thumb(e),
    // The type over the name, as the website's rows set them.
    el("span", {}, el("span", { class: "type-label" }, mediaLabel(e.media_type, e.subtype)), el("span", { class: "title", title: e.title ?? "" }, e.title || "Untitled")),
  );
}

function thumb(e: ItemEntity): HTMLElement {
  const box = el("span", { class: "thumb", ariaHidden: "true" });
  const url = e.preview_url;
  if (!url) return box;
  let src = thumbs.get(e.id);
  if (!src) {
    src = api.preview(url).then((blob) => URL.createObjectURL(blob));
    thumbs.set(e.id, src);
    src.catch(() => thumbs.delete(e.id));
  }
  src.then((s) => box.append(el("img", { src: s, alt: "", loading: "lazy" }))).catch(() => undefined);
  return box;
}

function clearThumbs(): void {
  for (const src of thumbs.values()) src.then((s) => URL.revokeObjectURL(s)).catch(() => undefined);
  thumbs.clear();
}

// ---------------------------------------------------------------- the add

function setAdd(next: AddState): void {
  add = next;
  if (mode === "signedIn") renderAdd();
}

function fail(e: unknown, retry?: () => void): void {
  if (e instanceof SignedOut) return void boot();
  setAdd({ kind: "error", message: errorText(e), retry });
}

/** The share sheet for this tab: the page as the content script reads it, with a fresh token, framed in place of the Save button. */
async function openSheet(t: Tab & { id: number; url: string }): Promise<void> {
  const run = ++addRun;
  setAdd({ kind: "loading" });
  try {
    const page = await platform.runtime.sendMessage<PageData>({ type: "collect", tabId: t.id }).catch(() => undefined);
    const payload = payloadFor({ kind: "page", url: t.url, tabId: t.id }, page, await api.accessToken());
    if (run !== addRun) return;
    const sheet = sheetFrame(payload, {
      close: () => closeSheet(true),
      openTab: (url) => void platform.tabs.create(url),
      signIn: () => void signIn(),
      error: (message) => fail(new Error(message)),
    }, 600);
    setAdd({ kind: "sheet", ...sheet });
  } catch (e) {
    if (run === addRun) fail(e, () => void openSheet(t));
  }
}

/** Back to Save; after a finished sheet the collections are read again, since the save changed them. */
function closeSheet(finished: boolean): void {
  if (add.kind === "sheet") add.dispose();
  setAdd({ kind: "idle" });
  if (finished) void refreshAfterSave();
}

/** The tab moved on: a different page starts the add over; a new title only redraws. */
function dispatch(e: FollowEvent): void {
  if (!follow) return;
  const { state, change } = step(follow, e);
  follow = state;
  if (change === "page") {
    // A different page: the sheet open for the last one is done with.
    addRun++;
    if (add.kind === "sheet") add.dispose();
    add = { kind: "idle" };
  }
  if (change && mode === "signedIn") renderAdd();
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
  if (mode === "signedIn") renderAdd();
}

// ---------------------------------------------------------------- collections

function showList(): void {
  list = { kind: "list" };
  renderList();
}

async function loadCollections(): Promise<void> {
  if (list.kind !== "open") list = { kind: "loading" };
  renderList();
  try {
    const [saved, mine] = await Promise.all([api.saved(), api.mine()]);
    collections = panelCollections(saved, mine);
    if (list.kind !== "open") list = { kind: "list" };
    render();
  } catch (e) {
    if (e instanceof SignedOut) return void boot();
    list = { kind: "error", message: errorText(e) };
    renderList();
  }
}

async function openCollection(summary: CollectionSummary): Promise<void> {
  list = { kind: "open", summary };
  renderList();
  try {
    const collection = await api.collection(summary.id);
    // The person may have gone back, or opened another, meanwhile.
    if (list.kind !== "open" || list.summary.id !== summary.id) return;
    list = { kind: "open", summary, collection };
    renderList();
  } catch (e) {
    if (e instanceof SignedOut) return void boot();
    if (list.kind === "open" && list.summary.id === summary.id) {
      list = { kind: "error", message: errorText(e) };
      renderList();
    }
  }
}

/** A save changes counts and order, and the open collection's items. */
async function refreshAfterSave(): Promise<void> {
  await loadCollections();
  if (list.kind === "open") {
    const id = list.summary.id;
    await openCollection(collections.find((c) => c.id === id) ?? list.summary);
  }
}

// ---------------------------------------------------------------- sign-in

async function boot(): Promise<void> {
  const signedIn = !!(await tokenStore.get());
  if (!signedIn) {
    if (mode !== "signingIn") mode = "signedOut";
    collections = [];
    clearThumbs();
    return render();
  }
  if (mode === "signedIn") return;
  mode = "signedIn";
  add = { kind: "idle" };
  list = { kind: "loading" };
  render();
  await loadCollections();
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
