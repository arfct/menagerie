import { Form, isRouteErrorResponse, Link, Links, Meta, Outlet, Scripts, ScrollRestoration, useRouteLoaderData } from "react-router";
import type { Route } from "./+types/root";
import { apiCall, envOf } from "./lib/api.server";
import type { Person } from "./lib/types";
import "./app.css";

export async function loader({ request, context }: Route.LoaderArgs) {
  const me = await apiCall<Person>(context, request, "/me");
  const env = envOf(context);
  return { me: me.ok ? me.data : null, renderOrigin: env.RENDER_ORIGIN, devLogin: env.DEV_LOGIN === "1" };
}

export function useRoot() {
  return useRouteLoaderData<typeof loader>("root");
}

export const links: Route.LinksFunction = () => [];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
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

export default function App({ loaderData }: Route.ComponentProps) {
  const me = loaderData.me;
  return (
    <>
      <header className="border-b" style={{ borderColor: "var(--line)" }}>
        <nav className="mx-auto flex max-w-3xl items-center gap-4 px-4 py-3 text-sm">
          <Link to="/" className="font-semibold no-underline">Collections</Link>
          {me ? (
            <>
              <Link to="/saved" className="muted">Saved</Link>
              <Link to="/new" className="muted">New list</Link>
              <span className="grow" />
              <Link to={`/p/${me.handle}`} className="muted">@{me.handle}</Link>
              <Link to="/settings" className="muted">Settings</Link>
              <Form method="post" action="/logout"><button className="btn btn-sm" type="submit">Sign out</button></Form>
            </>
          ) : (
            <>
              <span className="grow" />
              <Link to="/login" className="btn btn-sm">Sign in</Link>
            </>
          )}
        </nav>
      </header>
      <Outlet />
    </>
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
    <main className="mx-auto max-w-2xl p-4">
      <h1 className="text-xl font-semibold">{message}</h1>
      <p className="mt-2 muted">{details}</p>
      <p className="mt-4"><Link to="/">Home</Link></p>
    </main>
  );
}
