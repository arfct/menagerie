import { renderToString } from "react-dom/server";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

// Server-renders app components inside a router and a query client, as a
// page is rendered, for tests that read the markup. Server functions are
// stand-ins here (tests/stubs/react-start.ts), so a component that calls one
// while rendering fails loudly.

export const ORIGIN = "https://menagerie.fyi/";

export async function render(node: () => ReactNode, session: Record<string, unknown> = {}): Promise<string> {
  const root = createRootRoute({ loader: () => ({ me: null, origin: ORIGIN, ...session }), component: node });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/"] }) });
  await router.load();
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
