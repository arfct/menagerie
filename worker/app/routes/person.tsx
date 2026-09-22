import { Link } from "react-router";
import type { Route } from "./+types/person";
import { apiCall } from "../lib/api.server";
import { timeAgo } from "../lib/format";
import type { CollectionSummary, PersonWithRelationship } from "../lib/types";

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const person = await apiCall<PersonWithRelationship>(context, request, `/people/${params.handle}`);
  if (person.status === 404) throw new Response("Not found", { status: 404 });
  if (!person.ok) throw new Response("Error", { status: person.status });
  const lists = await apiCall<{ items: CollectionSummary[] }>(context, request, `/collections?owner=${encodeURIComponent(person.data.handle)}`);
  return { person: person.data, collections: lists.ok ? lists.data.items : [] };
}

export function meta({ data }: Route.MetaArgs) {
  if (!data) return [{ title: "Not found" }];
  return [{ title: `@${data.person.handle} · Collections` }, { property: "og:title", content: data.person.display_name }];
}

export default function PersonPage({ loaderData }: Route.ComponentProps) {
  const { person: p, collections } = loaderData;
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6">
      <header className="h-card flex items-center gap-4">
        {p.avatar ? <img src={p.avatar} alt="" className="u-photo h-14 w-14 rounded-full object-cover" /> : <div className="h-14 w-14 rounded-full" style={{ background: "var(--line)" }} />}
        <div>
          <h1 className="p-name text-2xl font-semibold">{p.display_name}</h1>
          <p className="p-nickname text-sm muted">@{p.handle}</p>
          {p.bio && <p className="p-note mt-1 text-sm">{p.bio}</p>}
        </div>
      </header>
      <section>
        <h2 className="mb-3 text-lg font-semibold">Lists</h2>
        {collections.length === 0 ? (
          <p className="text-sm muted">No lists you can see.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {collections.map((c) => (
              <li key={c.id} className="card p-3">
                <Link to={`/c/${c.id}`} className="font-medium no-underline hover:underline">{c.title}</Link>
                <p className="mt-1 text-xs muted">{c.item_count} items · updated {timeAgo(c.updated_at)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-xs muted">Follow, friend, and block arrive with the social step.</p>
    </main>
  );
}
