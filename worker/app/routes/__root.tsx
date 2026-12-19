import type { QueryClient } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Outlet, Scripts, useLocation, useRouter } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import appCss from "../app.css?url";
import { AgentDialogProvider } from "../components/AgentDialog";
import { AskProvider } from "../components/Ask";
import { BackSwipe } from "../components/BackSwipe";
import { ContextMenuProvider } from "../components/ContextMenu";
import { Feedback } from "../components/Feedback";
import { Shell } from "../components/Shell";
import { SnackbarProvider } from "../components/Snackbar";
import { startEmbedContext } from "../lib/embedContext";
import { installFramedLinks } from "../lib/framed";
import { Link } from "../lib/nav";
import { afterWrite, sessionQuery } from "../lib/queries";
import { useArrivalSettles } from "../lib/arrival";
import { RAIL_SCRIPT } from "../lib/rail";
import { THEME_SCRIPT, printInLight } from "../lib/theme";
import { isRootPath } from "../lib/urls";

// The document and the shell (plans/11). The viewer and the rail load here
// once and change only when a write changes them (lib/queries.ts).

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  loader: ({ context }) => context.queryClient.fetchQuery(sessionQuery),
  staleTime: Infinity,
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "color-scheme", content: "light dark" },
      { name: "theme-color", media: "(prefers-color-scheme: light)", content: "#eceee4" },
      { name: "theme-color", media: "(prefers-color-scheme: dark)", content: "#121511" },
      { title: "Menagerie" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      // Icons from scripts/brand-images.mjs: the SVG for browsers that take it, the ICO for the rest.
      { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "preload", href: "/fonts/InstrumentSans.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
      { rel: "preload", href: "/fonts/LibreBaskerville-Regular.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
      { rel: "preload", href: "/fonts/LibreBaskerville-Italic.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
    ],
    scripts: [{ children: THEME_SCRIPT }, { children: RAIL_SCRIPT }],
  }),
  shellComponent: Document,
  component: App,
  errorComponent: ErrorPage,
  notFoundComponent: () => <ErrorPage error={{ status: 404 }} />,
});

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body className="min-h-screen antialiased">
        {children}
        <Scripts />
      </body>
    </html>
  );
}

// Pages that carry the reduced band: the name only (plans/11). Lab pages
// are full-window experiments and carry no shell at all.
const BARE = new Set(["/login"]);

function App() {
  const { pathname } = useLocation();
  const session = Route.useLoaderData();
  const router = useRouter();
  const queryClient = useQueryClient();
  // An embedding host hears what is on screen, and links that would navigate a frame open a new tab (plans/67).
  useEffect(() => startEmbedContext(router.history), [router]);
  useEffect(() => installFramedLinks(() => void afterWrite(queryClient, router, "all")), [queryClient, router]);
  useArrivalSettles(router.history);
  useEffect(printInLight, []);
  return (
    <SnackbarProvider>
      <AskProvider>
        <ContextMenuProvider>
          <AgentDialogProvider>
          {pathname.startsWith("/lab/") || pathname === "/share" || pathname === "/panel" ? (
            <Outlet />
          ) : (
            <Shell me={session.me} nav={session.nav} bare={BARE.has(pathname)}>
              <Outlet />
            </Shell>
          )}
          <BackSwipe enabled={!isRootPath(pathname)} />
          {session.feedback && <Feedback relay={session.feedbackRelay} />}
          </AgentDialogProvider>
        </ContextMenuProvider>
      </AskProvider>
    </SnackbarProvider>
  );
}

function ErrorPage({ error }: { error: unknown }) {
  const status = (error as { status?: number } | null)?.status;
  let message = "Error";
  let details = "Something went wrong.";
  if (status === 404) {
    message = "Not found";
    details = "There is nothing at this address, or you do not have access to it.";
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
