// Whom the share page acts for, by where its payload came from (plans/41,
// #224). Chrome's extension origin is pinned, so the frame's own session is
// enough there, as it is for the native share sheets. Safari gives each
// install of any web extension its own origin, so a payload from a
// safari-web-extension:// frame is acted on only when it carries a token
// from Menagerie's own extension client, exchanged and checked by the
// server; the frame's cookie alone is never enough. Pure, so it is tested
// without a browser (tests/host-bridge.test.ts).

/** Where a payload came from: an extension frame by its origin, or a native host calling receive(). */
export type HostSource = "chrome" | "safari" | "native";

/** The source a message origin names, or null for an origin the bridge does not listen to. */
export function hostSourceOf(origin: string, chromeExtensionId: string): HostSource | null {
  if (origin === `chrome-extension://${chromeExtensionId}`) return "chrome";
  if (origin.startsWith("safari-web-extension://")) return "safari";
  return null;
}

/** What the page does before acting on a payload. */
export type HostAuthStep =
  /** The frame's session is enough. */
  | { act: "ready" }
  /** Exchange the payload's token at POST /api/auth/session; `client`, when set, is the only first-party client accepted. */
  | { act: "exchange"; client?: "extension" }
  /** Act on nothing: the page shows its signed-out state. */
  | { act: "refuse" };

export function hostAuthStep(source: HostSource, signedIn: boolean, token: string | undefined): HostAuthStep {
  if (source === "safari") return token ? { act: "exchange", client: "extension" } : { act: "refuse" };
  if (signedIn) return { act: "ready" };
  return token ? { act: "exchange" } : { act: "refuse" };
}
