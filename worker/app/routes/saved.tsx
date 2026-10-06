import { Link, useSearchParams, type ShouldRevalidateFunctionArgs } from "react-router";
import type { Route } from "./+types/saved";
import { CollectionPage } from "../components/CollectionPage";
import { apiCall } from "../lib/api.server";
import { cached } from "../lib/cache";
import { collectionAction, loadSaved } from "../lib/collection.server";
import { typeKey, typeMeta, type CollectionSummary } from "../lib/types";

// Saved is a collection (plans/10, Structure): the same page as any list,
// plus a chip per type the person has saved anything of.

export function meta() {
  return [{ title: "Saved · Menagerie" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const [data, mine] = await Promise.all([loadSaved(context, request), apiCall<{ items: CollectionSummary[] }>(context, request, "/collections")]);
  const collections = [data.collection as CollectionSummary, ...(mine.ok ? mine.data.items : [])];
  return { ...data, collections };
}

export async function clientLoader({ request, serverLoader }: Route.ClientLoaderArgs) {
  return cached("saved", request, serverLoader);
}
// During hydration serverLoader hands back the server-rendered data without a request, which seeds the memory.
clientLoader.hydrate = true as const;

/** Opening, closing, or stepping through items keeps the list as it is; a new list, a new filter, or a write reloads it. */
export function shouldRevalidate({ formMethod, currentUrl, nextUrl, currentParams, nextParams, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  if (formMethod || currentUrl.href === nextUrl.href) return defaultShouldRevalidate;
  return currentParams.handleAt !== nextParams.handleAt || currentParams.slug !== nextParams.slug || currentUrl.search !== nextUrl.search;
}

export async function action({ request, context }: Route.ActionArgs) {
  const data = await loadSaved(context, request);
  return collectionAction(context, request, data.collection.id);
}

export default function Saved({ loaderData, actionData }: Route.ComponentProps) {
  const [params] = useSearchParams();
  const type = params.get("type");
  const counts = new Map<string, number>();
  for (const i of loaderData.collection.items) counts.set(typeKey(i.entity), (counts.get(typeKey(i.entity)) ?? 0) + 1);
  const types = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  // The types saved, as a filter set in type: the selected one in green.
  const chips = types.length > 1 ? (
    <nav className="mt-5 flex flex-wrap gap-x-6 gap-y-2" aria-label="Type">
      <Link to="/saved" className="type-filter" aria-current={!type ? "true" : undefined}>All</Link>
      {types.map(([k, n]) => {
        const [media_type, subtype] = k.split(";");
        const m = typeMeta({ media_type: media_type!, subtype: subtype ?? null });
        return <Link key={k} to={`/saved?type=${encodeURIComponent(k)}`} className="type-filter" aria-current={type === k ? "true" : undefined}>{m.plural} {n}</Link>;
      })}
    </nav>
  ) : null;
  return <CollectionPage data={loaderData} actionData={actionData} collections={loaderData.collections} typeFilter={type} chips={chips} />;
}
