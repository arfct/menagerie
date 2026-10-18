import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "../components/Avatar";
import { CollectionCard } from "../components/Cards";
import { FriendLinkButton, FriendLinkQr, SendFriendLink } from "../components/FriendLinkButton";
import { Thumb } from "../components/Cover";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/PageHeader";
import { useAction } from "../lib/action";
import { plural, timeAgo } from "../lib/format";
import { titleHead } from "../lib/meta";
import { Link } from "../lib/nav";
import { friendsPageQuery } from "../lib/queries";
import { useRoot } from "../lib/session";
import { countOf, markWordsFor, type Activity, type Entity, type FriendInvite, type Person } from "../lib/types";
import { collectionPath } from "../lib/urls";
import { personWrite } from "../server/people";

// Friends (plans/24, plans/26; was Following, plans/09): the people first,
// with any requests waiting on you; then their collections, what is shared
// with you, and the collections you follow; then what they have been doing, a run of the same change
// to the same collection told once with its pictures.

// The collections, in tabs (2026-10-18): yours your Friends see; yours
// shared with named people, groups, or a link; others' you can see; and
// yours open to everyone. The tab is in the address, so each can be linked.
const TABS = [
  { key: "friends", label: "Shared with friends", empty: "Nothing of yours is shared with your Friends yet. Choose Friends in a collection's Share, or make it the default for new collections in Settings." },
  { key: "by-you", label: "Shared by you", empty: "You haven't shared a collection with anyone in particular, or by link. Use Share on a collection." },
  { key: "with-you", label: "Shared with you", empty: "Nothing is shared with you yet. When someone adds you to their Friends or shares a collection with you, it shows here." },
  { key: "all", label: "Shared with all", empty: "None of your collections is public. Public ones can be seen by anyone, signed in or not." },
] as const;
type Tab = (typeof TABS)[number]["key"];

export const Route = createFileRoute("/friends")({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } => ({ tab: TABS.some((t) => t.key === s.tab) ? (s.tab as Tab) : undefined }),
  loader: ({ context }) => context.queryClient.fetchQuery(friendsPageQuery),
  head: () => titleHead("Sharing · Menagerie"),
  component: Friends,
});

/** A run of one person's same change to one collection, close together in time, told once. */
interface Run { key: number; actor: Activity["actor"]; via: string | null; verb: string; collection: Activity["collection"]; person: Person | null; count: number; targets: Entity[]; at: string }

const SIX_HOURS = 6 * 3600_000;
// The changes worth telling a friend about; sharing and housekeeping stay in the collection's own history.
const TOLD = new Set(["added", "removed", "noted", "tagged", "commented", "liked", "marked", "created", "renamed", "befriended"]);

export function runsOf(items: Activity[]): Run[] {
  const out: Run[] = [];
  for (const a of items) {
    if (!TOLD.has(a.verb)) continue;
    const one = a.target && "id" in a.target ? [a.target as Entity] : [];
    const many = (a.targets ?? []) as Entity[];
    const said = (a.attrs as unknown as { count?: unknown } | undefined)?.count;
    const count = typeof said === "number" ? said : one.length || many.length;
    const person = a.target && "person" in a.target ? ((a.target as { person: Person }).person) : null;
    // A mark is its own kind of change: "read" runs with reads, not with wants.
    const verb = a.verb === "marked" ? `marked:${(a.attrs as unknown as { kind?: string } | undefined)?.kind ?? ""}` : a.verb;
    const last = out[out.length - 1];
    const same = last && last.actor?.id === a.actor?.id && last.verb === verb && (last.collection?.id ?? null) === (a.collection?.id ?? null) && Date.parse(last.at) - Date.parse(a.at) < SIX_HOURS;
    if (same && last.verb !== "befriended") {
      last.count += count;
      last.targets.push(...one, ...many);
    } else {
      out.push({ key: a.seq, actor: a.actor, via: a.via ?? null, verb, collection: a.verb === "marked" ? null : a.collection ?? null, person, count, targets: [...one, ...many], at: a.at });
    }
  }
  return out;
}

/** "Today", "Yesterday", or the date, for the activity's day headings. */
function dayOf(at: string): string {
  const d = new Date(at);
  const today = new Date();
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { month: "long", day: "numeric", ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}) });
}

/** What the run did, in words: "added 12 people to Hot or Not". */
function sentence(r: Run, meId: string | null): string {
  const c = r.collection?.title ?? "a collection";
  const what = r.count > 1 ? (r.collection ? countOf(r.collection, r.count) : plural(r.count, "thing")) : r.targets[0]?.title ?? (r.count === 1 ? "something" : "");
  switch (r.verb) {
    case "added": return `added ${what} to ${c}`;
    case "removed": return `removed ${what} from ${c}`;
    case "noted": return `wrote about ${what} in ${c}`;
    case "tagged": return `tagged ${what} in ${c}`;
    case "commented": return `commented in ${c}`;
    case "liked": return `liked ${what} in ${c}`;
    case "created": return `started ${c}`;
    case "renamed": return `renamed ${c}`;
    case "followed": return r.person ? `followed ${r.person.id === meId ? "you" : r.person.display_name || `@${r.person.handle}`}` : `followed ${c}`;
    case "befriended": return `became friends with ${!r.person || r.person.id === meId ? "you" : r.person.display_name || `@${r.person.handle}`}`;
    case "marked:like": return `likes ${what}`;
    default: {
      // A mark, in the type's words: "read Piranesi", "went to Canlis", "wants to try Kedai".
      if (r.verb.startsWith("marked:") && r.targets[0]) {
        const kind = r.verb.slice(7) as "want" | "done" | "own";
        const w = markWordsFor(r.targets[0])[kind];
        const many = r.count > 1 ? countOf({ type: { media_type: r.targets[0].media_type, subtype: r.targets[0].subtype ?? null } }, r.count) : what;
        if (w) return `${w.verb} ${many}`;
      }
      return r.verb;
    }
  }
}

function Friends() {
  const { friends, sharesWithYou, known, invites, activity, collections, sharedByYou } = Route.useLoaderData();
  const tab: Tab = Route.useSearch().tab ?? "friends";
  const byTab: Record<Tab, typeof collections> = {
    friends: sharedByYou.filter((c) => c.visibility === "friends"),
    "by-you": sharedByYou.filter((c) => c.visibility !== "friends" && c.visibility !== "public"),
    "with-you": collections,
    all: sharedByYou.filter((c) => c.visibility === "public"),
  };
  const shown = byTab[tab];
  // On a phone the tabs scroll sideways; keep the current one in view.
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = tabsRef.current;
    const current = row?.querySelector<HTMLElement>('[aria-current="true"]');
    if (row && current) row.scrollLeft = Math.max(0, current.offsetLeft - 16);
  }, [tab]);
  const fresh = sharesWithYou.filter((p) => p.new).length;
  const me = useRoot().me;
  const runs = runsOf(activity);
  const days: { day: string; runs: Run[] }[] = [];
  for (const r of runs) {
    const day = dayOf(r.at);
    if (days[days.length - 1]?.day === day) days[days.length - 1]!.runs.push(r);
    else days.push({ day, runs: [r] });
  }
  return (
    <main className="page">
      <h1 className="sr-only">Sharing</h1>
      <PageHeader caption={<>{plural(friends.length, "friend")}{fresh ? <><br />{fresh} new</> : null}</>} actions={<FriendLinkButton className="btn btn-tonal" />} />

      {/* People who added you to their Friends, whom you haven't added (plans/48): you see what they share with friends; Add back shares yours. */}
      {sharesWithYou.length > 0 && (
        <section className="mb-10">
          <h2 className="type-label mb-3">Shares with you</h2>
          <ul className="flex flex-col gap-2">{sharesWithYou.map((p) => <li key={p.id}><PersonRow person={p} note={p.new ? "added you · new" : "added you"} action="Add back" /></li>)}</ul>
        </section>
      )}

      <section className="mb-12">
        {friends.length === 0 ? (
          <div className="flex max-w-xl flex-col items-start gap-3">
            <Icon name="people" className="!h-12 !w-12 muted" />
            <p className="body-large">No one in your Friends yet. Add someone from their profile or by email, or send your friend link. The people you add see what you share with friends; when they add you back, you see theirs.</p>
            <div className="flex gap-2"><FriendLinkButton className="btn btn-filled" /><Link to="/search" className="btn btn-tonal">Find people</Link></div>
          </div>
        ) : (
          <ul className="friend-row" aria-label="Your Friends">
            {friends.map((p) => <li key={p.id}><FriendTile person={p} note={p.mutual ? undefined : "sees yours"} /></li>)}
          </ul>
        )}
      </section>

      {/* People already in a collection with you (plans/48): never strangers. */}
      {known.length > 0 && (
        <section className="mb-10">
          <h2 className="type-label mb-3">You share collections with</h2>
          <ul className="flex flex-col gap-2">{known.map((p) => <li key={p.id}><PersonRow person={p} action="Add to Friends" /></li>)}</ul>
        </section>
      )}

      <section className="mb-12 flex max-w-xl flex-col gap-3">
        <AskByEmail />
        <FriendLinkQr />
        {invites.length > 0 && (
          <ul className="flex flex-col gap-1" aria-label="Added by email, waiting to join">
            {invites.map((i) => <li key={i.id}><Invited invite={i} /></li>)}
          </ul>
        )}
      </section>

      <section className="mb-12 flex flex-col gap-4">
        <h2 className="sr-only">Collections</h2>
        <div ref={tabsRef} className="-mx-1 overflow-x-auto px-1">
          <nav className="segmented" aria-label="Which collections">
            {/* The current tab is a label, not a link to itself. */}
            {TABS.map((t) => {
              const label = <>{t.label}{byTab[t.key].length > 0 && <span className="muted">{byTab[t.key].length}</span>}</>;
              return t.key === tab ? (
                <span key={t.key} aria-current="true">{label}</span>
              ) : (
                <Link key={t.key} to={`/friends?tab=${t.key}`} replace>{label}</Link>
              );
            })}
          </nav>
        </div>
        {shown.length === 0 ? (
          <p className="body-large muted max-w-xl">{TABS.find((t) => t.key === tab)!.empty}</p>
        ) : (
          <ul className="grid-cards grid-columns">{shown.map((c) => <li key={c.id}><CollectionCard c={c} viewerId={me?.id} /></li>)}</ul>
        )}
      </section>

      <section className="max-w-3xl">
        <h2 className="type-label mb-2">Lately</h2>
        {days.length === 0 && <p className="body-large muted">Nothing yet. When friends change their collections, it shows here.</p>}
        {days.map(({ day, runs }) => (
          <div key={day} className="mb-6">
            <h3 className="label-medium muted mb-1 mt-4">{day}</h3>
            <ul className="flex flex-col">
              {runs.map((r) => {
                const to = r.collection ? collectionPath(r.collection, false) : r.actor ? `/@${r.actor.handle}` : "/";
                return (
                  <li key={r.key}>
                    <Link to={to} className="row-item items-start">
                      {r.actor ? <Avatar person={r.actor} size={40} /> : <span className="tile h-10 w-10 rounded-full" />}
                      <span className="min-w-0 grow">
                        <span className="body-large block">
                          <b className="font-medium">{r.actor ? r.actor.display_name || `@${r.actor.handle}` : "Someone"}</b>{r.via ? <span className="muted"> via {r.via}</span> : null} {sentence(r, me?.id ?? null)}
                        </span>
                        <span className="label-medium muted">{timeAgo(r.at)}</span>
                        {r.targets.length > 0 && (
                          <span className="activity-strip" aria-hidden>
                            {r.targets.slice(0, 6).map((t) => <Thumb key={t.id} entity={t} size={56} />)}
                            {r.count > Math.min(6, r.targets.length) && <span className="activity-more">+{r.count - Math.min(6, r.targets.length)}</span>}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>
    </main>
  );
}

function FriendTile({ person, note }: { person: Person; note?: string }) {
  return (
    <Link to={`/@${person.handle}`} className="friend-tile">
      <Avatar person={person} size={64} />
      <span className="body-medium truncate">{person.display_name || `@${person.handle}`}</span>
      <span className="label-small muted truncate">{note ?? `@${person.handle}`}</span>
    </Link>
  );
}

/** A person with one action: Add back, or Add to Friends (plans/48). */
function PersonRow({ person, note, action }: { person: Person; note?: string; action: string }) {
  const act = useAction(personWrite, { extra: { handle: person.handle }, scope: "person" });
  return (
    <div className="flex items-center gap-3">
      <Avatar person={person} size={40} />
      <Link to={`/@${person.handle}`} className="min-w-0 grow">
        <span className="body-large block truncate">{person.display_name || `@${person.handle}`}</span>
        <span className="label-medium muted">{note ?? `@${person.handle}`}</span>
      </Link>
      <act.Form><input type="hidden" name="intent" value="friend" /><button type="submit" className="btn btn-filled btn-sm" disabled={act.busy}>{action}</button></act.Form>
    </div>
  );
}

/**
 * Adds by email (plans/48): an address on an account, first or added later,
 * adds that person now; any other waits, with nothing sent, and becomes an
 * add when the address joins. The addresses typed here are shown to no one else.
 */
function AskByEmail() {
  const [round, setRound] = useState(0);
  const act = useAction(personWrite, { scope: "person", onDone: (r) => r?.sent && setRound((n) => n + 1) });
  const sent = act.data?.sent;
  return (
    <div className="flex flex-col gap-1">
      <act.Form key={round} className="flex items-start gap-2">
        <input type="hidden" name="intent" value="invite_friend" />
        <input className="field" name="email" type="email" required autoComplete="off" placeholder="Add someone by email" aria-label="Add someone to your Friends by their email" />
        <button className="btn btn-tonal" type="submit" disabled={act.busy}>Add</button>
      </act.Form>
      {sent === "added" && <p className="body-small muted">Added {act.data?.to} to your Friends. They'll see it in Menagerie, and can add you back.</p>}
      {sent === "invite" && (
        <>
          <p className="body-small muted">{act.data?.to} isn't on Menagerie yet. Nothing is sent; they'll be in your Friends when they join.</p>
          <SendFriendLink to={act.data?.to ?? ""} />
        </>
      )}
      {act.error && <p className="body-small text-error">{act.error}</p>}
    </div>
  );
}

function Invited({ invite }: { invite: FriendInvite }) {
  const act = useAction(personWrite, { extra: { invite_id: invite.id }, scope: "person" });
  return (
    <div className="flex items-center gap-3">
      <Icon name="person" className="muted" />
      <span className="body-medium min-w-0 truncate">{invite.email}</span>
      <span className="body-small muted">waiting to join · added {timeAgo(invite.created_at)}</span>
      <button type="button" className="btn btn-text btn-sm ml-auto" disabled={act.busy} aria-label={`Remove ${invite.email}`} onClick={() => void act.submit({ intent: "withdraw_friend_invite" })}>Remove</button>
    </div>
  );
}
