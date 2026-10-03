import { Link, useSearchParams } from "react-router";
import type { Route } from "./+types/saved";
import { CollectionPage } from "../components/CollectionPage";
import { Icon } from "../components/Icon";
import { apiCall } from "../lib/api.server";
import { collectionAction, loadSaved } from "../lib/collection.server";
import { typeKey, typeMeta, type CollectionSummary } from "../lib/types";

// Saved is a collection (plans/10, Structure): the same page as any list,
// plus a chip per type the person has saved anything of.

export function meta() {
  return [{ title: "Saved · Collections" }];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const data = await loadSaved(context, request);
  const mine = await apiCall<{ items: CollectionSummary[] }>(context, request, "/collections");
  const collections = [data.collection as CollectionSummary, ...(mine.ok ? mine.data.items : [])];
  return { ...data, collections };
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
  const chips = types.length > 1 ? (
    <div className="chip-row mt-4" role="group" aria-label="Type">
      <Link to="/saved" className="chip" aria-pressed={!type}>All</Link>
      {types.map(([k, n]) => {
        const [media_type, subtype] = k.split(";");
        const m = typeMeta({ media_type: media_type!, subtype: subtype ?? null });
        return <Link key={k} to={`/saved?type=${encodeURIComponent(k)}`} className="chip" aria-pressed={type === k}><Icon name={m.icon} />{m.plural} <span className="muted">{n}</span></Link>;
      })}
    </div>
  ) : null;
  return <CollectionPage data={loaderData} actionData={actionData} collections={loaderData.collections} typeFilter={type} chips={chips} />;
}
