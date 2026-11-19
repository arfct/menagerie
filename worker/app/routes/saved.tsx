import { createFileRoute } from "@tanstack/react-router";
import { CollectionPage } from "../components/CollectionPage";
import { collectionSearch } from "../components/modes/context";
import { titleHead } from "../lib/meta";
import { Link } from "../lib/nav";
import { collectionsQuery, savedQuery } from "../lib/queries";
import { markWordsFor, typeKey, typeMeta, type CollectionSummary } from "../lib/types";

// Saved is a collection (plans/10, Structure): the same page as any list,
// plus a chip per type the person has saved anything of.

export const Route = createFileRoute("/saved")({
  validateSearch: collectionSearch,
  loaderDeps: ({ search }) => ({ tag: search.tag ?? null, sort: search.sort ?? null }),
  loader: async ({ context, deps }) => {
    const [data, lists] = await Promise.all([context.queryClient.fetchQuery(savedQuery(deps.tag, deps.sort)), context.queryClient.fetchQuery(collectionsQuery)]);
    return { ...data, collections: [data.collection as CollectionSummary, ...lists.collections.filter((c) => c.kind !== "saved")] };
  },
  head: () => titleHead("Saved · Menagerie"),
  component: Saved,
});

function Saved() {
  const data = Route.useLoaderData();
  const { type, mark } = Route.useSearch();
  const counts = new Map<string, number>();
  for (const i of data.collection.items) counts.set(typeKey(i.entity), (counts.get(typeKey(i.entity)) ?? 0) + 1);
  const types = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  // The types saved, as a filter set in type: the selected one in green.
  const chips = types.length > 1 ? (
    <nav className="filter-strip mt-5 flex gap-x-6 gap-y-2 expanded:flex-wrap" aria-label="Type">
      <Link to="/saved" className="type-filter" aria-current={!type ? "true" : undefined}>All</Link>
      {types.map(([k, n]) => {
        const [media_type, subtype] = k.split(";");
        const m = typeMeta({ media_type: media_type!, subtype: subtype ?? null });
        return <Link key={k} to={`/saved?type=${encodeURIComponent(k)}`} className="type-filter" aria-current={type === k ? "true" : undefined}>{m.plural} {n}</Link>;
      })}
    </nav>
  ) : null;
  // Where you stand with them (plans/25): Want, Done, Own, Liked across types; the type's own words once one is chosen.
  const KINDS = ["want", "done", "own", "like"] as const;
  const chosen = KINDS.find((k) => k === mark) ?? null;
  const [tm, ts] = (type ?? "").split(";");
  const words = type ? markWordsFor({ media_type: tm!, subtype: ts || null }) : null;
  const name = (k: (typeof KINDS)[number]) => (k === "like" ? "Liked" : words ? words[k]?.label ?? null : { want: "Want", done: "Done", own: "Own" }[k]);
  const inView = data.collection.items.filter((i) => !type || typeKey(i.entity) === type);
  const markCounts = KINDS.map((k) => [k, inView.filter((i) => Boolean(i.marks?.[k])).length] as const).filter(([k, n]) => n > 0 && name(k));
  const here = (k: string | null) => {
    const q = new URLSearchParams();
    if (type) q.set("type", type);
    if (k) q.set("mark", k);
    return q.size ? `/saved?${q}` : "/saved";
  };
  const marks = markCounts.length ? (
    <nav className="filter-strip mt-3 flex gap-x-6 gap-y-2 expanded:flex-wrap" aria-label="Marks">
      {markCounts.map(([k, n]) => <Link key={k} to={here(chosen === k ? null : k)} className="type-filter" aria-current={chosen === k ? "true" : undefined}>{name(k)} {n}</Link>)}
    </nav>
  ) : null;
  return <CollectionPage data={data} collections={data.collections} typeFilter={type ?? null} markFilter={chosen} chips={<>{chips}{marks}</>} />;
}
