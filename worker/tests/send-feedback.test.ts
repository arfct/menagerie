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

  it("is Option-Shift-F, matched by key position", () => {
    expect(isFeedbackShortcut(keys)).toBe(true);
  });

  it("leaves Chrome's Cmd-Shift-F and other chords alone", () => {
    expect(isFeedbackShortcut({ ...keys, altKey: false, metaKey: true })).toBe(false);
    expect(isFeedbackShortcut({ ...keys, ctrlKey: true })).toBe(false);
    expect(isFeedbackShortcut({ ...keys, code: "KeyG" })).toBe(false);
  });
});
