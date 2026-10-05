import type { TokenStore } from "./api";
import { platform } from "./platform";
import type { Tokens } from "./types";

const KEY = "tokens";

/** The token set in storage.local: {access, refresh, expires_at}. */
export const tokenStore: TokenStore = {
  get: async () => (await platform.local.get<Tokens>(KEY)) ?? null,
  set: (tokens) => platform.local.set(KEY, tokens),
  clear: () => platform.local.remove(KEY),
};
