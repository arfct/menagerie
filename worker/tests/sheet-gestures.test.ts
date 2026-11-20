import { describe, expect, it } from "vitest";
import { canScroll } from "../app/lib/scrollLock";
import { DISTANCE, dismisses, intent, SLOP } from "../app/lib/sheetDrag";

// The open item's gestures (plans/10, The open item): the page behind holds
// still while what's inside the dialog still scrolls, and on a phone a drag
// down sends the dialog away.

const box = (scrollTop: number, scrollHeight = 2000, clientHeight = 800) => ({ scrollTop, scrollHeight, clientHeight, scrollLeft: 0, scrollWidth: 390, clientWidth: 390 });

describe("what still scrolls under a held page", () => {
  it("lets a scroller move while it has room in the finger's direction", () => {
    expect(canScroll(box(0), "y", -10, "auto")).toBe(true); // finger up at the top: scrolls down
    expect(canScroll(box(0), "y", 10, "auto")).toBe(false); // finger down at the top: nowhere to go
    expect(canScroll(box(400), "y", 10, "auto")).toBe(true);
    expect(canScroll(box(1200), "y", -10, "auto")).toBe(false); // at the end
  });

  it("doesn't count what can't scroll", () => {
    expect(canScroll(box(0), "y", -10, "visible")).toBe(false);
    expect(canScroll(box(0, 800, 800), "y", -10, "auto")).toBe(false);
    expect(canScroll(box(0), "x", -10, "auto")).toBe(false);
    expect(canScroll({ ...box(0), scrollWidth: 1200 }, "x", -10, "auto")).toBe(true);
  });
});

describe("dragging the open item away", () => {
  it("waits for the finger to say which way, then takes only a downward, mostly vertical drag", () => {
    expect(intent(2, 3, true)).toBe("wait");
    expect(intent(0, SLOP + 2, true)).toBe("drag");
    expect(intent(3, 20, true)).toBe("drag");
    expect(intent(30, 20, true)).toBe("no"); // sideways: back, or a strip of pictures
    expect(intent(0, -20, true)).toBe("no"); // up: scrolling the body
    expect(intent(0, 20, false)).toBe("no"); // the body isn't at its top
  });

  it("dismisses past a quarter of the screen or on a flick, and springs back otherwise", () => {
    const h = 844;
    expect(dismisses(h * DISTANCE, 0, h)).toBe(true);
    expect(dismisses(h * DISTANCE - 1, 0.1, h)).toBe(false);
    expect(dismisses(60, 0.8, h)).toBe(true);
    expect(dismisses(4, 2, h)).toBe(false);
    expect(dismisses(100, -0.5, h)).toBe(false); // moving back up when let go
  });
});
