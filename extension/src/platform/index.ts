import type { Platform } from "./types";
import { createPlatform } from "./webext";

export type { Platform } from "./types";

declare const browser: typeof chrome | undefined;

export const platform: Platform = createPlatform(typeof browser === "undefined" ? chrome : browser);
