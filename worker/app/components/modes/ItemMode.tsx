import type { QueryClient } from "@tanstack/react-query";
import { useAction } from "../../lib/action";
import { knownItem } from "../../lib/known";
import { entityHead } from "../../lib/meta";
import { useGo, useHere } from "../../lib/nav";
import { itemQuery } from "../../lib/queries";
import { useRoot } from "../../lib/session";
import { typeMeta, type Entity, type Status } from "../../lib/types";
import { collectionWrite } from "../../server/collections";
import { EntityDetail, EntityMenuItems } from "../EntityDetail";
import { Icon } from "../Icon";
import { ItemOverlay } from "../ItemOverlay";
import { useCollectionContext } from "./context";

// The open item, a child of its list (plans/10, URLs): a dialog over the
// list, grown from the clicked thumbnail by a view transition, with previous
// and next. Opened from its list it needs no call; by address it loads.

export interface ItemData { entity: Entity; status: Status | null }

export function itemLoader({ context, params }: { context: { queryClient: QueryClient }; params: { entityId: string } }): Promise<ItemData> | ItemData {
  return knownItem(params.entityId) ?? context.queryClient.fetchQuery(itemQuery(params.entityId));
}

export function itemHead({ loaderData }: { loaderData?: ItemData }) {
  return loaderData ? entityHead(loaderData.entity) : { meta: [] };
}

export function ItemMode({ entity: loaded, status: loadedStatus }: ItemData) {
  const ctx = useCollectionContext();
  const go = useGo();
  const { search } = useHere();
  const root = useRoot();
  const act = useAction(collectionWrite, { extra: { collection_id: ctx.data.collection.id }, scope: "items" });
  const idx = ctx.items.findIndex((i) => i.entity.id === loaded.id);
  const item = idx >= 0 ? ctx.items[idx]! : null;
  // The list is what refreshes after a write; the loader's copy serves an item opened by address.
  const entity = item?.entity ?? loaded;
  const status = item ? (item.status ?? null) : loadedStatus;
  const step = (i: number) => go(`${ctx.data.basePath}/e/${ctx.items[i]!.entity.id}${search}`, { replace: true });
  const canEdit = ctx.data.collection.role === "edit" || ctx.data.collection.role === "admin";
  const remove = canEdit && item ? () => { void act.submit({ intent: "remove", item_id: item.id }); ctx.close(); } : undefined;
  return (
    <ItemOverlay
      id={entity.id}
      title={entity.title ?? typeMeta(entity).label}
      subtitle={`${ctx.data.collection.kind === "saved" ? "Saved" : ctx.data.collection.title}${item ? ` · ${typeMeta(entity).label}` : ""}`}
      icon={<Icon name={typeMeta(entity).icon} className="muted" />}
      menu={<EntityMenuItems entity={entity} onRemove={remove} />}
      onClose={ctx.close}
      onPrev={idx > 0 ? () => step(idx - 1) : undefined}
      onNext={idx >= 0 && idx < ctx.items.length - 1 ? () => step(idx + 1) : undefined}
    >
      <EntityDetail
        key={entity.id}
        entity={entity}
        status={status}
        editable={ctx.collections.filter((c) => (c.role === "admin" || c.role === "edit") && c.id !== ctx.data.collection.id)}
        item={item}
        collectionId={ctx.data.collection.id}
        basePath={ctx.data.basePath}
        role={ctx.data.collection.role}
        token={ctx.data.token}
        canEditNote={canEdit}
        signedIn={Boolean(root.me)}
        frameHeight={360}
        onRemove={remove}
        menuInHeader
      />
    </ItemOverlay>
  );
}
