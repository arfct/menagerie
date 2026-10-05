import { redirect } from "react-router";
import type { Route } from "./+types/entity";
import { EntityDetail } from "../components/EntityDetail";
import { Icon } from "../components/Icon";
import { apiCall, envOf } from "../lib/api.server";
import { typeMeta, type Collection, type CollectionSummary, type Entity, type Item, type Status } from "../lib/types";
import { useRoot } from "../root";

// An entity on its own (plans/10, URLs): the same content as the sheet, with
// "In your lists" and provenance. Status and add-to-list post here.

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const [res, me] = await Promise.all([apiCall<Entity>(context, request, `/entities/${params.id}`), apiCall(context, request, "/me")]);
  if (res.status === 404) throw new Response("Not found", { status: 404 });
  if (!res.ok) throw new Response("Error", { status: res.status });
  let status: Status | null = null;
  let collections: CollectionSummary[] = [];
  if (me.ok) {
    const [saved, mine] = await Promise.all([apiCall<Collection>(context, request, "/me/saved"), apiCall<{ items: CollectionSummary[] }>(context, request, "/collections")]);
    if (saved.ok) status = saved.data.items.find((i) => i.entity.id === params.id)?.status ?? null;
    if (mine.ok) collections = mine.data.items;
  }
  const env = envOf(context);
  return { entity: res.data, status, collections, signedIn: me.ok, linkExport: `${env.PUBLIC_ORIGIN}/api/entities/${params.id}/export?format=link` };
}

export function meta({ data }: Route.MetaArgs) {
  if (!data) return [{ title: "Not found" }];
  return [{ title: `${data.entity.title ?? typeMeta(data.entity).label} · Menagerie` }, { name: "robots", content: "noindex" }];
}

export async function action({ request, params, context }: Route.ActionArgs) {
  const form = await request.formData();
  const intent = String(form.get("intent"));
  if (intent === "status") {
    const status = String(form.get("status") ?? "");
    const res = await apiCall(context, request, `/entities/${params.id}/status`, { method: "PUT", json: { status: status || null } });
    return res.ok ? null : { message: "Could not save status" };
  }
  if (intent === "add") {
    let collectionId = String(form.get("collection_id") ?? "");
    if (collectionId === "__new__") {
      const created = await apiCall<Collection>(context, request, "/collections", { method: "POST", json: { title: "New collection", visibility: "private" } });
      if (!created.ok) return { message: "Could not create a collection" };
      collectionId = created.data.id;
    }
    const res = await apiCall<{ added: Item[]; skipped: string[] }>(context, request, `/collections/${collectionId}/items`, { method: "POST", json: { items: [{ entity_id: params.id }] } });
    if (!res.ok) return { message: "Could not add" };
    if (collectionId !== form.get("collection_id")) throw redirect(`/c/${collectionId}`);
    return { message: res.data.added.length ? "Added" : "Already in that collection" };
  }
  return { message: "Unknown action" };
}

export default function EntityPage({ loaderData }: Route.ComponentProps) {
  const { entity: e, status, collections, signedIn } = loaderData;
  const root = useRoot();
  void root;
  return (
    <main className="page max-w-3xl">
      <header className="page-header">
        <div className="flex items-center gap-3">
          <Icon name={typeMeta(e).icon} className="muted" />
          <div>
            <p className="label-medium muted">{typeMeta(e).label}</p>
            <h1 className="headline-medium">{e.title ?? typeMeta(e).label}</h1>
          </div>
        </div>
      </header>
      <div className="mt-6">
        <EntityDetail entity={e} status={status} inLists={collections} editable={collections.filter((c) => c.role === "admin" || c.role === "edit")} signedIn={signedIn} frameHeight={420} />
      </div>
      <p className="label-medium muted mt-8">{e.size} bytes · {e.media_type}{e.subtype ? `; ${e.subtype}` : ""} · sha256 {e.content_hash.slice(0, 12)}… · <a className="link" href={loaderData.linkExport}>ephemeral link</a></p>
    </main>
  );
}
