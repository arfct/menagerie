import { createFileRoute } from "@tanstack/react-router";
import { CollectionPage } from "../components/CollectionPage";
import { collectionSearch } from "../components/modes/context";
import { titleHead } from "../lib/meta";
import { Link } from "../lib/nav";
import { collectionsQuery, savedQuery } from "../lib/queries";
import { typeKey, typeMeta, type CollectionSummary } from "../lib/types";

// Saved is a collection (plans/10, Structure): the same page as any list,
// plus a chip per type the person has saved anything of.

export const Route = createFileRoute("/saved")({
  validateSearch: collectionSearch,
  loaderDeps: ({ search }) => ({ tag: search.tag ?? null }),
  loader: async ({ context, deps }) => {
    const [data, lists] = await Promise.all([context.queryClient.fetchQuery(savedQuery(deps.tag)), context.queryClient.fetchQuery(collectionsQuery)]);
    return { ...data, collections: [data.collection as CollectionSummary, ...lists.collections.filter((c) => c.kind !== "saved")] };
  },
  head: () => titleHead("Saved · Menagerie"),
  component: Saved,
});

function Saved() {
  const data = Route.useLoaderData();
  const { type } = Route.useSearch();
  const counts = new Map<string, number>();
  for (const i of data.collection.items) counts.set(typeKey(i.entity), (counts.get(typeKey(i.entity)) ?? 0) + 1);
  const types = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  // The types saved, as a filter set in type: the selected one in green.
  const chips = types.length > 1 ? (
    <nav className="mt-5 flex flex-wrap gap-x-6 gap-y-2" aria-label="Type">
      <Link to="/saved" className="type-filter" aria-current={!type ? "true" : undefined}>All</Link>
      {types.map(([k, n]) => {
        const [media_type, subtype] = k.split(";");
        const m = typeMeta({ media_type: media_type!, subtype: subtype ?? null });
        return <Link key={k} to={`/saved?type=${encodeURIComponent(k)}`} className="type-filter" aria-current={type === k ? "true" : undefined}>{m.plural} {n}</Link>;
      })}
    </nav>
  ) : null;
  return <CollectionPage data={data} collections={data.collections} typeFilter={type ?? null} chips={chips} />;
}
