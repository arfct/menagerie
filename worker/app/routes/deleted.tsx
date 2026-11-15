import { createFileRoute } from "@tanstack/react-router";
import { useAction } from "../lib/action";
import { plural } from "../lib/format";
import { titleHead } from "../lib/meta";
import { deletedQuery } from "../lib/queries";
import type { Deleted } from "../lib/types";
import { deletedWrite } from "../server/deleted";

// Recently deleted (plans/62, decision 4): collections deleted and items
// removed in the last 30 days, each with Restore and Delete now. Reached
// from the account menu. Purging is done here and nowhere else.

export const Route = createFileRoute("/deleted")({
  loader: ({ context }) => context.queryClient.fetchQuery(deletedQuery),
  head: () => titleHead("Recently deleted · Menagerie"),
  component: RecentlyDeleted,
});

/** "12 days left", counted to the purge. */
function left(purgeAt: string): string {
  const days = Math.max(0, Math.ceil((Date.parse(purgeAt) - Date.now()) / 86_400_000));
  return days === 0 ? "Goes today" : `${plural(days, "day")} left`;
}

function where(d: Deleted): string {
  if (d.kind === "collection") return d.count ? `Collection · ${plural(d.count, "thing")}` : "Collection";
  return `From ${d.collection.title ?? "a collection"}${d.collection.deleted ? ", also deleted" : ""}`;
}

function RecentlyDeleted() {
  const { items } = Route.useLoaderData();
  const act = useAction(deletedWrite, { scope: "collections" });
  return (
    <main className="page max-w-2xl">
      <div className="mt-8 mb-3 flex items-center gap-3">
        <h1 className="title-large grow">Recently deleted</h1>
        {items.length > 0 && (
          <button type="button" className="btn btn-text btn-error btn-sm" disabled={act.busy} onClick={() => void act.submit({ intent: "empty" })}>Delete all now</button>
        )}
      </div>
      <ul className="flex flex-col" aria-label="Recently deleted">
        {items.map((d) => (
          <li key={d.id} className="row-item !px-2">
            <span className="min-w-0 grow">
              <span className="body-medium block truncate">{d.title ?? "Untitled"}</span>
              <span className="body-small muted block truncate">{where(d)} · {left(d.purge_at)}</span>
            </span>
            <button type="button" className="btn btn-tonal btn-sm" disabled={act.busy || (d.kind === "item" && d.collection.deleted)} onClick={() => void act.submit({ intent: "restore", id: d.id })}>Restore</button>
            <button type="button" className="btn btn-text btn-error btn-sm" disabled={act.busy} onClick={() => void act.submit({ intent: "purge", id: d.id })}>Delete now</button>
          </li>
        ))}
      </ul>
      {act.error && <p className="body-medium text-error mt-2">{act.error}</p>}
    </main>
  );
}
