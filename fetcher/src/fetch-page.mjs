import { nodeTransport } from "./transport.mjs";

// The page fetch, as Apple's link preview makes it (plans/39). The request
// copies the one LinkPresentation sends for a page, captured on macOS
// 2026-10-10: the same user agent (Safari 9 that also names Facebook's and
// Twitter's crawlers), the same headers, in the same order. Sites that give
// a link preview more than they give an unknown bot (Google Maps above all)
// answer this the way they answer Messages.
//
// Every redirect hop passes the address guard; the body is read as a stream
// under a byte cap and one deadline for the whole exchange.

export const APPLE_USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0";

/** The page request's headers, as LinkPresentation writes them and in its order; Host goes first and Connection last, as the client adds them. */
export const APPLE_HEADERS = [
  ["Sec-Fetch-Dest", "document"],
  ["User-Agent", APPLE_USER_AGENT],
  ["Upgrade-Insecure-Requests", "1"],
  ["Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"],
  ["Sec-Fetch-Site", "none"],
  ["Sec-Fetch-Mode", "navigate"],
  ["Accept-Language", "en-US,en;q=0.9"],
  ["Priority", "u=0, i"],
  ["Accept-Encoding", "gzip, deflate, br"],
];

const MAX_HOPS = 6;
const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 8000;

/** True for addresses never fetched: loopback, private, link-local, cloud metadata. */
export function isInternalHost(hostname) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (h.includes(":")) return h === "::1" || h === "::" || /^(fc|fd|fe[89ab])/i.test(h);
  return false;
}

/** Whether a URL may be fetched: http or https, a public host, no credentials. */
export function fetchable(url) {
  try {
    const u = new URL(url);
    return (u.protocol === "https:" || u.protocol === "http:") && !isInternalHost(u.hostname) && !u.username && !u.password;
  } catch {
    return false;
  }
}

/**
 * Fetches a page as Apple's link preview does and reads its metadata.
 * Answers { url, final_url, status, content_type, fetched_at, title,
 * description, site_name, canonical_url, meta, icons, jsonld, images }, and
 * the HTML itself (up to the cap) when `includeHtml` is set, or { error }.
 */
export async function fetchPage(url, { includeHtml = false, fetcher = nodeTransport, timeoutMs = TIMEOUT_MS, maxBytes = MAX_BYTES } = {}) {
  if (typeof url !== "string" || !fetchable(url)) return { error: "refused", message: "url must be an http or https address on a public host" };
  const signal = AbortSignal.timeout(timeoutMs);
  let current = url;
  let res;
  try {
    for (let hop = 0; ; hop++) {
      if (hop > MAX_HOPS) return { error: "redirects", message: `more than ${MAX_HOPS} redirects` };
      if (!fetchable(current)) return { error: "refused", message: "a redirect led to an address that is not fetched" };
      res = await fetcher(current, { signal, headers: APPLE_HEADERS });
      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location) {
        await res.body?.cancel().catch(() => undefined);
        current = new URL(location, current).toString();
        continue;
      }
      break;
    }
  } catch (err) {
    return { error: "fetch", message: err?.name === "TimeoutError" ? "the page did not answer in time" : "the page could not be fetched" };
  }
  const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
  const type = contentType.split(";")[0].trim() || null;
  const base = { url, final_url: current, status: res.status, content_type: type, fetched_at: new Date().toISOString() };
  // A JSON answer (Google's Maps list call, issue #107) is passed on as text when the body is asked for; it has no metadata to read.
  if (includeHtml && type === "application/json") {
    let text;
    try {
      text = decode(await readCapped(res, maxBytes, signal), contentType);
    } catch {
      return { error: "fetch", message: "the page stopped answering" };
    }
    return { ...base, title: null, description: null, site_name: null, canonical_url: current, meta: {}, icons: [], jsonld: [], images: [], text };
  }
  if (type && type !== "text/html" && type !== "application/xhtml+xml") {
    await res.body?.cancel().catch(() => undefined);
    return { ...base, title: null, description: null, site_name: null, canonical_url: current, meta: {}, icons: [], jsonld: [], images: type.startsWith("image/") ? [current] : [] };
  }
  let html;
  try {
    html = decode(await readCapped(res, maxBytes, signal), contentType);
  } catch {
    return { error: "fetch", message: "the page stopped answering" };
  }
  return { ...base, ...readHtml(html, current), ...(includeHtml ? { html } : {}) };
}

/** The body up to `cap` bytes; a page past the cap is read as far as the cap, since the head comes first. */
async function readCapped(res, cap, signal) {
  if (!res.body) return new Uint8Array(0);
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  while (size < cap) {
    if (signal.aborted) throw signal.reason;
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader.cancel().catch(() => undefined);
  const out = new Uint8Array(Math.min(size, cap));
  let at = 0;
  for (const c of chunks) {
    const take = Math.min(c.byteLength, out.length - at);
    out.set(c.subarray(0, take), at);
    at += take;
    if (at >= out.length) break;
  }
  return out;
}

function decode(bytes, contentType) {
  const label = /charset=([\w-]+)/.exec(contentType)?.[1];
  try {
    return new TextDecoder(label ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

/** A page's metadata from its HTML, without a DOM: the tags a link preview reads. */
export function readHtml(html, baseUrl) {
  const meta = {};
  for (const m of html.matchAll(/<meta\s+([^>]+?)\s*\/?>/gi)) {
    const attrs = m[1];
    const name = /(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1]?.toLowerCase();
    const content = /content\s*=\s*["']([^"']*)["']/i.exec(attrs)?.[1];
    if (name && content !== undefined && !(name in meta)) meta[name] = entities(content);
  }
  const jsonld = [];
  for (const m of html.matchAll(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      jsonld.push(JSON.parse(m[1].replace(/<!--[\s\S]*?-->/g, "").trim()));
    } catch {
      /* a malformed block is skipped */
    }
  }
  const links = [...html.matchAll(/<link\s+([^>]+?)\s*\/?>/gi)].map((m) => ({ rel: /rel\s*=\s*["']([^"']+)["']/i.exec(m[1])?.[1]?.toLowerCase() ?? "", href: /href\s*=\s*["']([^"']+)["']/i.exec(m[1])?.[1] }));
  const abs = (v) => {
    try {
      const u = new URL(entities(v), baseUrl);
      return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
    } catch {
      return null;
    }
  };
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const images = [meta["og:image:secure_url"], meta["og:image"], meta["og:image:url"], meta["twitter:image"], meta["twitter:image:src"]].filter(Boolean).map(abs).filter((v, i, a) => v && a.indexOf(v) === i);
  return {
    title: meta["og:title"] ?? meta["twitter:title"] ?? (titleTag ? entities(titleTag).replace(/\s+/g, " ").trim() : null),
    description: meta["og:description"] ?? meta["twitter:description"] ?? meta.description ?? null,
    site_name: meta["og:site_name"] ?? null,
    canonical_url: abs(links.find((l) => l.rel === "canonical")?.href ?? meta["og:url"] ?? baseUrl) ?? baseUrl,
    meta,
    icons: links.filter((l) => /(^|\s)(icon|apple-touch-icon)/.test(l.rel) && l.href).map((l) => abs(l.href)).filter(Boolean),
    jsonld,
    images,
  };
}

function entities(s) {
  return s
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}
