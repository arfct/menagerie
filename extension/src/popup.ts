import { isClear } from "./candidates";
import { api } from "./client";
import { entityUrl, ORIGIN } from "./config";
import { busy, candidateCard, el, external } from "./dom";
import { candidatesFor, errorText, saveCandidate, signIn as requestSignIn, signOut as requestSignOut, type Saved } from "./flow";
import { SignedOut } from "./http";
import { platform } from "./platform";
import { tokenStore } from "./tokens";
import type { Candidate, Collection, SaveRequest } from "./types";

type State =
  | { kind: "loading" }
  | { kind: "signedOut"; started?: boolean }
  | { kind: "resolving" }
  | { kind: "pick"; candidates: Candidate[] }
  | { kind: "chooser"; saved: Saved; collections: Collection[] }
  | { kind: "saving" }
  | { kind: "saved"; saved: Saved }
  | { kind: "error"; message: string; retry?: () => void };

const app = document.getElementById("app")!;
let state: State = { kind: "loading" };

// Known before any click: opening the side panel has to happen inside the click's user gesture.
let windowId: number | undefined;
if (platform.sidePanel) void platform.windows.current().then((id) => (windowId = id));

function set(next: State): void {
  state = next;
  app.replaceChildren(view(state));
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
    case "resolving":
      return busy("Looking at the page…");
    case "pick":
      return el("div", {}, el("h2", {}, "Which one?"), el("ul", { class: "list" }, ...s.candidates.map((c) => el("li", {}, candidateCard(c, () => void save(c))))), footer());
    case "saving":
      return busy("Saving…");
    case "saved": {
      const { saved } = s;
      const actions = el("div", { class: "actions" });
      if (saved.entityId) actions.append(external(entityUrl(saved.entityId), "Open in Menagerie"));
      actions.append(el("button", { class: "link", onclick: () => void chooseCollection(saved) }, "Add to a collection…"));
      return el("div", {}, el("h2", {}, saved.already ? `Already in ${saved.collection.title}` : `Saved to ${saved.collection.title}`), candidateCard(saved.candidate), actions, footer());
    }
    case "chooser":
      return el(
        "div",
        {},
        el("h2", {}, "Add to"),
        s.collections.length
          ? el("ul", { class: "list" }, ...s.collections.map((c) => el("li", {}, el("button", { onclick: () => void save(s.saved.candidate, c) }, c.title))))
          : el("p", { class: "muted" }, "No other collections you can add to."),
        el("div", { class: "actions" }, el("button", { class: "link", onclick: () => set({ kind: "saved", saved: s.saved }) }, "Back")),
      );
    case "error":
      return el("div", {}, el("p", {}, s.message), el("div", { class: "actions" }, ...(s.retry ? [el("button", { onclick: s.retry }, "Try again")] : [])), footer());
  }
}

function fail(e: unknown, retry?: () => void): void {
  if (e instanceof SignedOut) return set({ kind: "signedOut" });
  set({ kind: "error", message: errorText(e), retry });
}

async function start(): Promise<void> {
  if (!(await tokenStore.get())) return set({ kind: "signedOut" });
  const pending = await platform.runtime.sendMessage<SaveRequest | null>({ type: "takePending" }).catch(() => null);
  const request = pending ?? (await pageRequest());
  if (!request) return set({ kind: "error", message: "Open a web page to save it." });
  await resolve(request);
}

async function pageRequest(): Promise<SaveRequest | null> {
  const tab = await platform.tabs.active();
  if (tab?.id === undefined) return null;
  return { kind: "page", url: tab.url ?? "", tabId: tab.id };
}

async function resolve(request: SaveRequest): Promise<void> {
  set({ kind: "resolving" });
  try {
    const candidates = await candidatesFor(request);
    if (candidates.length === 0) return set({ kind: "error", message: "Nothing matched.", retry: () => void resolve(request) });
    if (isClear(candidates)) return save(candidates[0]!);
    set({ kind: "pick", candidates });
  } catch (e) {
    fail(e, () => void resolve(request));
  }
}

async function save(candidate: Candidate, collection?: Collection): Promise<void> {
  set({ kind: "saving" });
  try {
    set({ kind: "saved", saved: await saveCandidate(candidate, collection) });
  } catch (e) {
    fail(e, () => void save(candidate, collection));
  }
}

async function chooseCollection(saved: Saved): Promise<void> {
  set({ kind: "loading" });
  try {
    const collections = (await api.collections()).filter((c) => c.id !== saved.collection.id);
    set({ kind: "chooser", saved, collections });
  } catch (e) {
    fail(e, () => void chooseCollection(saved));
  }
}

async function signIn(): Promise<void> {
  set({ kind: "signedOut", started: true });
  // In Chrome the popup closes when the sign-in window takes focus; the worker finishes without it.
  try {
    await requestSignIn();
    await start();
  } catch (e) {
    fail(e);
  }
}

async function signOut(): Promise<void> {
  set({ kind: "loading" });
  await requestSignOut();
  set({ kind: "signedOut" });
}

void start();
