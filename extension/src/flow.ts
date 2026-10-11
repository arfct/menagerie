import { platform } from "./platform";

// What the popup, the side panel, and the settings page share: sign-in and
// sign-out run by the worker, and error text. Saving is the share sheet's
// (plans/41).

/** The worker runs the sign-in, so it survives the popup closing. */
export const signIn = (): Promise<void> => platform.runtime.sendMessage({ type: "signIn" });

export const signOut = (): Promise<void> => platform.runtime.sendMessage<void>({ type: "signOut" }).catch(() => undefined);

export const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
