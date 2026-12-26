import { createFileRoute } from "@tanstack/react-router";
import { CollectionPage } from "../components/CollectionPage";
import { collectionSearch } from "../components/modes/context";
import { collectionHead } from "../lib/meta";
import { collectionQuery, collectionsQuery } from "../lib/queries";
import { openByKey } from "../server/collections";

// /@{handle}/{slug}: the collection page in its readable form (plans/10).
// Works logged out for link and public grants, carries OpenGraph tags and
// h-feed markup, and adds noindex for link grants (plans/03, plans/05).
// ?key= opens it by link (plans/68): exchanged before anything loads.

/** What follows the collection's own path: an open item or a mode. */
const restOf = (params: { handleAt: string; slug: string }, pathname: string) => {
  const base = `/${params.handleAt}/${params.slug}`;
  return pathname.startsWith(`${base}/`) ? pathname.slice(base.length + 1) : "";
};

export const Route = createFileRoute("/$handleAt/$slug")({
  validateSearch: collectionSearch,
  // The list reloads for a new tag, token, or order, not for a view or the edit flag.
  loaderDeps: ({ search }) => ({ tag: search.tag ?? null, token: search.token ?? null, sort: search.sort ?? null }),
  beforeLoad: async ({ params, search, location }) => {
    // A token still in the address after hydration means the browser keeps no cookie, so only the server asks about one.
    const key = search.key ?? (typeof document === "undefined" ? search.token : undefined);
    if (key) await openByKey({ data: { ...params, rest: restOf(params, location.pathname), search: location.searchStr, key, exchanged: !search.key } });
  },
  loader: async ({ context, params, deps, location }) => {
    const rest = restOf(params, location.pathname);
    const [data, lists] = await Promise.all([
      context.queryClient.fetchQuery(collectionQuery(params.handleAt, params.slug, deps.tag, deps.token, rest, deps.sort)),
      context.queryClient.fetchQuery(collectionsQuery),
    ]);
    return { ...data, collections: lists.collections };
  },
  head: ({ loaderData, matches }) => collectionHead(loaderData, matches),
  component: Collection,
});

function Collection() {
  const data = Route.useLoaderData();
  return <CollectionPage data={data} collections={data.collections} />;
}
