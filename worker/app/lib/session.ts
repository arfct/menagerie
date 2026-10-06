import { useLoaderData } from "@tanstack/react-router";
import type { Session } from "../server/session";

/** The viewer, the rail, and the origins, from the root loader (routes/__root.tsx). */
export function useRoot(): Session {
  return useLoaderData({ from: "__root__" }) as Session;
}
