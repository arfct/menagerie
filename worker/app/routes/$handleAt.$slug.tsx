import { createFileRoute } from "@tanstack/react-router";
import { CollectionPage } from "../components/CollectionPage";
import { collectionSearch } from "../components/modes/context";
import { collectionHead } from "../lib/meta";
import { collectionQuery, collectionsQuery } from "../lib/queries";

// /@{handle}/{slug}: the collection page in its readable form (plans/10).
// Works logged out for link and public grants, carries OpenGraph tags and
// h-feed markup, and adds noindex for link grants (plans/03, plans/05).

export const Route = createFileRoute("/$handleAt/$slug")({
  validateSearch: collectionSearch,
  // The list reloads for a new tag, token, or order, not for a view or the edit flag.
  loaderDeps: ({ search }) => ({ tag: search.tag ?? null, token: search.token ?? null, sort: search.sort ?? null }),
  loader: async ({ context, params, deps, location }) => {
    const base = `/${params.handleAt}/${params.slug}`;
    const rest = location.pathname.startsWith(`${base}/`) ? location.pathname.slice(base.length + 1) : "";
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
