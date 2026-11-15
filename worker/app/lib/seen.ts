import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useCallback, useState } from "react";
import type { components } from "@menagerie/spec/types";
import { afterWrite } from "./queries";
import { useRoot } from "./session";

// The one-time lines and the Save from anywhere card (#127, #128): each is
// shown once per account, or until dismissed, and recorded on the person
// (POST /me/seen) so another device does not show it again.

export type SeenLine = components["schemas"]["SeenLine"];

export async function markSeen(line: SeenLine): Promise<void> {
  await fetch("/api/me/seen", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ line }) }).catch(() => undefined);
}

/** Whether the viewer has seen a line, and a way to record it; signed out, every line reads as seen. */
export function useSeen() {
  const me = useRoot().me;
  const queryClient = useQueryClient();
  const router = useRouter();
  // Marked here, so the line goes at once without waiting for the session to refetch.
  const [local, setLocal] = useState<SeenLine[]>([]);
  const has = useCallback((line: SeenLine) => !me || (me.seen ?? []).includes(line) || local.includes(line), [me, local]);
  const mark = useCallback(
    async (line: SeenLine, opts: { refresh?: boolean } = {}) => {
      setLocal((l) => (l.includes(line) ? l : [...l, line]));
      await markSeen(line);
      if (opts.refresh) await afterWrite(queryClient, router, "session");
    },
    [queryClient, router],
  );
  return { has, mark, signedIn: Boolean(me) };
}
