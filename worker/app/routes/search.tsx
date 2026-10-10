import { createFileRoute } from "@tanstack/react-router";
import { Avatar } from "../components/Avatar";
import { CollectionCard } from "../components/Cards";
import { Thumb } from "../components/Cover";
import { titleHead } from "../lib/meta";
import { Link, useGo } from "../lib/nav";
import { searchQuery } from "../lib/queries";
import { describeEntity, typeMeta, type Entity } from "../lib/types";
import { personPath } from "../lib/urls";
import { useRoot } from "../lib/session";

// Search (plans/09): results in sections, lists, then one section per type,
// then people. Everything shown passes roleFor on the API side.

export const Route = createFileRoute("/search")({
  validateSearch: (s: Record<string, unknown>) => ({ q: typeof s.q === "string" && s.q ? s.q : undefined }),
  loaderDeps: ({ search }) => ({ q: (search.q ?? "").trim() }),
  loader: ({ context, deps }) => context.queryClient.fetchQuery(searchQuery(deps.q)),
  head: ({ loaderData }) => titleHead(loaderData?.q ? `${loaderData.q} · Search` : "Search · Menagerie"),
  component: Search,
});

function Search() {
  const { q, lists, entities, people } = Route.useLoaderData();
  const root = useRoot();
  const byType = new Map<string, Entity[]>();
  for (const e of entities) {
    const k = typeMeta(e).plural;
    byType.set(k, [...(byType.get(k) ?? []), e]);
  }
  const empty = q && lists.length === 0 && entities.length === 0 && people.length === 0;
  const go = useGo();
  const live = (value: string) => go(value.trim() ? `/search?q=${encodeURIComponent(value)}` : "/search", { replace: true, preventScrollReset: true });
  return (
    <main className="page">
      <h1 className="sr-only">{q ? `Results for ${q}` : "Search"}</h1>
      {/* On desktop the column's field searches as you type; on a phone this one does. */}
      <form className="max-w-2xl expanded:hidden" role="search" onSubmit={(e) => { e.preventDefault(); live(String(new FormData(e.currentTarget).get("q") ?? "")); }}>
        <input className="field" name="q" type="search" defaultValue={q} placeholder="Search your things and collections" aria-label="Search" autoFocus={!q} onChange={(e) => live(e.target.value)} />
      </form>
      {empty && <p className="body-large muted mt-2 expanded:mt-0">Nothing matched.</p>}
      {lists.length > 0 && (
        <section className="mt-6 expanded:mt-2">
          <h2 className="type-label mb-3">Collections</h2>
          <ul className="grid-cards">{lists.slice(0, 5).map((c) => <li key={c.id}><CollectionCard c={c} viewerId={root.me?.id} /></li>)}</ul>
        </section>
      )}
      {/* Each group is one type, and its heading says it; a row shows its subtitle (plans/20, 35), never the type again. */}
      {[...byType.entries()].map(([label, items]) => (
        <section key={label} className="mt-8">
          <h2 className="type-label mb-3">{label}</h2>
          <ul className="flex flex-col">
            {items.slice(0, 5).map((e) => {
              const words = describeEntity(e);
              return (
                <li key={e.id}><Link to={`/e/${e.id}`} className="row-item specimen !items-center"><Thumb entity={e} size={48} rounded="rounded-squircle-md" /><span className="min-w-0 grow"><span className="title-medium block truncate">{words.title ?? typeMeta(e).label}</span>{words.subtitle && <span className="label-medium muted block truncate">{words.subtitle}</span>}</span></Link></li>
              );
            })}
          </ul>
        </section>
      ))}
      {people.length > 0 && (
        <section className="mt-8">
          <h2 className="type-label mb-3">People</h2>
          <ul className="flex flex-col">
            {people.slice(0, 5).map((p) => (
              <li key={p.id}><Link to={personPath(p.handle)} className="row-item specimen !items-center"><Avatar person={p} size={40} /><span className="min-w-0 grow"><span className="title-medium block truncate">{p.display_name}</span><span className="label-medium muted">@{p.handle}</span></span></Link></li>
            ))}
          </ul>
        </section>
      )}
      {!q && <p className="body-large muted mt-6 expanded:mt-0">Search your collections, the things in them, and people.</p>}
    </main>
  );
}
