import type { Env } from "../../workers/env";
import { sha256Hex } from "../db/ids";
import { fetchWithTimeout } from "./types";

// A day's cache of outside lookups in BYTES, keyed the way page snapshots
// are (plans/42, 2): `cache/<source>/<sha256 of the request URL>`. Apple
// asks for about twenty calls a minute from one address, which a Worker
// shares with its neighbors, so a repeated query must cost nothing.

const CACHE_MS = 86_400_000;

interface CachedJson {
  fetched_at: string;
  body: unknown;
}

/** The JSON at `url`, from the cache when under a day old, else fetched and cached. Null when the fetch fails or the body is not JSON; failures are not cached. */
export async function cachedJson(env: Env, source: string, url: string, fetcher: typeof fetch, headers: Record<string, string> = {}): Promise<unknown> {
  const key = `cache/${source}/${await sha256Hex(url)}`;
  const hit = await env.BYTES.get(key);
  if (hit) {
    try {
      const cached = (await hit.json()) as CachedJson;
      if (Date.now() - new Date(cached.fetched_at).getTime() < CACHE_MS) return cached.body;
    } catch {
      /* a stale or unreadable entry is fetched over */
    }
  }
  let body: unknown;
  try {
    const res = await fetchWithTimeout(fetcher, url, { headers: { accept: "application/json", ...headers } });
    if (!res.ok) return null;
    // Google prefixes its JSON with `)]}'` against script inclusion; nothing else starts that way.
    body = JSON.parse((await res.text()).replace(/^\)\]\}'\s*/, ""));
  } catch {
    return null;
  }
  const entry: CachedJson = { fetched_at: new Date().toISOString(), body };
  await env.BYTES.put(key, JSON.stringify(entry), { httpMetadata: { contentType: "application/json" } });
  return body;
}
