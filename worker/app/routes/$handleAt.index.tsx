import { createFileRoute } from "@tanstack/react-router";
import { Avatar } from "../components/Avatar";
import { CollectionCard } from "../components/Cards";
import { FriendLinkButton } from "../components/FriendLinkButton";
import { Icon } from "../components/Icon";
import { Menu, MenuItem } from "../components/Menu";
import { useAction } from "../lib/action";
import { friendLinkHead, originOf } from "../lib/meta";
import { Link } from "../lib/nav";
import { personQuery } from "../lib/queries";
import { openFriendLink, personWrite } from "../server/people";
import { useRoot } from "../lib/session";

// /@{handle} (plans/09, Person): avatar, name, handle, bio, the relationship
// action, and the lists the viewer may see. No counts, no activity. With
// ?friend=, it is the person's friend link landing (plans/26).

export const Route = createFileRoute("/$handleAt/")({
  validateSearch: (s: Record<string, unknown>) => ({ friend: typeof s.friend === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(s.friend) ? s.friend : undefined }),
  loaderDeps: ({ search }) => ({ friend: search.friend }),
  loader: ({ context, params, deps }) => (deps.friend ? openFriendLink({ data: { handleAt: params.handleAt, token: deps.friend } }) : context.queryClient.fetchQuery(personQuery(params.handleAt))),
  head: ({ loaderData, matches }) => {
    if (!loaderData) return { meta: [{ title: "Not found" }] };
    // The friend link unfurls as an invitation from the person, on the site's own image.
    if ("invite" in loaderData) return friendLinkHead(originOf(matches), loaderData.person);
    return {
      meta: [
        { title: `@${loaderData.person.handle} · Menagerie` },
        { property: "og:title", content: loaderData.person.display_name },
        { property: "og:description", content: loaderData.person.bio ?? `@${loaderData.person.handle} on Menagerie` },
        ...(loaderData.person.avatar ? [{ property: "og:image", content: loaderData.person.avatar }] : []),
      ],
    };
  },
  component: PersonPage,
});

function PersonPage() {
  const data = Route.useLoaderData();
  const { person: p, collections } = data;
  const invite = "invite" in data && typeof data.invite === "string" ? data.invite : undefined;
  const next = "next" in data && typeof data.next === "string" ? data.next : undefined;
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
        <div className="flex flex-wrap gap-2">
          {own && <Link to="/settings" className="btn btn-outlined">Edit profile</Link>}
          {own && <FriendLinkButton />}
          {/* One relationship (plans/26): ask, accept, or see that you are friends. */}
          {me && !own && (
            r.friend ? (
              <Menu trigger={<><Icon name="check" />Friends</>} label="Friends" triggerClassName="btn btn-tonal" align="start">
                <MenuItem icon="close" onClick={() => void act.submit({ intent: "unfriend" })}>Unfriend</MenuItem>
              </Menu>
            ) : r.friend_request_received ? (
              <>
                <button type="button" className="btn btn-filled" disabled={act.busy} onClick={() => act.submit({ intent: "friend" })}>Accept friend request</button>
                <button type="button" className="btn btn-text" disabled={act.busy} onClick={() => act.submit({ intent: "unfriend" })}>Decline</button>
              </>
            ) : r.friend_requested ? (
              <Menu trigger={<>Requested</>} label="Requested" triggerClassName="btn btn-outlined" align="start">
                <MenuItem icon="close" onClick={() => void act.submit({ intent: "unfriend" })}>Withdraw request</MenuItem>
              </Menu>
            ) : (
              <button type="button" className="btn btn-filled" disabled={act.busy} onClick={() => act.submit({ intent: "friend" })}><Icon name="add" />Add friend</button>
            )
          )}
        </div>
        {act.error && <p className="body-medium text-error">{act.error}</p>}
        {/* The friend link's landing (plans/26): who is asking and what friends get, then sign in and come back to answer. */}
        {invite === "waiting" && !me && (
          <aside className="rounded-squircle-md flex max-w-xl flex-col items-start gap-2 p-4" style={{ background: "var(--md-surface-container-high)" }}>
            <p className="title-medium">{p.display_name} wants to be friends</p>
            <p className="body-medium muted">Friends see the collections {p.display_name} shares with friends, and what they want, have done, and own. Sign in to accept.</p>
            <a href={`/login?next=${encodeURIComponent(next ?? `/@${p.handle}`)}`} className="btn btn-filled">Sign in to accept</a>
          </aside>
        )}
        {invite === "invalid" && <p className="body-medium muted">This friend link is no longer valid. Ask {p.display_name} for a new one.</p>}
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
