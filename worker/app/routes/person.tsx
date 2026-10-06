import { Link, useFetcher } from "react-router";
import type { Route } from "./+types/person";
import { Avatar } from "../components/Avatar";
import { CollectionCard } from "../components/Cards";
import { apiCall } from "../lib/api.server";
import { cached } from "../lib/cache";
import type { CollectionSummary, PersonWithRelationship } from "../lib/types";
import { useRoot } from "../root";

// /@{handle} (plans/09, Person): avatar, name, handle, bio, the relationship
// action, and the lists the viewer may see. No counts, no activity.

export async function clientLoader({ request, serverLoader }: Route.ClientLoaderArgs) {
  return cached("person", request, serverLoader);
}
// During hydration serverLoader hands back the server-rendered data without a request, which seeds the memory.
clientLoader.hydrate = true as const;

export async function loader({ request, params, context }: Route.LoaderArgs) {
  if (!params.handleAt.startsWith("@")) throw new Response("Not found", { status: 404 });
  const handle = params.handleAt.slice(1);
  const person = await apiCall<PersonWithRelationship>(context, request, `/people/${encodeURIComponent(handle)}`);
  if (person.status === 404) throw new Response("Not found", { status: 404 });
  if (!person.ok) throw new Response("Error", { status: person.status });
  const lists = await apiCall<{ items: CollectionSummary[] }>(context, request, `/collections?owner=${encodeURIComponent(person.data.handle)}`);
  return { person: person.data, collections: lists.ok ? lists.data.items : [] };
}

export function meta({ data }: Route.MetaArgs) {
  if (!data) return [{ title: "Not found" }];
  return [{ title: `@${data.person.handle} · Menagerie` }, { property: "og:title", content: data.person.display_name }];
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const form = await request.formData();
  const handle = params.handleAt.slice(1);
  const intent = String(form.get("intent"));
  const path = `/people/${encodeURIComponent(handle)}`;
  if (intent === "follow") return (await apiCall(context, request, `${path}/follow`, { method: "PUT" })).ok ? null : { error: "Could not follow" };
  if (intent === "unfollow") return (await apiCall(context, request, `${path}/follow`, { method: "DELETE" })).ok ? null : { error: "Could not unfollow" };
  if (intent === "friend") return (await apiCall(context, request, `${path}/friend`, { method: "POST", json: {} })).ok ? null : { error: "Could not send the request" };
  return { error: "Unknown action" };
}

export default function PersonPage({ loaderData }: Route.ComponentProps) {
  const { person: p, collections } = loaderData;
  const root = useRoot();
  const me = root?.me ?? null;
  const fetcher = useFetcher();
  const own = me?.id === p.id;
  const r = p.relationship;
  return (
    <main className="page">
      <header className="h-card flex max-w-3xl flex-col items-start gap-3 pt-4 sm:pt-8">
        <Avatar person={p} size={96} className="u-photo" />
        <div>
          <h1 className="p-name headline-medium">{p.display_name}</h1>
          <p className="p-nickname body-medium muted">@{p.handle}</p>
          {p.bio && <p className="p-note body-medium measure mt-2">{p.bio}</p>}
        </div>
        <div className="flex gap-2">
          {own && <Link to="/settings" className="btn btn-outlined">Edit profile</Link>}
          {me && !own && (
            <>
              {r.friend ? <span className="btn btn-tonal" aria-disabled>Friends</span> : r.friend_requested ? <span className="btn btn-outlined" aria-disabled>Requested</span> : (
                <fetcher.Form method="post"><input type="hidden" name="intent" value="friend" /><button type="submit" className="btn btn-filled">Friend request</button></fetcher.Form>
              )}
              <fetcher.Form method="post"><input type="hidden" name="intent" value={r.following ? "unfollow" : "follow"} /><button type="submit" className="btn btn-outlined">{r.following ? "Following" : "Follow"}</button></fetcher.Form>
            </>
          )}
        </div>
      </header>
      <section className="mt-8">
        {collections.length === 0 ? (
          <p className="body-large muted pt-16">No collections you can see.</p>
        ) : (
          <ul className="grid-cards">{collections.map((c) => <li key={c.id}><CollectionCard c={c} viewerId={me?.id} /></li>)}</ul>
        )}
      </section>
    </main>
  );
}
