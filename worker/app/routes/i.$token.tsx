import { createFileRoute } from "@tanstack/react-router";
import { titleHead } from "../lib/meta";
import { Link } from "../lib/nav";
import { acceptInvite } from "../server/collections";

// /i/{token}: an invite link (plans/24). Signed in, it adds the opener to the
// collection's people and opens the collection; signed out, it asks them to
// sign in and comes back. Only a link that no longer works stays here.

export const Route = createFileRoute("/i/$token")({
  loader: ({ params }) => acceptInvite({ data: { token: params.token } }),
  head: () => titleHead("Invite · Menagerie"),
  component: Invite,
});

function Invite() {
  const { error } = Route.useLoaderData();
  return (
    <main className="page flex max-w-xl flex-col items-start gap-4 pt-16">
      <h1 className="title-large">Invite</h1>
      <p className="body-large">{error}</p>
      <Link to="/collections" className="btn btn-tonal">Your collections</Link>
    </main>
  );
}
