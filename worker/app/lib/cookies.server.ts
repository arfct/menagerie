// Link grants arrive as ?key= on a collection URL and are exchanged once for
// a host-only cookie scoped to that one collection (plans/10, URLs). The
// cookie is read by loaders and forwarded to the API as ?token=. A reader
// that keeps no cookies, such as a link-preview crawler, gets the page at
// ?token= instead (plans/68).

export function linkKeyCookieName(collectionId: string): string {
  return `lk_${collectionId}`;
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return null;
}

export function linkKeyFor(request: Request, collectionId: string): string | null {
  return readCookie(request, linkKeyCookieName(collectionId));
}

/** SameSite=None over https, so a framed collection keeps its link key (plans/66). */
export function setLinkKeyCookie(collectionId: string, key: string, secure: boolean): string {
  return `${linkKeyCookieName(collectionId)}=${encodeURIComponent(key)}; Path=/; Max-Age=31536000; HttpOnly; SameSite=${secure ? "None; Secure" : "Lax"}`;
}

/** The query without the link key, under either name. */
function withoutKey(search: string): URLSearchParams {
  const q = new URLSearchParams(search);
  q.delete("key");
  q.delete("token");
  return q;
}

/**
 * Where a collection address carrying a link key goes next (plans/68).
 * `?key=` sets the cookie and moves to `?token=`. There, a reader who sent the
 * cookie back moves to the clean address, and one who did not stays (null)
 * and reads the page with the key in its address. `path` is the collection's
 * readable address with any child path. An admin's session already opens the
 * collection, so theirs goes straight to the clean address with no cookie.
 */
export function keyLanding(request: Request, o: { collectionId: string; admin: boolean; path: string; search: string; key: string; exchanged: boolean }): { href: string; cookie: string | null } | null {
  const q = withoutKey(o.search);
  const at = () => `${o.path}${q.size ? `?${q}` : ""}`;
  if (o.admin || linkKeyFor(request, o.collectionId) === o.key) return { href: at(), cookie: null };
  if (o.exchanged) return null;
  q.set("token", o.key);
  return { href: at(), cookie: setLinkKeyCookie(o.collectionId, o.key, new URL(request.url).protocol === "https:") };
}

export function tokenQuery(token: string | null, first = true): string {
  return token ? `${first ? "?" : "&"}token=${encodeURIComponent(token)}` : "";
}
