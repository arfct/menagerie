import { createFileRoute } from "@tanstack/react-router";
import { Avatar } from "../components/Avatar";
import { CollectionCard } from "../components/Cards";
import { useAction } from "../lib/action";
import { Link } from "../lib/nav";
import { personQuery } from "../lib/queries";
import { personWrite } from "../server/people";
import { useRoot } from "../lib/session";

// /@{handle} (plans/09, Person): avatar, name, handle, bio, the relationship
// action, and the lists the viewer may see. No counts, no activity.

export const Route = createFileRoute("/$handleAt/")({
  loader: ({ context, params }) => context.queryClient.fetchQuery(personQuery(params.handleAt)),
  head: ({ loaderData }) => ({ meta: loaderData ? [{ title: `@${loaderData.person.handle} · Menagerie` }, { property: "og:title", content: loaderData.person.display_name }] : [{ title: "Not found" }] }),
  component: PersonPage,
});

function PersonPage() {
  const { person: p, collections } = Route.useLoaderData();
  const me = useRoot().me;
  const act = useAction(personWrite, { extra: { handle: p.handle }, scope: "person" });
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
                <button type="button" className="btn btn-filled" disabled={act.busy} onClick={() => act.submit({ intent: "friend" })}>Friend request</button>
              )}
              <button type="button" className="btn btn-outlined" disabled={act.busy} onClick={() => act.submit({ intent: r.following ? "unfollow" : "follow" })}>{r.following ? "Following" : "Follow"}</button>
            </>
          )}
        </div>
        {act.error && <p className="body-medium text-error">{act.error}</p>}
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
