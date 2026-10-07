import { createFileRoute } from "@tanstack/react-router";
import { collectionInviteHead, originOf, titleHead } from "../lib/meta";
import { Link } from "../lib/nav";
import { acceptInvite } from "../server/collections";

// /i/{token}: a collection's invite link (plans/24). Signed in, it adds the
// opener to the collection's people and opens the collection. Signed out,
// it is the landing: who invites to what, and a sign-in that comes back.
// A link that no longer works says so.

export const Route = createFileRoute("/i/$token")({
  loader: ({ params }) => acceptInvite({ data: { token: params.token } }),
  head: ({ loaderData, matches }) => (loaderData && "invite" in loaderData ? collectionInviteHead(originOf(matches), loaderData.invite) : titleHead("Invite · Menagerie", true)),
  component: Invite,
});

function Invite() {
  const data = Route.useLoaderData();
  if ("invite" in data) {
    const { invite, next } = data;
    return (
      <main className="page flex max-w-xl flex-col items-start gap-4 pt-16">
        <p className="label-medium muted">Invitation</p>
        <h1 className="headline-medium">{invite.by ? `${invite.by.display_name} invites you to ${invite.title}` : `You're invited to ${invite.title}`}</h1>
        <p className="body-large muted">See the collection and add to it. Sign in to open it.</p>
        <a href={`/login?next=${encodeURIComponent(next)}`} className="btn btn-filled">Sign in to open</a>
      </main>
    );
  }
  return (
    <main className="page flex max-w-xl flex-col items-start gap-4 pt-16">
      <h1 className="title-large">Invite</h1>
      <p className="body-large">{data.error}</p>
      <Link to="/collections" className="btn btn-tonal">Your collections</Link>
    </main>
  );
}
