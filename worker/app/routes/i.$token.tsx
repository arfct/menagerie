import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useAction } from "../lib/action";
import { afterWrite } from "../lib/queries";
import { logout } from "../server/auth";
import { collectionInviteHead, originOf, titleHead } from "../lib/meta";
import { Link } from "../lib/nav";
import { acceptEmailInvite, acceptInvite } from "../server/collections";

// /i/{token}: a collection's invite link (plans/24). Signed in, it adds the
// opener to the collection's people and opens the collection. Signed out,
// it is the landing: who invites to what, and a sign-in that comes back.
// An emailed invite's own link (plans/44) waits for a click either way: it
// adds the invited address to the account that accepts. A link that no
// longer works says so.

export const Route = createFileRoute("/i/$token")({
  loader: ({ params }) => acceptInvite({ data: { token: params.token } }),
  head: ({ loaderData, matches }) =>
    loaderData && "invite" in loaderData
      ? collectionInviteHead(originOf(matches), loaderData.invite)
      : loaderData && "emailInvite" in loaderData
        ? collectionInviteHead(originOf(matches), loaderData.emailInvite)
        : titleHead("Invite · Menagerie", true),
  component: Invite,
});

function EmailInvite({ invite, me, next }: { invite: { token: string; title: string; by: { display_name: string } | null; email: string }; me: { handle: string } | null; next: string }) {
  // Accepting changes what the viewer can see, and for "continue as", who the viewer is.
  const act = useAction(acceptEmailInvite, {
    extra: { token: invite.token },
    scope: "all",
    onDone: (result) => {
      if (result.load) window.location.assign(result.load);
    },
  });
  const signOut = useServerFn(logout);
  const router = useRouter();
  const queryClient = useQueryClient();
  // Signs out and stays here, where the signed-out choices appear.
  const switchAccount = async () => {
    await signOut();
    await afterWrite(queryClient, router, "all");
  };
  return (
    <main className="page flex max-w-xl flex-col items-start gap-4 pt-16">
      <p className="label-medium muted">Invitation</p>
      <h1 className="headline-medium">{invite.by ? `${invite.by.display_name} invites you to ${invite.title}` : `You're invited to ${invite.title}`}</h1>
      {me ? (
        <>
          <p className="body-large muted">This invite went to {invite.email}. Accepting opens it as @{me.handle} and adds that address to your account, so it signs you in here too.</p>
          <act.Form>
            <button className="btn btn-filled" type="submit" name="intent" value="accept" disabled={act.busy}>Accept as @{me.handle}</button>
          </act.Form>
          <button type="button" className="link body-medium" onClick={() => void switchAccount()}>Not @{me.handle}? Sign out</button>
        </>
      ) : (
        <>
          <p className="body-large muted">This invite went to {invite.email}. Continue with that address, or sign in another way and the address joins that account.</p>
          <act.Form className="flex flex-col items-start gap-2">
            <button className="btn btn-filled" type="submit" name="intent" value="continue" disabled={act.busy}>Continue as {invite.email}</button>
          </act.Form>
          <a href={`/login?next=${encodeURIComponent(next)}`} className="btn btn-outlined">Sign in another way</a>
        </>
      )}
      {act.error && <p className="body-medium text-error">{act.error}</p>}
    </main>
  );
}

function Invite() {
  const data = Route.useLoaderData();
  if ("emailInvite" in data) return <EmailInvite invite={data.emailInvite} me={data.me} next={data.next} />;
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
