import { Link, redirect } from "react-router";
import type { Route } from "./+types/entity";
import { AddToList } from "../components/AddToList";
import { RenderFrame } from "../components/RenderFrame";
import { StatusButtons } from "../components/StatusButtons";
import { apiCall, envOf } from "../lib/api.server";
import type { Collection, CollectionSummary, Entity, Item, Status } from "../lib/types";
import { typeLabel } from "../lib/types";
import { useRoot } from "../root";

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const res = await apiCall<Entity>(context, request, `/entities/${params.id}`);
  if (res.status === 404) throw new Response("Not found", { status: 404 });
  if (!res.ok) throw new Response("Error", { status: res.status });
  const me = await apiCall(context, request, "/me");
  let status: Status | null = null;
  let collections: CollectionSummary[] = [];
  if (me.ok) {
    const [saved, mine] = await Promise.all([
      apiCall<Collection>(context, request, "/me/saved"),
      apiCall<{ items: CollectionSummary[] }>(context, request, "/collections"),
    ]);
    if (saved.ok) status = saved.data.items.find((i) => i.entity.id === params.id)?.status ?? null;
    if (mine.ok) collections = mine.data.items;
  }
  const env = envOf(context);
  return { entity: res.data, status, collections, signedIn: me.ok, linkExport: `${env.PUBLIC_ORIGIN}/api/entities/${params.id}/export?format=link` };
}

export function meta({ data }: Route.MetaArgs) {
  if (!data) return [{ title: "Not found" }];
  return [{ title: `${data.entity.title ?? typeLabel(data.entity)} · Collections` }, { name: "robots", content: "noindex" }];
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
      const created = await apiCall<Collection>(context, request, "/collections", { method: "POST", json: { title: "New list", visibility: "link" } });
      if (!created.ok) return { message: "Could not create a list" };
      collectionId = created.data.id;
    }
    const res = await apiCall<{ added: Item[]; skipped: string[] }>(context, request, `/collections/${collectionId}/items`, { method: "POST", json: { items: [{ entity_id: params.id }] } });
    if (!res.ok) return { message: "Could not add" };
    if (collectionId !== form.get("collection_id")) throw redirect(`/c/${collectionId}`);
    return { message: res.data.added.length ? "Added" : "Already in that list" };
  }
  return { message: "Unknown action" };
}

export default function EntityPage({ loaderData }: Route.ComponentProps) {
  const { entity: e, status, collections, signedIn } = loaderData;
  const root = useRoot();
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6">
      <header>
        <p className="text-xs muted uppercase tracking-wide">{typeLabel(e)}</p>
        <h1 className="text-2xl font-semibold">{e.title ?? typeLabel(e)}</h1>
        {e.aliases && e.aliases.length > 0 && (
          <p className="mt-1 text-xs muted break-all">{e.aliases.map((a) => (/^https?:/.test(a) ? <a key={a} href={a} rel="noopener noreferrer" target="_blank" className="mr-2">{a}</a> : <span key={a} className="mr-2">{a}</span>))}</p>
        )}
      </header>
      {root?.renderOrigin && <RenderFrame entity={e} height={420} />}
      <div className="flex flex-wrap items-center gap-3">
        {signedIn ? (
          <>
            <StatusButtons entityId={e.id} status={status} statuses={e.subtype === "Product" || e.subtype === "SoftwareApplication" ? ["own", "want", "recommend"] : ["been", "want", "recommend"]} />
            <AddToList entityId={e.id} collections={collections} />
          </>
        ) : (
          <Link to={`/login?next=/e/${e.id}`} className="btn btn-sm no-underline">Sign in to save</Link>
        )}
        <span className="grow" />
        <a className="btn btn-sm no-underline" href={`/api/entities/${e.id}/export?format=native`}>Download</a>
        <a className="btn btn-sm no-underline" href={loaderData.linkExport}>Ephemeral link</a>
      </div>
      <p className="text-xs muted">{e.size} bytes · {e.media_type}{e.subtype ? `; ${e.subtype}` : ""} · sha256 {e.content_hash.slice(0, 12)}…</p>
    </main>
  );
}
