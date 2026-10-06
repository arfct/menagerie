import type { TokenStore } from "./api";
import { platform } from "./platform";
import type { Tokens } from "./types";

/** The storage.local key; the side panel watches it to follow sign-in and sign-out elsewhere. */
export const TOKENS_KEY = "tokens";

/** The token set in storage.local: {access, refresh, expires_at}. */
export const tokenStore: TokenStore = {
  get: async () => (await platform.local.get<Tokens>(TOKENS_KEY)) ?? null,
  set: (tokens) => platform.local.set(TOKENS_KEY, tokens),
  clear: () => platform.local.remove(TOKENS_KEY),
};
