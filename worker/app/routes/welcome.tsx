import { createFileRoute } from "@tanstack/react-router";
import { Avatar } from "../components/Avatar";
import { useAction } from "../lib/action";
import { Link } from "../lib/nav";
import { collectionPath } from "../lib/urls";
import { titleHead } from "../lib/meta";
import type { InvitedBy } from "../lib/types";
import { getWelcomePage, welcomeWrite } from "../server/pages";

// /welcome (plans/45, plans/48): where an accepted invite, or a new
// account's first sign-in, lands before where it was headed. It says who
// invited the person, with a checked box that adds them to the person's
// Friends; their handle, to change on the spot; who sees their new
// collections; and the addresses on the account, with a way to remove an
// added one. Continue goes on.

export const Route = createFileRoute("/welcome")({
  validateSearch: (s: Record<string, unknown>) => ({ next: typeof s.next === "string" && s.next.startsWith("/") ? s.next : undefined }),
  loaderDeps: ({ search }) => ({ next: search.next ?? "/" }),
  loader: ({ deps }) => getWelcomePage({ data: { next: deps.next } }),
  head: () => titleHead("Welcome · Menagerie", true),
  component: Welcome,
});

/** An inviter you haven't added to your Friends yet (plans/48). */
const addable = (p: InvitedBy) => !p.relationship.you_share && !p.relationship.blocked;

function Inviter({ person }: { person: InvitedBy }) {
  const label = person.relationship.shares_with_you ? `Add ${person.display_name} back to your Friends` : `Add ${person.display_name} to your Friends`;
  return (
    <label className="flex items-center gap-3 body-medium">
      <input type="checkbox" name="friend" value={person.handle} defaultChecked />
      <Avatar person={person} size={32} />
      <span>{label}</span>
    </label>
  );
}

function Welcome() {
  const { me, next, invitedBy, emails, shared, sharers, linkFrom } = Route.useLoaderData();
  const go = useAction(welcomeWrite, { extra: { intent: "continue", next }, scope: "all" });
  const edit = useAction(welcomeWrite, { extra: { intent: "remove_email" }, scope: "all" });
  const handle = useAction(welcomeWrite, { scope: "all" });
  const seen = useAction(welcomeWrite, { extra: { intent: "default_visibility" }, scope: "all" });
  const ask = invitedBy.filter(addable);
  const friends = invitedBy.filter((p) => p.relationship.friends);
  const asked = invitedBy.filter((p) => p.relationship.you_share && !p.relationship.friends);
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

      {/* Who sees a new collection (plans/48): the person's own choice, offered once here; Settings keeps it. */}
      <fieldset className="flex flex-col gap-1">
        <legend className="field-label">Who sees your new collections</legend>
        {(["private", "friends"] as const).map((v) => (
          <label key={v} className="flex items-center gap-2 body-medium">
            <input type="radio" name="default_visibility" value={v} defaultChecked={(me.default_visibility ?? "private") === v} disabled={seen.busy} onChange={() => void seen.submit({ default_visibility: v })} />
            {v === "private" ? "Only you, until you share one" : "Your Friends"}
          </label>
        ))}
        <p className="body-small muted">{seen.data?.saved ? "Saved. " : ""}You can share any collection differently, and change this in Settings.</p>
      </fieldset>

      <go.Form className="flex flex-col gap-4">
        {/* Arrived by someone's friend link (plans/48): a checked box adds them; their profile comes next. */}
        {linkFrom && !linkFrom.relationship.you_share && !invitedBy.some((p) => p.id === linkFrom.id) && (
          <section className="flex flex-col gap-3">
            <h2 className="title-medium">{linkFrom.display_name} sent you their friend link</h2>
            <Inviter person={linkFrom} />
            <p className="body-small muted">They'll see what you share with friends, and hear that you added them. When they add you back, you'll see theirs.</p>
          </section>
        )}
        {invitedBy.length > 0 && (
          <section className="flex flex-col gap-3">
            <h2 className="title-medium">{inviters.length === 1 ? `${inviters[0]} invited you` : `${inviters.slice(0, -1).join(", ")} and ${inviters.at(-1)} invited you`}</h2>
            {ask.map((p) => <Inviter key={p.id} person={p} />)}
            {ask.length > 0 && <p className="body-small muted">They'll see what you share with friends, and hear that you added them.</p>}
            {friends.map((p) => <p key={p.id} className="body-medium">You and {p.display_name} are friends.</p>)}
            {asked.map((p) => <p key={p.id} className="body-medium muted">{p.display_name} is in your Friends.</p>)}
          </section>
        )}
        <div>
          <button className="btn btn-filled" type="submit" disabled={go.busy}>Continue</button>
        </div>
        {go.error && <p className="body-medium text-error">{go.error}</p>}
      </go.Form>

      {(shared.length > 0 || sharers.length > 0) && (
        <section className="flex flex-col gap-2">
          <h2 className="title-medium">Shared with you</h2>
          <ul className="flex flex-col gap-2" aria-label="Shared with you">
            {shared.map((c) => (
              <li key={c.id}>
                <Link to={collectionPath(c, false)} className="link body-medium">{c.title}</Link>
                {c.owner && <span className="body-small muted"> · from {c.owner.display_name}</span>}
              </li>
            ))}
            {sharers.map((p) => (
              <li key={p.id} className="flex items-center gap-2">
                <Avatar person={p} size={24} />
                <Link to={`/@${p.handle}`} className="link body-medium">{p.display_name}</Link>
                <span className="body-small muted">shares with you</span>
              </li>
            ))}
          </ul>
        </section>
      )}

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
