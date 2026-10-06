import { Form, Link, redirect, useNavigate } from "react-router";
import type { Route } from "./+types/search";
import { Avatar } from "../components/Avatar";
import { CollectionCard } from "../components/Cards";
import { Thumb } from "../components/Cover";
import { apiCall } from "../lib/api.server";
import { cached } from "../lib/cache";
import { typeMeta, type CollectionSummary, type Entity, type Person } from "../lib/types";
import { personPath } from "../lib/urls";
import { useRoot } from "../root";

// Search (plans/09): results in sections, lists, then one section per type,
// then people. Everything shown passes roleFor on the API side.

export function meta({ data }: Route.MetaArgs) {
  return [{ title: data?.q ? `${data.q} · Search` : "Search · Menagerie" }];
}

export async function clientLoader({ request, serverLoader }: Route.ClientLoaderArgs) {
  return cached("search", request, serverLoader);
}
// During hydration serverLoader hands back the server-rendered data without a request, which seeds the memory.
clientLoader.hydrate = true as const;

export async function loader({ request, context }: Route.LoaderArgs) {
  const q = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  const me = await apiCall(context, request, "/me");
  if (!me.ok) throw redirect(`/login?next=${encodeURIComponent(`/search?q=${q}`)}`);
  if (!q) return { q, lists: [], entities: [], people: [] };
  const [mine, entities, people] = await Promise.all([
    apiCall<{ items: CollectionSummary[] }>(context, request, "/collections"),
    apiCall<{ items: Entity[] }>(context, request, `/entities/search?q=${encodeURIComponent(q)}`),
    apiCall<{ items: Person[] }>(context, request, `/people?q=${encodeURIComponent(q)}`),
  ]);
  const needle = q.toLowerCase();
  return {
    q,
    lists: mine.ok ? mine.data.items.filter((c) => c.title.toLowerCase().includes(needle) || (c.description ?? "").toLowerCase().includes(needle)) : [],
    // Collections have their own section above; leave them out of the things.
    entities: entities.ok ? entities.data.items.filter((e) => e.media_type !== "application/vnd.menagerie+json") : [],
    people: people.ok ? people.data.items : [],
  };
}

export default function Search({ loaderData }: Route.ComponentProps) {
  const { q, lists, entities, people } = loaderData;
  const root = useRoot();
  const byType = new Map<string, Entity[]>();
  for (const e of entities) {
    const k = typeMeta(e).plural;
    byType.set(k, [...(byType.get(k) ?? []), e]);
  }
  const empty = q && lists.length === 0 && entities.length === 0 && people.length === 0;
  const navigate = useNavigate();
  const live = (value: string) => navigate(value.trim() ? `/search?q=${encodeURIComponent(value)}` : "/search", { replace: true, preventScrollReset: true });
  return (
    <main className="page">
      <h1 className="sr-only">{q ? `Results for ${q}` : "Search"}</h1>
      {/* On desktop the column's field searches as you type; on a phone this one does. */}
      <Form method="get" className="max-w-2xl expanded:hidden" role="search">
        <input className="field" name="q" type="search" defaultValue={q} placeholder="Search your things and collections" aria-label="Search" autoFocus={!q} onChange={(e) => live(e.target.value)} />
      </Form>
      {empty && <p className="body-large muted mt-2 expanded:mt-0">Nothing matched.</p>}
      {lists.length > 0 && (
        <section className="mt-6 expanded:mt-2">
          <h2 className="type-label mb-3">Collections</h2>
          <ul className="grid-cards">{lists.slice(0, 5).map((c) => <li key={c.id}><CollectionCard c={c} viewerId={root?.me?.id} /></li>)}</ul>
        </section>
      )}
      {[...byType.entries()].map(([label, items]) => (
        <section key={label} className="mt-8">
          <h2 className="type-label mb-3">{label}</h2>
          <ul className="flex flex-col">
            {items.slice(0, 5).map((e) => (
              <li key={e.id}><Link to={`/e/${e.id}`} className="row-item specimen !items-center"><Thumb entity={e} size={48} rounded="rounded-squircle-md" /><span className="min-w-0 grow"><span className="title-medium block truncate">{e.title ?? typeMeta(e).label}</span><span className="label-medium muted">{typeMeta(e).label}</span></span></Link></li>
            ))}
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
