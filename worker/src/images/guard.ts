// Fetching what someone else names (plans/10, Safety; plans/27, The fetch).
// Every hop of a redirect passes the address guard, and the body is read
// as a stream under a byte cap and the same deadline as the headers, so a
// slow or endless response can't hold the Worker or fill its memory.

const MAX_REDIRECTS = 5;

/** True for addresses the Worker must never fetch: loopback, private, link-local, metadata. */
export function isInternalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || h === "metadata.google.internal") return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split(".").map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (h.includes(":")) return h === "::1" || h === "::" || /^(fc|fd|fe[89ab])/i.test(h);
  return false;
}

/** Whether the guard lets a URL through: http or https, a public host, no credentials. */
export function fetchable(url: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === "https:" || u.protocol === "http:") && !isInternalHost(u.hostname) && !u.username && !u.password;
  } catch {
    return false;
  }
}

/**
 * Fetches with redirects followed by hand, so every hop passes the guard.
 * The signal covers the whole exchange: pass the same one to readCapped.
 */
export async function guardedFetch(url: string, fetcher: typeof fetch, init: { headers: Record<string, string>; signal: AbortSignal }): Promise<{ res: Response; finalUrl: string } | null> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!fetchable(current)) return null;
    const res = await fetcher(current, { headers: init.headers, redirect: "manual", signal: init.signal });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      await res.body?.cancel().catch(() => undefined);
      current = new URL(res.headers.get("location")!, current).toString();
      continue;
    }
    return { res, finalUrl: current };
  }
  return null;
}

/**
 * The body, up to `cap` bytes. `over` says the body was longer and was cut
 * off there. A signal that aborts mid-body ends the read with an error.
 */
export async function readCapped(res: Response, cap: number, signal?: AbortSignal): Promise<{ bytes: Uint8Array; over: boolean }> {
  if (!res.body) return { bytes: new Uint8Array(0), over: false };
  const reader = res.body.getReader();
  const aborted = signal
    ? new Promise<never>((_, reject) => {
        if (signal.aborted) reject(signal.reason);
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      })
    : null;
  aborted?.catch(() => undefined);
  const chunks: Uint8Array[] = [];
  let size = 0;
  let over = false;
  try {
    while (true) {
      const { done, value } = await (aborted ? Promise.race([reader.read(), aborted]) : reader.read());
      if (done) break;
      chunks.push(value);
      size += value.byteLength;
      if (size > cap) {
        over = true;
        break;
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const bytes = new Uint8Array(Math.min(size, cap));
  let at = 0;
  for (const c of chunks) {
    const take = Math.min(c.byteLength, bytes.byteLength - at);
    bytes.set(c.subarray(0, take), at);
    at += take;
    if (at >= bytes.byteLength) break;
  }
  return { bytes, over };
}
