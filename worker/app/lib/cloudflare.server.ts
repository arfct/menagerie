import { createContext } from "react-router";
import type { Env } from "../../workers/env";

// The Worker's env and execution context, set once per request in
// workers/app.ts and read in loaders with context.get(cloudflareContext).
export const cloudflareContext = createContext<{ env: Env; ctx: ExecutionContext }>();
