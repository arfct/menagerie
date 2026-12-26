import { describe, expect, it } from "vitest";
import { keepAwake } from "../app/lib/awake";

const settle = () => new Promise((r) => setTimeout(r, 0));

function setup(refusals = 0) {
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const locks: { released: boolean; release(): Promise<void> }[] = [];
  let asked = 0;
  const lock = {
    async request() {
      if (asked++ < refusals) throw new Error("NotAllowedError");
      const l = { released: false, async release() { l.released = true; } };
      locks.push(l);
      return l;
    },
  };
  const stop = keepAwake(doc as unknown as Document, lock as unknown as WakeLock);
  return { doc, locks, stop, asked: () => asked };
}

describe("keepAwake", () => {
  it("holds one lock, and lets go when stopped", async () => {
    const t = setup();
    await settle();
    t.doc.dispatchEvent(new Event("click"));
    await settle();
    expect(t.locks).toHaveLength(1);
    t.stop();
    expect(t.locks[0]!.released).toBe(true);
    t.doc.dispatchEvent(new Event("click"));
    await settle();
    expect(t.asked()).toBe(1);
  });

  it("asks again when the page shows after the browser dropped the lock", async () => {
    const t = setup();
    await settle();
    t.locks[0]!.released = true;
    t.doc.visibilityState = "hidden";
    t.doc.dispatchEvent(new Event("visibilitychange"));
    await settle();
    expect(t.locks).toHaveLength(1);
    t.doc.visibilityState = "visible";
    t.doc.dispatchEvent(new Event("visibilitychange"));
    await settle();
    expect(t.locks).toHaveLength(2);
  });

  it("asks again at a tap after a refusal", async () => {
    const t = setup(1);
    await settle();
    expect(t.locks).toHaveLength(0);
    t.doc.dispatchEvent(new Event("click"));
    await settle();
    expect(t.locks).toHaveLength(1);
  });

  it("releases a lock that arrives after it was stopped", async () => {
    const t = setup();
    t.stop();
    await settle();
    expect(t.locks[0]!.released).toBe(true);
  });
});
