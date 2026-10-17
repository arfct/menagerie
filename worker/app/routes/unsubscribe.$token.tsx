import { createFileRoute } from "@tanstack/react-router";
import { useAction } from "../lib/action";
import { titleHead } from "../lib/meta";
import { Link } from "../lib/nav";
import { getUnsubscribePage, unsubscribeWrite } from "../server/pages";

// /unsubscribe/{token} (migration 0017): the footer link of an invite or
// share email. Opening it changes nothing, so a mail scanner can't
// unsubscribe anyone; the button does. Mail apps' own Unsubscribe posts
// straight to the API (RFC 8058).

export const Route = createFileRoute("/unsubscribe/$token")({
  loader: ({ params }) => getUnsubscribePage({ data: { token: params.token } }),
  head: () => titleHead("Unsubscribe · Menagerie", true),
  component: Unsubscribe,
});

function Unsubscribe() {
  const { valid, unsubscribed } = Route.useLoaderData();
  const { token } = Route.useParams();
  const act = useAction(unsubscribeWrite, { extra: { token } });
  const done = unsubscribed || act.data?.done;
  return (
    <main className="page flex max-w-xl flex-col items-start gap-4 pt-16">
      <h1 className="headline-medium">{done ? "You're unsubscribed" : "Stop emails from Menagerie?"}</h1>
      {!valid ? (
        <p className="body-large muted">This unsubscribe link isn't valid. If you have an account, you can turn these emails off in Settings.</p>
      ) : done ? (
        <p className="body-large muted">This address won't get emails when someone shares a collection or invites you. Anything shared with you still waits for you on Menagerie. Sign-in links, which you ask for, still come.</p>
      ) : (
        <>
          <p className="body-large muted">This stops emails to this address when someone shares a collection with you or invites you. Sign-in links, which you ask for, still come.</p>
          <act.Form>
            <button className="btn btn-filled" type="submit" disabled={act.busy}>Unsubscribe</button>
          </act.Form>
          {act.error && <p className="body-medium text-error">{act.error}</p>}
        </>
      )}
      <Link to="/" className="link body-medium">Menagerie</Link>
    </main>
  );
}
