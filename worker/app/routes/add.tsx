import { redirect } from "react-router";
import type { Route } from "./+types/add";
import { AddFlow } from "../components/AddFlow";
import { PageHeader } from "../components/PageHeader";
import { apiCall } from "../lib/api.server";
import type { Collection, CollectionSummary } from "../lib/types";

// /add (plans/10, URLs): the global Add flow and the Web Share Target, which
// arrives with ?url=, ?title=, or ?text= prefilled. ?make=marble opens the
// marble maker (plans/12).

export function meta() {
  return [{ title: "Add · Menagerie" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const prefill = url.searchParams.get("url") ?? url.searchParams.get("text") ?? url.searchParams.get("title") ?? "";
  const me = await apiCall(context, request, "/me");
  if (!me.ok) throw redirect(`/login?next=${encodeURIComponent(url.pathname + url.search)}`);
  const [saved, mine] = await Promise.all([apiCall<Collection>(context, request, "/me/saved"), apiCall<{ items: CollectionSummary[] }>(context, request, "/collections")]);
  const collections: CollectionSummary[] = [...(saved.ok ? [saved.data as CollectionSummary] : []), ...(mine.ok ? mine.data.items : [])];
  return { prefill, collections, make: url.searchParams.get("make") === "marble" ? ("marble" as const) : null };
}

export default function Add({ loaderData }: Route.ComponentProps) {
  return (
    <main className="page max-w-2xl">
      <h1 className="sr-only">Add</h1>
      <PageHeader caption="Links, places, photos, notes, files, and marbles. Menagerie saves each as the kind of thing it is." />
      <div className="mt-4 expanded:mt-2"><AddFlow key={loaderData.make ?? "field"} variant="composer" collections={loaderData.collections} initial={loaderData.prefill} make={loaderData.make} /></div>
    </main>
  );
}
