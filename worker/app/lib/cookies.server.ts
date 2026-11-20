// Link grants arrive as ?key= on a collection URL and are exchanged once for
// a host-only cookie scoped to that one collection (plans/10, URLs). The
// cookie is read by loaders and forwarded to the API as ?token=.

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

export function tokenQuery(token: string | null, first = true): string {
  return token ? `${first ? "?" : "&"}token=${encodeURIComponent(token)}` : "";
}
