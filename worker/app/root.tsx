import { isRouteErrorResponse, Link, Links, Meta, Outlet, Scripts, ScrollRestoration, useLocation, useRouteLoaderData } from "react-router";
import type { Route } from "./+types/root";
import { BackSwipe } from "./components/BackSwipe";
import { Icon } from "./components/Icon";
import { SnackbarProvider } from "./components/Snackbar";
import { NavigationBar, TopBar } from "./components/TopBar";
import { apiCall, envOf } from "./lib/api.server";
import { THEME_SCRIPT } from "./lib/theme";
import type { Person } from "./lib/types";
import { isRootPath } from "./lib/urls";
import "./app.css";

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = await apiCall<Person>(context, request, "/me");
  const env = envOf(context);
  return { me: me.ok ? me.data : null, renderOrigin: env.RENDER_ORIGIN, devLogin: env.DEV_LOGIN === "1" };
}

export function useRoot() {
  return useRouteLoaderData<typeof loader>("root");
}

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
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

// Pages that carry the reduced bar: the mark and Sign in only (plans/09).
const BARE = new Set(["/login"]);

export default function App({ loaderData }: Route.ComponentProps) {
  const me = loaderData.me;
  const { pathname } = useLocation();
  const bare = BARE.has(pathname);
  const signedIn = Boolean(me);
  return (
    <SnackbarProvider>
      {!bare && <TopBar me={me} />}
      <div id="app-main">
        <Outlet />
      </div>
      {signedIn && !bare && <NavigationBar />}
      {signedIn && !bare && !isRootPath(pathname) && (
        <Link to="/add" className="fab sm:hidden" aria-label="Add"><Icon name="add" /></Link>
      )}
      {signedIn && !bare && isRootPath(pathname) && (
        <Link to="/add" className="fab sm:hidden" aria-label="Add"><Icon name="add" /></Link>
      )}
      <BackSwipe enabled={!isRootPath(pathname)} />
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
    <main className="page mx-auto max-w-2xl">
      <h1 className="headline-medium">{message}</h1>
      <p className="body-large muted mt-2">{details}</p>
      <p className="mt-6"><Link to="/" className="btn btn-tonal">Library</Link></p>
    </main>
  );
}
