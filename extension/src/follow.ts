import type { Tab } from "./platform/types";

// The side panel follows the active tab of its own window. The rules live
// here, free of the browser, so they can be tested: a different page starts
// the add over, a new title on the same page only renames it, and a change
// that lands mid-save waits for the save to finish.

export interface FollowState {
  /** The window the panel lives in; other windows' tabs are not its business. */
  windowId: number;
  /** The tab the add section is about. */
  tab: Tab | null;
  /** A save is in flight. */
  busy: boolean;
  /** The latest tab change that arrived while busy, if any. */
  held?: Tab;
}

export type FollowEvent =
  /** The person switched tabs (tabs.onActivated, then tabs.get). */
  | { type: "activated"; tab: Tab }
  /** A tab navigated or retitled (tabs.onUpdated). */
  | { type: "updated"; tab: Tab }
  | { type: "busy"; busy: boolean };

/** "page": a different page, so the add starts over. "title": the same page, renamed. null: nothing to redraw. */
export type Change = "page" | "title" | null;

export function startFollowing(windowId: number, tab: Tab | null): FollowState {
  return { windowId, tab, busy: false };
}

const withoutHash = (url?: string): string | undefined => url?.replace(/#.*$/, "");

/** Same tab, same document: a change of hash is an anchor on the same page, not a new one. */
export function samePage(a: Tab | null | undefined, b: Tab | null | undefined): boolean {
  return !!a && !!b && a.id === b.id && withoutHash(a.url) === withoutHash(b.url);
}

function show(s: FollowState, tab: Tab): { state: FollowState; change: Change } {
  if (s.busy) return { state: { ...s, held: tab }, change: null };
  const change: Change = !samePage(s.tab, tab) ? "page" : s.tab?.title !== tab.title ? "title" : null;
  return { state: { ...s, tab, held: undefined }, change };
}

export function step(s: FollowState, e: FollowEvent): { state: FollowState; change: Change } {
  switch (e.type) {
    case "activated":
      if (e.tab.windowId !== undefined && e.tab.windowId !== s.windowId) return { state: s, change: null };
      return show(s, e.tab);
    case "updated": {
      // Only the tab on show (or the one waiting to be) matters; background tabs load all the time.
      const current = s.held ?? s.tab;
      if (!current || e.tab.id !== current.id) return { state: s, change: null };
      return show(s, e.tab);
    }
    case "busy": {
      if (e.busy) return { state: { ...s, busy: true }, change: null };
      const idle: FollowState = { ...s, busy: false, held: undefined };
      return s.held ? show(idle, s.held) : { state: idle, change: null };
    }
  }
}
