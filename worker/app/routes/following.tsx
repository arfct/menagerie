import { Link, redirect } from "react-router";
import type { Route } from "./+types/following";
import { Thumb } from "../components/Cover";
import { Icon } from "../components/Icon";
import { Avatar } from "../components/Avatar";
import { apiCall } from "../lib/api.server";
import { timeAgo } from "../lib/format";
import type { Activity } from "../lib/types";
import { collectionPath } from "../lib/urls";

// Following (plans/09): a reverse-chronological list of activity on lists the
// viewer follows or holds a grant on. No grouping, no ranking, no badge.

export function meta() {
  return [{ title: "Following · Collections" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const res = await apiCall<{ items: Activity[] }>(context, request, "/me/feed");
  if (res.status === 401) throw redirect("/login?next=/following");
  return { items: res.ok ? res.data.items : [] };
}

export default function Following({ loaderData }: Route.ComponentProps) {
  return (
    <main className="page mx-auto max-w-3xl">
      <div className="page-header"><h1 className="headline-medium">Following</h1></div>
      {loaderData.items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 pt-24 text-center">
          <Icon name="rss" className="!h-12 !w-12 muted" />
          <p className="body-large">Nothing yet. Follow a list or a person and their changes show here.</p>
        </div>
      ) : (
        <ul className="mt-4 flex flex-col">
          {loaderData.items.map((a) => {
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
