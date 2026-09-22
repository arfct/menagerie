import { Link, redirect } from "react-router";
import type { Route } from "./+types/saved";
import { ItemRow } from "../components/ItemRow";
import { StatusButtons } from "../components/StatusButtons";
import { apiCall } from "../lib/api.server";
import type { Collection, Status } from "../lib/types";
import { STATUS_LABEL } from "../lib/types";

export function meta() {
  return [{ title: "Saved · Collections" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const status = url.searchParams.get("status");
  const res = await apiCall<Collection>(context, request, `/me/saved${status ? `?status=${encodeURIComponent(status)}` : ""}`);
  if (res.status === 401) throw redirect("/login?next=/saved");
  if (!res.ok) throw new Response("Error", { status: res.status });
  return { saved: res.data, status: (status as Status | null) ?? null };
}

export default function Saved({ loaderData }: Route.ComponentProps) {
  const { saved, status } = loaderData;
  const statuses: Status[] = ["been", "want", "recommend", "own"];
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6">
      <h1 className="text-2xl font-semibold">Saved</h1>
      <div className="flex flex-wrap gap-2">
        <Link to="/saved" className="btn btn-sm no-underline" aria-pressed={!status}>All</Link>
        {statuses.map((s) => <Link key={s} to={`/saved?status=${s}`} className="btn btn-sm no-underline" aria-pressed={status === s}>{STATUS_LABEL[s]}</Link>)}
      </div>
      {saved.items.length === 0 ? (
        <p className="text-sm muted">Nothing saved{status ? ` with status ${STATUS_LABEL[status]}` : ""} yet. Open any item and mark it.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {saved.items.map((item) => (
            <ItemRow key={item.id} item={item}>
              <StatusButtons entityId={item.entity.id} status={item.status ?? null} />
            </ItemRow>
          ))}
        </ul>
      )}
    </main>
  );
}
