import { useEffect } from "react";
import { isRouteErrorResponse, Link, Links, Meta, Outlet, Scripts, ScrollRestoration, useLocation, useRevalidator, useRouteLoaderData, type ShouldRevalidateFunctionArgs } from "react-router";
import type { Route } from "./+types/root";
import { BackSwipe } from "./components/BackSwipe";
import { Shell } from "./components/Shell";
import { AskProvider } from "./components/Ask";
import { ContextMenuProvider } from "./components/ContextMenu";
import { SnackbarProvider } from "./components/Snackbar";
import { apiCall, envOf } from "./lib/api.server";
import { setRefresher } from "./lib/cache";
import { THEME_SCRIPT } from "./lib/theme";
import type { Person } from "./lib/types";
import { isRootPath } from "./lib/urls";
import "./app.css";

export async function loader({ request, context }: Route.LoaderArgs) {
  // The rail lists the person's own collections; /me/nav is one statement, so it rides along on every page.
  const [me, nav] = await Promise.all([apiCall<Person>(context, request, "/me"), apiCall<{ collections: NavCollection[] }>(context, request, "/me/nav")]);
  const env = envOf(context);
  return { me: me.ok ? me.data : null, nav: nav.ok ? nav.data.collections : [], origin: env.PUBLIC_ORIGIN, renderOrigin: env.RENDER_ORIGIN, devLogin: env.DEV_LOGIN === "1" };
}

/**
 * The viewer and the rail change only when someone writes, so root reloads
 * after a submission or an explicit refresh, not on every navigation or
 * filter (plans/17).
 */
export function shouldRevalidate({ formMethod, currentUrl, nextUrl, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  if (formMethod || currentUrl.href === nextUrl.href) return defaultShouldRevalidate;
  return false;
}

/** A collection as the rail lists it (GET /me/nav). */
export interface NavCollection { id: string; title: string; kind: string; slug: string | null; item_type: string | null; item_subtype: string | null; updated_at: string }

export function useRoot() {
  return useRouteLoaderData<typeof loader>("root");
}

export const links: Route.LinksFunction = () => [
  // Icons from scripts/brand-images.mjs: the SVG for browsers that take it, the ICO for the rest.
  { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
  { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
  { rel: "manifest", href: "/manifest.webmanifest" },
  { rel: "preload", href: "/fonts/InstrumentSans.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
  { rel: "preload", href: "/fonts/LibreBaskerville-Italic.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="color-scheme" content="light dark" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#eceee4" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#121511" />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <Meta />
        <Links />
      </head>
      <body className="min-h-screen antialiased">
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

// Pages that carry the reduced band: the name only (plans/11). Lab pages
// are full-window experiments and carry no shell at all.
const BARE = new Set(["/login"]);

export default function App({ loaderData }: Route.ComponentProps) {
  const { pathname } = useLocation();
  // Background refreshes of remembered pages go through the router's own revalidation.
  const { revalidate } = useRevalidator();
  useEffect(() => {
    setRefresher(revalidate);
    return () => setRefresher(null);
  }, [revalidate]);
  return (
    <SnackbarProvider>
      <AskProvider>
        <ContextMenuProvider>
          {pathname.startsWith("/lab/") || pathname === "/share" ? (
            <Outlet />
          ) : (
            <Shell me={loaderData.me} nav={loaderData.nav} bare={BARE.has(pathname)}>
              <Outlet />
            </Shell>
          )}
          <BackSwipe enabled={!isRootPath(pathname)} />
        </ContextMenuProvider>
      </AskProvider>
    </SnackbarProvider>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Error";
  let details = "Something went wrong.";
  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "Not found" : `Error ${error.status}`;
    details = error.status === 404 ? "There is nothing at this address, or you do not have access to it." : error.statusText || details;
  } else if (import.meta.env.DEV && error instanceof Error) {
    details = error.message;
  }
  return (
    <main className="page max-w-2xl">
      <h1 className="headline-medium">{message}</h1>
      <p className="body-large muted mt-2">{details}</p>
      <p className="mt-6"><Link to="/collections" className="btn btn-tonal">Collections</Link></p>
    </main>
  );
}
