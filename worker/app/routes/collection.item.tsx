import { useNavigate, useOutletContext, useSearchParams } from "react-router";
import type { Route } from "./+types/collection.item";
import { EntityDetail } from "../components/EntityDetail";
import { Icon } from "../components/Icon";
import { SideSheet, useSheetMode } from "../components/SideSheet";
import type { CollectionContext } from "../components/CollectionPage";
import { apiCall } from "../lib/api.server";
import { typeMeta, type Collection, type CollectionSummary, type Entity, type Status } from "../lib/types";
import { useRoot } from "../root";
import { useFetcher } from "react-router";

// The open item, a child of its list (plans/10, URLs): the side sheet from
// expanded up, modal at medium, a page on compact, with previous and next.

export async function loader({ request, params, context }: Route.LoaderArgs) {
  const [res, me] = await Promise.all([apiCall<Entity>(context, request, `/entities/${params.entityId}`), apiCall(context, request, "/me")]);
  if (res.status === 404) throw new Response("Not found", { status: 404 });
  if (!res.ok) throw new Response("Error", { status: res.status });
  let status: Status | null = null;
  let inLists: CollectionSummary[] = [];
  if (me.ok) {
    const [saved, mine] = await Promise.all([apiCall<Collection>(context, request, "/me/saved"), apiCall<{ items: CollectionSummary[] }>(context, request, "/collections")]);
    if (saved.ok) status = saved.data.items.find((i) => i.entity.id === params.entityId)?.status ?? null;
    if (mine.ok) inLists = mine.data.items;
  }
  return { entity: res.data, status, inLists };
}

export function meta({ data }: Route.MetaArgs) {
  if (!data) return [];
  return [{ title: `${data.entity.title ?? typeMeta(data.entity).label} · Menagerie` }];
}

export default function CollectionItem({ loaderData }: Route.ComponentProps) {
  const ctx = useOutletContext<CollectionContext>();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const mode = useSheetMode();
  const root = useRoot();
  const fetcher = useFetcher();
  const { entity } = loaderData;
  const idx = ctx.items.findIndex((i) => i.entity.id === entity.id);
  const item = idx >= 0 ? ctx.items[idx]! : null;
  const search = params.toString() ? `?${params}` : "";
  const go = (i: number) => navigate(`${ctx.data.basePath}/e/${ctx.items[i]!.entity.id}${search}`, { replace: true });
  const canEdit = ctx.data.collection.role === "edit" || ctx.data.collection.role === "admin";
  const inLists = loaderData.inLists.filter((c) => c.id !== ctx.data.collection.id);
  return (
    <SideSheet
      mode={mode}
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
        inLists={inLists}
        editable={ctx.collections.filter((c) => (c.role === "admin" || c.role === "edit") && c.id !== ctx.data.collection.id)}
        item={item}
        collectionActionPath={ctx.data.basePath}
        canEditNote={canEdit}
        signedIn={Boolean(root?.me)}
        frameHeight={mode === "page" ? 360 : 320}
        onRemove={canEdit && item ? () => { fetcher.submit({ intent: "remove", item_id: item.id }, { method: "post", action: ctx.data.basePath }); ctx.close(); } : undefined}
      />
    </SideSheet>
  );
}
