import { createApi } from "./api";
import { refreshTokens } from "./oauth";
import { tokenStore } from "./tokens";

export const api = createApi({ store: tokenStore, refresh: refreshTokens });
