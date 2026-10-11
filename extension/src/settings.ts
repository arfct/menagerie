import { platform } from "./platform";

// The extension's settings (plans/41), kept in storage.local and applied by
// the worker: what the toolbar button opens, and whether the right-click
// items show. The side panel exists only in Chrome.

export interface Settings {
  /** The share sheet in the popup, or the side panel. */
  toolbar: "sheet" | "panel";
  /** The Save page, link, selection, and image items in the right-click menu. */
  menus: boolean;
}

export const SETTINGS_KEY = "settings";
export const DEFAULT_SETTINGS: Settings = { toolbar: "sheet", menus: true };

export async function getSettings(): Promise<Settings> {
  const stored = await platform.local.get<Partial<Settings>>(SETTINGS_KEY);
  const merged = { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
  // Without a side panel, the toolbar can only open the sheet.
  return platform.sidePanel ? merged : { ...merged, toolbar: "sheet" };
}

export async function setSettings(change: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...change };
  await platform.local.set(SETTINGS_KEY, next);
  return next;
}
