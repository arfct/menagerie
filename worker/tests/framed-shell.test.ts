import { afterEach, describe, expect, it, vi } from "vitest";
import { closedRail, FRAMED_RAIL_KEY, RAIL_KEY, RAIL_SCRIPT, railFor, railStore, readRail, setRail } from "../app/lib/rail";
import css from "../app/app.css?raw";

// plans/70: in a frame the column is hidden at every width until the person
// opens it, and that choice lasts the tab's session without touching the one
// kept for visits at the top level.

describe("the column's state", () => {
  it("at the top level: the stored choice, else by the width", () => {
    expect(railFor(false, "open", true)).toBe("open");
    expect(railFor(false, "collapsed", false)).toBe("collapsed");
    expect(railFor(false, null, true)).toBe("collapsed");
    expect(railFor(false, null, false)).toBe("open");
    expect(railFor(false, "hidden", false)).toBe("open");
  });

  it("in a frame: hidden at every width unless opened this session", () => {
    for (const narrow of [true, false]) {
      expect(railFor(true, null, narrow)).toBe("hidden");
      expect(railFor(true, "hidden", narrow)).toBe("hidden");
      expect(railFor(true, "collapsed", narrow)).toBe("hidden");
      expect(railFor(true, "open", narrow)).toBe("open");
    }
  });

  it("closing hides it in a frame and collapses it elsewhere", () => {
    expect(closedRail(true)).toBe("hidden");
    expect(closedRail(false)).toBe("collapsed");
  });

  it("keeps a framed choice in the session, under its own key", () => {
    expect(railStore(true)).toEqual({ area: "sessionStorage", key: FRAMED_RAIL_KEY });
    expect(railStore(false)).toEqual({ area: "localStorage", key: RAIL_KEY });
    expect(FRAMED_RAIL_KEY).not.toBe(RAIL_KEY);
  });
});

/** A page's globals: the root element's dataset, both storages, and whether it is framed. */
function page(framed: boolean, local: Record<string, string> = {}, session: Record<string, string> = {}, narrow = false) {
  const store = (m: Record<string, string>) => ({ getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => void (m[k] = v) });
  const dataset: Record<string, string> = {};
  const events: string[] = [];
  const win: Record<string, unknown> = {
    localStorage: store(local),
    sessionStorage: store(session),
    dispatchEvent: (e: Event) => events.push(e.type),
    addEventListener: () => {},
    matchMedia: () => ({ matches: narrow, addEventListener: () => {} }),
  };
  win.parent = framed ? {} : win;
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", { documentElement: { dataset } });
  for (const k of ["localStorage", "sessionStorage", "dispatchEvent", "addEventListener", "matchMedia"]) vi.stubGlobal(k, win[k]);
  return { dataset, local, session, events };
}

afterEach(() => vi.unstubAllGlobals());

describe("the head script", () => {
  // Runs the script as the browser does, before paint.
  const run = () => new Function(RAIL_SCRIPT)();

  it("marks a framed page and hides the column, whatever the top-level choice", () => {
    const p = page(true, { [RAIL_KEY]: "open" });
    run();
    expect(p.dataset.framed).toBe("");
    expect(p.dataset.rail).toBe("hidden");
    expect(p.events).toContain("railchange");
  });

  it("shows the column in a frame the person opened it in this session", () => {
    const p = page(true, { [RAIL_KEY]: "collapsed" }, { [FRAMED_RAIL_KEY]: "open" });
    run();
    expect(p.dataset.rail).toBe("open");
  });

  it("leaves a top-level page unmarked, with its stored choice or the width's", () => {
    let p = page(false, { [RAIL_KEY]: "collapsed" });
    run();
    expect(p.dataset.framed).toBeUndefined();
    expect(p.dataset.rail).toBe("collapsed");
    p = page(false, {}, { [FRAMED_RAIL_KEY]: "open" }, true);
    run();
    expect(p.dataset.rail).toBe("collapsed");
  });

  it("agrees with railFor", () => {
    for (const framed of [true, false])
      for (const stored of [null, "open", "collapsed", "hidden"])
        for (const narrow of [true, false]) {
          const kept = stored === null ? {} : { [railStore(framed).key]: stored };
          const p = framed ? page(true, {}, kept, narrow) : page(false, kept, {}, narrow);
          run();
          expect(p.dataset.rail).toBe(railFor(framed, stored, narrow));
        }
  });
});

describe("choosing in a frame", () => {
  it("keeps the choice for the session and leaves the top-level one alone", () => {
    const p = page(true, { [RAIL_KEY]: "collapsed" });
    new Function(RAIL_SCRIPT)();
    setRail("open");
    expect(p.dataset.rail).toBe("open");
    expect(readRail()).toBe("open");
    expect(p.session[FRAMED_RAIL_KEY]).toBe("open");
    setRail(closedRail(true));
    expect(readRail()).toBe("hidden");
    expect(p.session[FRAMED_RAIL_KEY]).toBe("hidden");
    expect(p.local[RAIL_KEY]).toBe("collapsed");
  });

  it("at the top level keeps it for the browser, as before", () => {
    const p = page(false);
    new Function(RAIL_SCRIPT)();
    setRail("collapsed");
    expect(p.local[RAIL_KEY]).toBe("collapsed");
    expect(p.session[FRAMED_RAIL_KEY]).toBeUndefined();
  });
});

describe("the minimal shell's styles", () => {
  it("key on what the head script sets", () => {
    expect(css).toContain('html[data-rail="hidden"] .shell.with-rail .rail');
    expect(css).toContain("html[data-framed] .shell { --band-h: 64px; }");
    expect(css).toContain("html[data-framed] .save-anywhere");
    expect(css).toContain('html[data-rail="hidden"] .shell.with-rail .band-account { display: flex; }');
  });
});
