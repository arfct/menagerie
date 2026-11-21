import { useEffect, useState } from "react";

// A page inside another site's frame (plans/66, plans/67). An embedding host
// frames it sandboxed, without top-level navigation, and most sites and both
// sign-in providers refuse to be framed, so links that leave the site, and
// sign-in, open a new tab instead of navigating the frame.

/** Whether the page is inside a frame. False on the server. */
export function isFramed(): boolean {
  return typeof window !== "undefined" && window.parent !== window;
}

/** Whether the page is inside a frame, read after mount so the server's markup and the first render agree. */
export function useFramed(): boolean {
  const [framed, setFramed] = useState(false);
  useEffect(() => setFramed(isFramed()), []);
  return framed;
}

/** A same-origin path that signs in: the sign-in page or a provider's start. */
export function isSignInPath(pathname: string): boolean {
  return pathname === "/login" || pathname.startsWith("/api/auth/");
}

/** Whether a click on this address, from inside a frame, should open a new tab: another site, or sign-in. */
export function opensOutside(href: URL, self: string): boolean {
  if (href.protocol !== "http:" && href.protocol !== "https:") return false;
  return href.origin !== self || isSignInPath(href.pathname);
}

/** Opens sign-in in a new tab, and calls back once when the frame has the focus again. */
export function openSignIn(next: string, onReturn?: () => void): void {
  window.open(`/login?next=${encodeURIComponent(next)}`, "_blank", "noopener");
  if (onReturn) watchReturn(onReturn);
}

function watchReturn(onReturn: () => void) {
  const back = () => {
    if (document.visibilityState === "hidden") return;
    window.removeEventListener("focus", back);
    document.removeEventListener("visibilitychange", back);
    onReturn();
  };
  window.addEventListener("focus", back);
  document.addEventListener("visibilitychange", back);
}

/**
 * Inside a frame, a plain click on a link to another site or to sign-in
 * opens a new tab. Caught before the router's links see the click. Returns
 * the uninstall. onSignIn runs when the frame has the focus back after a
 * sign-in tab, so the session can be read again.
 */
export function installFramedLinks(onSignIn: () => void): () => void {
  if (!isFramed()) return () => {};
  const click = (e: MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a || a.hasAttribute("download") || (a.target && a.target !== "_self")) return;
    let href: URL;
    try {
      href = new URL(a.href, location.href);
    } catch {
      return;
    }
    if (!opensOutside(href, location.origin)) return;
    e.preventDefault();
    e.stopPropagation();
    window.open(href.href, "_blank", "noopener");
    if (isSignInPath(href.pathname) && href.origin === location.origin) watchReturn(onSignIn);
  };
  document.addEventListener("click", click, true);
  return () => document.removeEventListener("click", click, true);
}

/**
 * Inside a frame, whether the browser keeps the person's own cookies from
 * the page until they grant storage access (Safari, and Chrome with
 * third-party cookies off): document.hasStorageAccess() says no.
 */
export function useNeedsStorageAccess(framed: boolean): boolean {
  const [needs, setNeeds] = useState(false);
  useEffect(() => {
    if (!framed || typeof document.hasStorageAccess !== "function") return;
    let live = true;
    document.hasStorageAccess().then(
      (has) => live && setNeeds(!has),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [framed]);
  return needs;
}

/**
 * From a click: ask for storage access and reload with the session it lets
 * through; refused, open sign-in in a new tab. Called synchronously in the
 * click, as the browser requires.
 */
export function signInFromFrame(next: string, onReturn: () => void, needsAccess: boolean): void {
  {
    if (needsAccess && typeof document.requestStorageAccess === "function") {
      document.requestStorageAccess().then(
        () => location.reload(),
        () => openSignIn(next, onReturn),
      );
      return;
    }
    openSignIn(next, onReturn);
  }
}
