// Who may frame Menagerie's pages, and what that costs the cookies (plans/66).
//
// The Menagerie browser extensions frame the site (plans/41), and Hatch
// frames it in muse.ai and its previews. A framed page is a third-party
// context, so the cookies it needs are SameSite=None; Secure. Lax had been
// the defense against a cross-site form posting with the person's session,
// so a write that arrives cross-site loses its session and link-key cookies
// here instead (crossSiteWrite, withoutAmbientCookies).

/** The Chrome extension's pinned id (APP_IDS.chromeExtension in src/oauth/firstparty.ts). */
export function frameAncestors(chromeExtensionId: string): string {
  return [
    "frame-ancestors",
    // The extensions (plans/41). Safari's ids are per install, so its scheme stands in.
    `chrome-extension://${chromeExtensionId}`,
    "safari-web-extension:",
    // Hatch's production origins. www.muse.ai only redirects to muse.ai.
    "https://muse.ai",
    "https://production.museai.com",
    "https://agent.meta.ai",
    // Hatch's PR previews.
    "https://*.preview.museai.com",
    "https://*.preview.muse.ai",
    // Hatch's local development, on ports 3000 to 3005.
    "http://localhost:*",
  ].join(" ");
}

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * A write a browser sent from another site: Sec-Fetch-Site says cross-site
 * or same-site, or, without it, an Origin other than the product's. A
 * framed Menagerie page's own requests are same-origin, so they pass.
 * Requests with neither header (native apps, servers, tests) pass.
 */
export function crossSiteWrite(request: Request, publicOrigin: string): boolean {
  if (SAFE.has(request.method)) return false;
  const site = request.headers.get("sec-fetch-site");
  if (site) return site !== "same-origin" && site !== "none";
  const origin = request.headers.get("origin");
  return Boolean(origin) && origin !== new URL(publicOrigin).origin;
}

/** The cookies that act for the person: the session and each collection's link key. */
const AMBIENT = /^(session|lk_[^=]*)$/;

/** The request without its session and link-key cookies; the rest (Apple's sign-in state) stays. */
export function withoutAmbientCookies(request: Request): Request {
  const header = request.headers.get("cookie");
  if (!header) return request;
  const kept = header.split(/;\s*/).filter((part) => {
    const name = part.slice(0, Math.max(0, part.indexOf("=")));
    return !AMBIENT.test(name);
  });
  const headers = new Headers(request.headers);
  if (kept.length) headers.set("cookie", kept.join("; "));
  else headers.delete("cookie");
  return new Request(request, { headers });
}

/** SameSite for a cookie a framed page needs: None over https, Lax on plain http, where None is refused without Secure. */
export function framedSameSite(secure: boolean): "None" | "Lax" {
  return secure ? "None" : "Lax";
}

/**
 * A session cookie set before plan 66 is Lax, and a framed page never sees
 * it. A first-party page load re-sets it as SameSite=None, once, marked by
 * a second cookie so later loads leave it alone. The session's own expiry
 * stays in the table; the cookie's lifetime only bounds when it is sent.
 */
export const SESSION_UPGRADED = "session_none";

export function sessionUpgrade(request: Request, sessionDays: number): string[] | null {
  const url = new URL(request.url);
  if (url.protocol !== "https:" || request.method !== "GET") return null;
  if (request.headers.get("sec-fetch-dest") !== "document") return null;
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return null;
  const cookies = new Map<string, string>();
  for (const part of (request.headers.get("cookie") ?? "").split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0) cookies.set(part.slice(0, i), part.slice(i + 1));
  }
  const value = cookies.get("session");
  if (!value || cookies.has(SESSION_UPGRADED)) return null;
  const age = sessionDays * 86400;
  return [
    `session=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=None`,
    `${SESSION_UPGRADED}=1; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=None`,
  ];
}
