import { createFileRoute } from "@tanstack/react-router";
import { Avatar } from "../components/Avatar";
import { Thumb } from "../components/Cover";
import { Icon } from "../components/Icon";
import { timeAgo } from "../lib/format";
import { titleHead } from "../lib/meta";
import { Link } from "../lib/nav";
import { feedQuery } from "../lib/queries";
import { collectionPath } from "../lib/urls";

// Following (plans/09): a reverse-chronological list of activity on lists the
// viewer follows or holds a grant on. No grouping, no ranking, no badge.

export const Route = createFileRoute("/following")({
  loader: ({ context }) => context.queryClient.fetchQuery(feedQuery),
  head: () => titleHead("Following · Menagerie"),
  component: Following,
});

function Following() {
  const { items } = Route.useLoaderData();
  return (
    <main className="page max-w-3xl">
      <h1 className="sr-only">Following</h1>
      {items.length === 0 ? (
        <div className="flex flex-col items-start gap-3 pt-16">
          <Icon name="rss" className="!h-12 !w-12 muted" />
          <p className="body-large">Nothing yet. Follow a collection or a person and their changes show here.</p>
        </div>
      ) : (
        <ul className="mt-4 flex flex-col">
          {items.map((a) => {
            const to = a.collection ? collectionPath(a.collection, false) : "/";
            return (
              <li key={a.seq}>
                <Link to={to} className="row-item">
                  {a.target ? <Thumb entity={a.target} size={48} /> : a.actor ? <Avatar person={a.actor} size={48} /> : null}
                  <span className="min-w-0 grow">
                    <span className="body-large block">
                      <b className="font-medium">{a.actor ? `@${a.actor.handle}` : "someone"}</b>{a.via ? ` via ${a.via}` : ""} {a.verb}{a.target?.title ? ` ${a.target.title}` : ""}{a.collection ? ` in ${a.collection.title}` : ""}
                    </span>
                    <span className="label-medium muted">{timeAgo(a.at)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
