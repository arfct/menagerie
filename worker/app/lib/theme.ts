export type Theme = "system" | "light" | "dark";

/** Runs in <head> before paint: applies the stored choice through data-theme (plans/09, Color). */
export const THEME_SCRIPT = `(function(){try{var d=document.documentElement,t=localStorage.getItem("theme");if(t==="light"||t==="dark")d.dataset.theme=t;if(localStorage.getItem("surface")==="neutral")d.dataset.surface="neutral";}catch(e){}})();`;

export type Surface = "tinted" | "neutral";

export const serverSurface = (): Surface => "tinted";

/** The viewer's background setting (plans/71): the theme's tint, or neutral on every page. */
export function readSurface(): Surface {
  try {
    return localStorage.getItem("surface") === "neutral" ? "neutral" : "tinted";
  } catch {
    return "tinted";
  }
}

export function applySurface(surface: Surface) {
  try {
    if (surface === "neutral") localStorage.setItem("surface", "neutral");
    else localStorage.removeItem("surface");
  } catch {
    // Storage may be blocked; the attribute still applies for this page.
  }
  if (surface === "neutral") document.documentElement.dataset.surface = "neutral";
  else delete document.documentElement.dataset.surface;
  window.dispatchEvent(new Event("themechange"));
}

/**
 * A page that asks for the neutral background while it shows, as a collection whose colors must read true
 * (plans/71). Kept apart from the viewer's own setting, which it never changes. Returns the undo.
 */
export function holdNeutralPage(): () => void {
  const d = document.documentElement;
  d.dataset.pageSurface = "neutral";
  window.dispatchEvent(new Event("themechange"));
  return () => {
    delete d.dataset.pageSurface;
    window.dispatchEvent(new Event("themechange"));
  };
}

/** For useSyncExternalStore: re-reads on our own themechange event and on storage from another tab. */
export function subscribeTheme(cb: () => void): () => void {
  window.addEventListener("themechange", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("themechange", cb);
    window.removeEventListener("storage", cb);
  };
}

export const serverTheme = (): Theme => "system";

export function readTheme(): Theme {
  try {
    const t = localStorage.getItem("theme");
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(theme: Theme) {
  try {
    if (theme === "system") localStorage.removeItem("theme");
    else localStorage.setItem("theme", theme);
  } catch {
    // Storage may be blocked; the attribute still applies for this page.
  }
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  window.dispatchEvent(new Event("themechange"));
}

/** The palette in effect, for renderers that take it as a parameter. */
export function resolvedTheme(): "light" | "dark" {
  if (typeof document === "undefined") return "light";
  const set = document.documentElement.dataset.theme;
  if (set === "light" || set === "dark") return set;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** The page's surface color as a number, for scenes that paint their own floor. */
export function surfaceColor(): number | undefined {
  if (typeof document === "undefined") return undefined;
  const v = getComputedStyle(document.documentElement).getPropertyValue("--md-surface").trim();
  const m = /^#([0-9a-f]{6})$/i.exec(v);
  return m ? parseInt(m[1]!, 16) : undefined;
}

/** Prints in the light palette whatever the screen shows (plans/74): paper is white, and the dark palette's text is pale on it. Returns the cleanup. */
export function printInLight(): () => void {
  const root = document.documentElement;
  let before: string | undefined;
  let printing = false;
  const start = () => {
    if (printing) return;
    printing = true;
    before = root.dataset.theme;
    root.dataset.theme = "light";
    root.dataset.printing = "";
    window.dispatchEvent(new Event("themechange"));
  };
  const end = () => {
    if (!printing) return;
    printing = false;
    if (before === undefined) delete root.dataset.theme;
    else root.dataset.theme = before;
    delete root.dataset.printing;
    window.dispatchEvent(new Event("themechange"));
  };
  window.addEventListener("beforeprint", start);
  window.addEventListener("afterprint", end);
  return () => {
    window.removeEventListener("beforeprint", start);
    window.removeEventListener("afterprint", end);
    end();
  };
}
