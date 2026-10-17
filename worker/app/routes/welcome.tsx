import { createFileRoute } from "@tanstack/react-router";
import { Avatar } from "../components/Avatar";
import { useAction } from "../lib/action";
import { titleHead } from "../lib/meta";
import type { InvitedBy } from "../lib/types";
import { getWelcomePage, welcomeWrite } from "../server/pages";

// /welcome (plans/45): where an accepted invite lands before what it opened.
// It says who invited the person, with a checked box that sends them a
// friend request; their handle, to change on the spot; and the addresses on
// the account, with a way to remove an added one. Continue goes on to the
// collection, or to Sharing for a friend invite.

export const Route = createFileRoute("/welcome")({
  validateSearch: (s: Record<string, unknown>) => ({ next: typeof s.next === "string" && s.next.startsWith("/") ? s.next : undefined }),
  loaderDeps: ({ search }) => ({ next: search.next ?? "/" }),
  loader: ({ deps }) => getWelcomePage({ data: { next: deps.next } }),
  head: () => titleHead("Welcome · Menagerie", true),
  component: Welcome,
});

/** An inviter you could still ask: not already friends, not already asked. */
const askable = (p: InvitedBy) => !p.relationship.friend && !p.relationship.friend_requested && !p.relationship.blocked;

function Inviter({ person }: { person: InvitedBy }) {
  const label = person.relationship.friend_request_received ? `Accept ${person.display_name}'s friend request` : `Add ${person.display_name} as a friend`;
  return (
    <label className="flex items-center gap-3 body-medium">
      <input type="checkbox" name="friend" value={person.handle} defaultChecked />
      <Avatar person={person} size={32} />
      <span>{label}</span>
    </label>
  );
}

function Welcome() {
  const { me, next, invitedBy, emails } = Route.useLoaderData();
  const go = useAction(welcomeWrite, { extra: { intent: "continue", next }, scope: "all" });
  const edit = useAction(welcomeWrite, { extra: { intent: "remove_email" }, scope: "all" });
  const handle = useAction(welcomeWrite, { scope: "all" });
  const ask = invitedBy.filter(askable);
  const friends = invitedBy.filter((p) => p.relationship.friend);
  const asked = invitedBy.filter((p) => p.relationship.friend_requested && !p.relationship.friend);
  const inviters = invitedBy.map((p) => p.display_name);
  return (
    <main className="page flex max-w-2xl flex-col gap-8">
      {/* The band shows "welcome", as other pages show their name there. */}
      <h1 className="sr-only">Welcome</h1>
      <p className="body-large mt-4">You're in, {me.display_name}.</p>

      <handle.Form key={me.handle} className="flex flex-col gap-1">
        <input type="hidden" name="intent" value="handle" />
        <label className="field-label" htmlFor="handle">Your handle</label>
        <div className="flex items-start gap-2">
          <input id="handle" className="field" name="handle" defaultValue={me.handle} pattern="[a-z0-9][a-z0-9\-]{1,30}[a-z0-9]" required autoComplete="off" />
          <button className="btn btn-tonal" type="submit" disabled={handle.busy}>Save</button>
        </div>
        <p className="body-small muted">{handle.data?.saved ? "Saved. " : ""}Your collections live under /@{me.handle}, and friends find you by it. Old handles keep redirecting.</p>
        {handle.error && <p className="body-small text-error">{handle.error}</p>}
      </handle.Form>

      <go.Form className="flex flex-col gap-4">
        {invitedBy.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="title-medium">{inviters.length === 1 ? `${inviters[0]} invited you` : `${inviters.slice(0, -1).join(", ")} and ${inviters.at(-1)} invited you`}</h2>
            {ask.map((p) => <Inviter key={p.id} person={p} />)}
            {ask.length > 0 && <p className="body-small muted">They get a friend request and answer it. Friends see what the other shares with friends.</p>}
            {friends.map((p) => <p key={p.id} className="body-medium">You and {p.display_name} are friends.</p>)}
            {asked.map((p) => <p key={p.id} className="body-medium muted">You asked {p.display_name} to be friends.</p>)}
          </section>
        )}
        <div>
          <button className="btn btn-filled" type="submit" disabled={go.busy}>Continue</button>
        </div>
        {go.error && <p className="body-medium text-error">{go.error}</p>}
      </go.Form>

      {emails.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="title-medium">Your email addresses</h2>
          <p className="body-small muted">Each signs you in to this account, and invites to any of them reach you here. Only you see them.</p>
          <ul className="flex flex-col gap-2" aria-label="Your email addresses">
            {emails.map((e) => (
              <li key={e.email} className="flex items-center gap-3">
                <span className="body-medium min-w-0 truncate">{e.email}</span>
                {e.removable && (
                  <button type="button" className="btn btn-text btn-sm ml-auto" disabled={edit.busy} aria-label={`Remove ${e.email}`} onClick={() => void edit.submit({ email: e.email })}>Remove</button>
                )}
              </li>
            ))}
          </ul>
          {edit.error && <p className="body-small text-error">{edit.error}</p>}
        </section>
      )}

    </main>
  );
}
