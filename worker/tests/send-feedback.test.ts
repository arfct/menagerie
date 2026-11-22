import { describe, expect, it } from "vitest";
import { isFeedbackShortcut } from "../app/components/Feedback";
import { feedbackEnabled } from "../app/lib/feedback/gate";

// Who sees "Send feedback" and which keys open it (#253).

describe("feedback gate", () => {
  it("shows the sheet on every local dev server", () => {
    expect(feedbackEnabled(undefined, undefined, true)).toBe(true);
  });

  it("shows it only to listed handles in production", () => {
    expect(feedbackEnabled("ada, @Grace ,linus", "grace", false)).toBe(true);
    expect(feedbackEnabled("ada,grace", "gracey", false)).toBe(false);
    expect(feedbackEnabled("", "ada", false)).toBe(false);
    expect(feedbackEnabled("ada", undefined, false)).toBe(false);
  });
});

describe("feedback shortcut", () => {
  const keys = { altKey: true, shiftKey: true, metaKey: false, ctrlKey: false, code: "KeyF" };
  // On Dvorak the key labelled F sits where QWERTY has Y, and QWERTY's F key types U (#260).
  const qwerty = new Map([["KeyF", "f"], ["KeyY", "y"]]);
  const dvorak = new Map([["KeyY", "f"], ["KeyF", "u"]]);

  it("is Option-Shift-F on the key labelled F in the active layout", () => {
    expect(isFeedbackShortcut(keys, qwerty)).toBe(true);
    expect(isFeedbackShortcut({ ...keys, code: "KeyY" }, dvorak)).toBe(true);
    expect(isFeedbackShortcut(keys, dvorak)).toBe(false);
  });

  it("falls back to the US position where the browser has no layout map", () => {
    expect(isFeedbackShortcut(keys, null)).toBe(true);
    expect(isFeedbackShortcut({ ...keys, code: "KeyY" }, null)).toBe(false);
  });

  it("leaves Chrome's Cmd-Shift-F, AltGr typing, and other chords alone", () => {
    expect(isFeedbackShortcut({ ...keys, altKey: false, metaKey: true }, qwerty)).toBe(false);
    expect(isFeedbackShortcut({ ...keys, ctrlKey: true }, qwerty)).toBe(false);
    expect(isFeedbackShortcut({ ...keys, code: "KeyG" }, qwerty)).toBe(false);
  });
});
