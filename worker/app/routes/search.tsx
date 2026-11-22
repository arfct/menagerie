import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Avatar } from "../components/Avatar";
import { CollectionCard } from "../components/Cards";
import { Thumb } from "../components/Cover";
import { LoadMore } from "../components/LoadMore";
import { searchView, useEmbedContext } from "../lib/embedContext";
import { titleHead } from "../lib/meta";
import { Link, useGo } from "../lib/nav";
import { searchQuery } from "../lib/queries";
import { describeEntity, typeMeta, type CollectionSummary, type Person } from "../lib/types";
import { entityPath, personPath } from "../lib/urls";
import { useRoot } from "../lib/session";
import { search, type SearchHit, type SearchSection } from "../server/pages";

// Search (plans/09; issue #120): collections, then one section per type in
// the order of each type's best match, then people. Each section shows five
// and a More link that narrows the page to that section, which then pages
// on. What the API returns is what the viewer reaches; an empty result
// shows nothing.

const FIRST = 5;

export const Route = createFileRoute("/search")({
  validateSearch: (s: Record<string, unknown>) => ({
    q: typeof s.q === "string" && s.q ? s.q : undefined,
    in: typeof s.in === "string" && s.in ? s.in : undefined,
  }),
  loaderDeps: ({ search }) => ({ q: (search.q ?? "").trim(), within: search.in }),
  loader: ({ context, deps }) => context.queryClient.fetchQuery(searchQuery(deps.q, deps.within)),
  head: ({ loaderData }) => titleHead(loaderData?.q ? `${loaderData.q} · Search` : "Search · Menagerie"),
  component: Search,
});

function Search() {
  const data = Route.useLoaderData();
  const go = useGo();
  // What an embedding host is told (plans/67): the query, then what the page shows first.
  const shown = data.within ? Infinity : FIRST;
  useEmbedContext(searchView(data.q, (data.collections?.items ?? []).slice(0, shown).map((c) => ({ id: c.id, name: c.title })), data.sections.flatMap((s) => s.items.slice(0, shown)).map((h) => ({ id: h.entity.id, name: h.entity.title ?? typeMeta(h.entity).label }))));
  const live = (value: string) => go(value.trim() ? `/search?q=${encodeURIComponent(value)}` : "/search", { replace: true, preventScrollReset: true });
  return (
    <main className="page">
      <h1 className="sr-only">{data.q ? `Results for ${data.q}` : "Search"}</h1>
      {/* On desktop the column's field searches as you type; on a phone this one does. */}
      <form className="max-w-2xl expanded:hidden" role="search" onSubmit={(e) => { e.preventDefault(); live(String(new FormData(e.currentTarget).get("q") ?? "")); }}>
        <input className="field" name="q" type="search" defaultValue={data.q} placeholder="Search your things and collections" aria-label="Search" autoFocus={!data.q} onChange={(e) => live(e.target.value)} />
      </form>
      {data.within ? <OneSection key={`${data.q}\u0000${data.within}`} {...data} within={data.within} /> : <AllSections {...data} />}
    </main>
  );
}

type Data = { q: string; within?: string; collections: { items: CollectionSummary[]; total: number; next: string | null } | null; sections: SearchSection[]; people: Person[] };

function More({ q, within }: { q: string; within: string }) {
  return <Link to={`/search?q=${encodeURIComponent(q)}&in=${encodeURIComponent(within)}`} className="btn btn-text mt-1 -ml-3">More</Link>;
}

/** Five of each section, each with More when it holds more. */
function AllSections({ q, collections, sections, people }: Data) {
  return (
    <>
      {collections && collections.items.length > 0 && (
        <section className="mt-6 expanded:mt-2">
          <h2 className="type-label mb-3">Collections</h2>
          <Collections items={collections.items.slice(0, FIRST)} />
          {collections.total > FIRST && <More q={q} within="collections" />}
        </section>
      )}
      {sections.map((s) => (
        <section key={s.type} className="mt-8">
          <Things section={s} hits={s.items.slice(0, FIRST)} />
          {s.total > FIRST && <More q={q} within={s.type} />}
        </section>
      ))}
      {people.length > 0 && (
        <section className="mt-8">
          <h2 className="type-label mb-3">People</h2>
          <People items={people.slice(0, FIRST)} />
          {people.length > FIRST && <More q={q} within="people" />}
        </section>
      )}
    </>
  );
}

/** One section, all of it, the next page loaded at the foot. */
function OneSection({ q, within, collections, sections, people }: Data & { within: string }) {
  const first = sections[0];
  const [extra, setExtra] = useState<{ hits: SearchHit[]; lists: CollectionSummary[]; next: string | null }>({ hits: [], lists: [], next: first?.next ?? collections?.next ?? null });
  const [busy, setBusy] = useState(false);
  const onMore = async () => {
    if (!extra.next) return;
    setBusy(true);
    try {
      const page = await search({ data: { q, within, cursor: extra.next } });
      setExtra((x) => ({
        hits: [...x.hits, ...(page.sections[0]?.items ?? [])],
        lists: [...x.lists, ...(page.collections?.items ?? [])],
        next: page.sections[0]?.next ?? page.collections?.next ?? null,
      }));
    } finally {
      setBusy(false);
    }
  };
  const footer = <LoadMore hasMore={Boolean(extra.next)} busy={busy} onMore={() => void onMore()} />;
  if (within === "people") {
    return people.length > 0 ? <section className="mt-6 expanded:mt-2"><h2 className="type-label mb-3">People</h2><People items={people} /></section> : null;
  }
  if (within === "collections") {
    const items = [...(collections?.items ?? []), ...extra.lists];
    return items.length > 0 ? <section className="mt-6 expanded:mt-2"><h2 className="type-label mb-3">Collections</h2><Collections items={items} />{footer}</section> : null;
  }
  if (!first) return null;
  return <section className="mt-6 expanded:mt-2"><Things section={first} hits={[...first.items, ...extra.hits]} />{footer}</section>;
}

function Collections({ items }: { items: CollectionSummary[] }) {
  const root = useRoot();
  return <ul className="grid-cards">{items.map((c) => <li key={c.id}><CollectionCard c={c} viewerId={root.me?.id} /></li>)}</ul>;
}

/** Each group is one type, and its heading says it; a row shows the note that matched, else its subtitle (plans/20, 35), never the type again. */
function Things({ section, hits }: { section: SearchSection; hits: SearchHit[] }) {
  const label = section.items[0] ? typeMeta(section.items[0].entity).plural : section.type;
  return (
    <>
      <h2 className="type-label mb-3">{label}</h2>
      <ul className="flex flex-col">
        {hits.map(({ entity: e, note }) => {
          const words = describeEntity(e);
          const line = note ?? words.subtitle;
          return (
            <li key={e.id}><Link to={entityPath(e)} className="row-item specimen !items-center"><Thumb entity={e} size={48} rounded="rounded-squircle-md" /><span className="min-w-0 grow"><span className="title-medium block truncate">{words.title ?? typeMeta(e).label}</span>{line && <span className="label-medium muted block truncate">{line}</span>}</span></Link></li>
          );
        })}
      </ul>
    </>
  );
}

function People({ items }: { items: Person[] }) {
  return (
    <ul className="flex flex-col">
      {items.map((p) => (
        <li key={p.id}><Link to={personPath(p.handle)} className="row-item specimen !items-center"><Avatar person={p} size={40} /><span className="min-w-0 grow"><span className="title-medium block truncate">{p.display_name}</span><span className="label-medium muted">@{p.handle}</span></span></Link></li>
      ))}
    </ul>
  );
}
