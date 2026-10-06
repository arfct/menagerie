import { Link as RouterLink, useLocation as useRouterLocation, useRouter, type LinkProps } from "@tanstack/react-router";
import type { ComponentProps, ReactNode } from "react";

// Addresses as strings (plans/10 names them that way) over TanStack
// Router's typed navigation: a Link takes a path with its query, and go()
// does the same from code.

/** A path with its query and hash, split as the router wants them. */
export function splitHref(href: string): { to: string; search: Record<string, string>; hash?: string } {
  const [beforeHash, hash] = href.split("#", 2);
  const [to, query] = (beforeHash ?? "").split("?", 2);
  const search: Record<string, string> = {};
  if (query) for (const [k, v] of new URLSearchParams(query)) search[k] = v;
  return { to: to || "/", search, hash };
}

type Props = Omit<ComponentProps<"a">, "href"> & {
  to: string;
  replace?: boolean;
  viewTransition?: boolean;
  /** Keeps the scroll position, as for a filter that re-sorts the same page. */
  preventScrollReset?: boolean;
  prefetch?: "intent" | "none";
  children?: ReactNode;
};

/** A query or hash on its own names the current page. */
function useAbsolute(to: string): string {
  const { pathname } = useRouterLocation();
  return to.startsWith("?") || to.startsWith("#") ? `${pathname}${to}` : to;
}

export function Link({ to, replace, viewTransition, preventScrollReset, prefetch, ...rest }: Props) {
  const { to: path, search, hash } = splitHref(useAbsolute(to));
  const props = {
    ...rest,
    to: path as LinkProps["to"],
    search,
    hash,
    replace,
    viewTransition,
    resetScroll: preventScrollReset ? false : undefined,
    preload: prefetch === "none" ? false : undefined,
  } as unknown as LinkProps;
  return <RouterLink {...props} />;
}

export interface GoOptions {
  replace?: boolean;
  viewTransition?: boolean;
  preventScrollReset?: boolean;
}

/** Navigates to a path, or back one step with -1. */
export function useGo() {
  const router = useRouter();
  return (to: string | -1, opts: GoOptions = {}) => {
    if (to === -1) {
      router.history.back();
      return Promise.resolve();
    }
    const here = router.state.location.pathname;
    const { to: path, search, hash } = splitHref(to.startsWith("?") || to.startsWith("#") ? `${here}${to}` : to);
    return router.navigate({ to: path as never, search: search as never, hash, replace: opts.replace, viewTransition: opts.viewTransition, resetScroll: opts.preventScrollReset ? false : undefined });
  };
}

/** The current path and query string. */
export function useHere(): { pathname: string; search: string } {
  const loc = useRouterLocation();
  return { pathname: loc.pathname, search: loc.searchStr };
}
