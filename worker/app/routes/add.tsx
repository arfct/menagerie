import { redirect } from "react-router";
import type { Route } from "./+types/add";
import { AddFlow } from "../components/AddFlow";
import { apiCall } from "../lib/api.server";
import type { Collection, CollectionSummary } from "../lib/types";

// /add (plans/10, URLs): the global Add flow and the Web Share Target, which
// arrives with ?url=, ?title=, or ?text= prefilled.

export function meta() {
  return [{ title: "Add · Collections" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const prefill = url.searchParams.get("url") ?? url.searchParams.get("text") ?? url.searchParams.get("title") ?? "";
  const me = await apiCall(context, request, "/me");
  if (!me.ok) throw redirect(`/login?next=${encodeURIComponent(url.pathname + url.search)}`);
  const [saved, mine] = await Promise.all([apiCall<Collection>(context, request, "/me/saved"), apiCall<{ items: CollectionSummary[] }>(context, request, "/collections")]);
  const collections: CollectionSummary[] = [...(saved.ok ? [saved.data as CollectionSummary] : []), ...(mine.ok ? mine.data.items : [])];
  return { prefill, collections };
}

export default function Add({ loaderData }: Route.ComponentProps) {
  return (
    <main className="page mx-auto max-w-2xl">
      <div className="page-header"><h1 className="headline-medium">Add</h1></div>
      <p className="body-medium muted mt-2">A URL becomes the thing it points at. A name finds a place. Pasted JSON-LD stores as is.</p>
      <div className="mt-6"><AddFlow collections={loaderData.collections} initial={loaderData.prefill} /></div>
    </main>
  );
}
