import { describe, expect, it } from "vitest";
import { samePage, startFollowing, step, type FollowEvent, type FollowState } from "./follow";

const WINDOW = 7;
const tab = (id: number, url: string, title = "", windowId = WINDOW) => ({ id, url, title, windowId });

function run(s: FollowState, ...events: FollowEvent[]) {
  const changes = [];
  for (const e of events) {
    const r = step(s, e);
    s = r.state;
    changes.push(r.change);
  }
  return { state: s, changes };
}

describe("samePage", () => {
  it("ignores the hash but not the path or the tab", () => {
    expect(samePage(tab(1, "https://a.com/x#one"), tab(1, "https://a.com/x#two"))).toBe(true);
    expect(samePage(tab(1, "https://a.com/x"), tab(1, "https://a.com/y"))).toBe(false);
    expect(samePage(tab(1, "https://a.com/x"), tab(2, "https://a.com/x"))).toBe(false);
    expect(samePage(null, tab(1, "https://a.com/x"))).toBe(false);
  });
});

describe("following the active tab", () => {
  const start = startFollowing(WINDOW, tab(1, "https://a.com/", "A"));

  it("starts over when the person switches tabs", () => {
    const { state, changes } = run(start, { type: "activated", tab: tab(2, "https://b.com/", "B") });
    expect(changes).toEqual(["page"]);
    expect(state.tab?.id).toBe(2);
  });

  it("ignores tabs activated in another window", () => {
    const { state, changes } = run(start, { type: "activated", tab: tab(2, "https://b.com/", "B", 99) });
    expect(changes).toEqual([null]);
    expect(state.tab?.id).toBe(1);
  });

  it("does nothing when the same tab is activated again", () => {
    expect(run(start, { type: "activated", tab: tab(1, "https://a.com/", "A") }).changes).toEqual([null]);
  });

  it("starts over when the tab on show navigates", () => {
    const { state, changes } = run(start, { type: "updated", tab: tab(1, "https://a.com/next", "A") });
    expect(changes).toEqual(["page"]);
    expect(state.tab?.url).toBe("https://a.com/next");
  });

  it("only renames when the title changes on the same page", () => {
    const { state, changes } = run(start, { type: "updated", tab: tab(1, "https://a.com/#top", "A, loaded") });
    expect(changes).toEqual(["title"]);
    expect(state.tab?.title).toBe("A, loaded");
  });

  it("ignores updates to background tabs", () => {
    expect(run(start, { type: "updated", tab: tab(5, "https://z.com/", "Z") }).changes).toEqual([null]);
  });

  it("holds a tab switch while a save is in flight, then shows the latest tab", () => {
    const { state, changes } = run(
      start,
      { type: "busy", busy: true },
      { type: "activated", tab: tab(2, "https://b.com/", "B") },
      { type: "activated", tab: tab(3, "https://c.com/", "C") },
      { type: "updated", tab: tab(3, "https://c.com/", "C, loaded") },
    );
    expect(changes).toEqual([null, null, null, null]);
    expect(state.tab?.id).toBe(1);
    expect(state.held?.title).toBe("C, loaded");

    const done = step(state, { type: "busy", busy: false });
    expect(done.change).toBe("page");
    expect(done.state.tab).toEqual(tab(3, "https://c.com/", "C, loaded"));
    expect(done.state.held).toBeUndefined();
  });

  it("changes nothing when a save ends without a tab change", () => {
    const { state, changes } = run(start, { type: "busy", busy: true }, { type: "busy", busy: false });
    expect(changes).toEqual([null, null]);
    expect(state).toEqual(start);
  });

  it("changes nothing when the person comes back to the same tab during a save", () => {
    const { changes } = run(
      start,
      { type: "busy", busy: true },
      { type: "activated", tab: tab(2, "https://b.com/", "B") },
      { type: "activated", tab: tab(1, "https://a.com/", "A") },
      { type: "busy", busy: false },
    );
    expect(changes).toEqual([null, null, null, null]);
  });

  it("starts with no tab and picks one up when one is activated", () => {
    const { state, changes } = run(startFollowing(WINDOW, null), { type: "activated", tab: tab(4, "https://d.com/", "D") });
    expect(changes).toEqual(["page"]);
    expect(state.tab?.id).toBe(4);
  });
});
