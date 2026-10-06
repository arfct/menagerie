import { useNavigate, useOutletContext, useSearchParams } from "react-router";
import type { Route } from "./+types/collection.item";
import { EntityDetail } from "../components/EntityDetail";
import { Icon } from "../components/Icon";
import { ItemOverlay } from "../components/ItemOverlay";
import type { CollectionContext } from "../components/CollectionPage";
import { apiCall } from "../lib/api.server";
import { knownItem } from "../lib/cache";
import { typeMeta, type Entity, type Status } from "../lib/types";
import { useRoot } from "../root";
import { useFetcher } from "react-router";

// The open item, a child of its list (plans/10, URLs): a dialog over the
// list, grown from the clicked thumbnail by a view transition, with previous
// and next.

export async function loader({ request, params, context }: Route.LoaderArgs) {
  // A direct visit: the entity and the viewer's status, in parallel. Opened from its list, clientLoader answers without a call.
  const [res, mine] = await Promise.all([apiCall<Entity>(context, request, `/entities/${params.entityId}`), apiCall<{ status: Status | null }>(context, request, `/entities/${params.entityId}/status`)]);
  if (res.status === 404) throw new Response("Not found", { status: 404 });
  if (!res.ok) throw new Response("Error", { status: res.status });
  return { entity: res.data, status: mine.ok ? mine.data.status : null };
}

export async function clientLoader({ params, serverLoader }: Route.ClientLoaderArgs) {
  return knownItem(params.entityId) ?? serverLoader();
}

export function meta({ data }: Route.MetaArgs) {
  if (!data) return [];
  return [{ title: `${data.entity.title ?? typeMeta(data.entity).label} · Menagerie` }];
}

export default function CollectionItem({ loaderData }: Route.ComponentProps) {
  const ctx = useOutletContext<CollectionContext>();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const root = useRoot();
  const fetcher = useFetcher();
  const { entity } = loaderData;
  const idx = ctx.items.findIndex((i) => i.entity.id === entity.id);
  const item = idx >= 0 ? ctx.items[idx]! : null;
  const search = params.toString() ? `?${params}` : "";
  const go = (i: number) => navigate(`${ctx.data.basePath}/e/${ctx.items[i]!.entity.id}${search}`, { replace: true });
  const canEdit = ctx.data.collection.role === "edit" || ctx.data.collection.role === "admin";
  return (
    <ItemOverlay
      id={entity.id}
      title={entity.title ?? typeMeta(entity).label}
      subtitle={`${ctx.data.collection.kind === "saved" ? "Saved" : ctx.data.collection.title}${item ? ` · ${typeMeta(entity).label}` : ""}`}
      icon={<Icon name={typeMeta(entity).icon} className="muted" />}
      onClose={ctx.close}
      onPrev={idx > 0 ? () => go(idx - 1) : undefined}
      onNext={idx >= 0 && idx < ctx.items.length - 1 ? () => go(idx + 1) : undefined}
    >
      <EntityDetail
        key={entity.id}
        entity={entity}
        status={loaderData.status}
        editable={ctx.collections.filter((c) => (c.role === "admin" || c.role === "edit") && c.id !== ctx.data.collection.id)}
        item={item}
        collectionActionPath={ctx.data.basePath}
        canEditNote={canEdit}
        signedIn={Boolean(root?.me)}
        frameHeight={360}
        onRemove={canEdit && item ? () => { fetcher.submit({ intent: "remove", item_id: item.id }, { method: "post", action: ctx.data.basePath }); ctx.close(); } : undefined}
      />
    </ItemOverlay>
  );
}
