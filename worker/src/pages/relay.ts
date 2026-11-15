import type { Env } from "../../workers/env";

// The page fetcher on Netlify (plans/39): a page as Apple's link preview
// gets it, fetched from outside Cloudflare's network. The Worker asks it
// only for what its own fetch can't get: Google's Maps pages, which Google
// refuses Cloudflare, and pages that wall off the Worker. A person's phone
// stays the first source for a page it shares; this is the second.

/** What the fetcher answers, as far as the Worker reads it. */
export interface Relayed {
  final_url: string;
  status: number;
  content_type: string | null;
  html?: string;
  /** A JSON answer's body, from a fetcher deployed with issue #107's change. */
  text?: string;
  images?: string[];
}

const RELAY_TIMEOUT_MS = 10_000;

/** Whether the fetcher is set up: its URL and the token it answers. */
export function relayConfigured(env: Pick<Env, "OG_FETCHER_URL" | "OG_FETCHER_TOKEN">): boolean {
  return Boolean(env.OG_FETCHER_URL && env.OG_FETCHER_TOKEN);
}

/** The page at `url` through the fetcher, with its HTML; null when it isn't set up, refuses, or doesn't answer in time. */
export async function relayFetch(env: Pick<Env, "OG_FETCHER_URL" | "OG_FETCHER_TOKEN">, url: string, fetcher: typeof fetch = fetch): Promise<Relayed | null> {
  if (!relayConfigured(env)) return null;
  try {
    const res = await fetcher(env.OG_FETCHER_URL!, {
      method: "POST",
      headers: { authorization: `Bearer ${env.OG_FETCHER_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ url, html: true }),
      signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
    });
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }
    const data = (await res.json()) as Relayed & { error?: string };
    if (data.error || typeof data.final_url !== "string" || typeof data.status !== "number") return null;
    return data;
  } catch {
    return null;
  }
}
