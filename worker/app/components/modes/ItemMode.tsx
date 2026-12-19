import type { QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { canonicalThingPath, idOfSegment, itemPathIn } from "../../lib/urls";
import { useAction } from "../../lib/action";
import { knownItem } from "../../lib/known";
import { itemShareHead } from "../../lib/meta";
import { itemShareUrl } from "../../lib/share";
import { useGo, useHere } from "../../lib/nav";
import { itemQuery } from "../../lib/queries";
import { useRoot } from "../../lib/session";
import { useState } from "react";
import { markWordsFor, typeMeta, type Entity, type Marks } from "../../lib/types";
import { Dialog } from "../Dialog";
import { collectionWrite } from "../../server/collections";
import { EntityDetail, EntityMenuItems, readsAsDocument } from "../EntityDetail";
import { drawsMap } from "../Renderer";
import { arrivedByAddress } from "../../lib/arrival";
import { ItemOverlay } from "../ItemOverlay";
import { useCollectionContext } from "./context";
import { itemView, useEmbedContext } from "../../lib/embedContext";

// The open item, a child of its list (plans/10, URLs): a dialog over the
// list, grown from the clicked thumbnail by a view transition, with previous
// and next. Opened from its list it needs no call; by address it loads.
// Opened by its address, or expanded from the dialog, it fills the screen at
// the same address (plans/74), with a way back to the list.

export interface ItemData { entity: Entity; marks: Marks | null }

/** The item named by the last segment, `{title-slug}-{id}` (plans/68); a bare id or an older slug redirects to that form. */
export function itemLoader({ context, params, location }: { context: { queryClient: QueryClient }; params: { entityId: string }; location: { pathname: string; searchStr: string } }): Promise<ItemData> | ItemData {
  const id = idOfSegment(params.entityId);
  const settle = (data: ItemData): ItemData => {
    const canonical = data?.entity ? canonicalThingPath(location.pathname, data.entity) : null;
    if (canonical) throw redirect({ href: `${canonical}${location.searchStr}`, replace: true, statusCode: 301 });
    return data;
  };
  const known = knownItem(id);
  return known ? settle(known) : context.queryClient.fetchQuery(itemQuery(id)).then(settle);
}

/** The item's tags, with the link preview Messages and other apps draw for its address (lib/meta.ts). */
export function itemHead({ loaderData, matches }: { loaderData?: ItemData; matches: readonly { loaderData?: unknown }[] }) {
  return loaderData ? itemShareHead(loaderData.entity, matches) : { meta: [] };
}

export function ItemMode({ entity: loaded, marks: loadedMarks }: ItemData) {
  const ctx = useCollectionContext();
  const go = useGo();
  const { search } = useHere();
  const root = useRoot();
  const act = useAction(collectionWrite, { extra: { collection_id: ctx.data.collection.id }, scope: "items" });
  const idx = ctx.items.findIndex((i) => i.entity.id === loaded.id);
  const item = idx >= 0 ? ctx.items[idx]! : null;
  // The list is what refreshes after a write; the loader's copy serves an item opened by address.
  const entity = item?.entity ?? loaded;
  const marks = item ? (item.marks ?? null) : loadedMarks;
  const step = (i: number) => go(`${itemPathIn(ctx.data.basePath, ctx.items[i]!.entity)}${search}`, { replace: true, preventScrollReset: true });
  const canEdit = ctx.data.collection.role === "edit" || ctx.data.collection.role === "admin";
  // The open item speaks over its collection to an embedding host (plans/67).
  const tab = new URLSearchParams(search).get("tab") === "links" ? "links" : "details";
  useEmbedContext(itemView({ entityId: entity.id, itemId: item?.id ?? null, name: entity.title ?? typeMeta(entity).label }, { id: ctx.data.collection.id, name: ctx.data.collection.title, saved: ctx.data.savedMode }, tab), 2);
  const drop = () => {
    if (!item) return;
    void act.submit({ intent: "remove", item_id: item.id });
    ctx.close();
  };
  // Leaving Saved asks whether the marks go too, and says which (plans/25).
  const [asking, setAsking] = useState(false);
  const [full, setFull] = useState(arrivedByAddress);
  const held = marks ? markSentence(entity, marks) : null;
  const remove = canEdit && item ? () => (ctx.data.savedMode && held ? setAsking(true) : drop()) : undefined;
  const forget = async () => {
    await fetch(`/api/entities/${entity.id}/marks`, { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ want: false, done: false, own: false, like: false }) });
    drop();
  };
  return (
    <>
    {asking && (
      <Dialog title="Remove from Saved?" onClose={() => setAsking(false)} actions={
        <>
          <button type="button" className="btn btn-text" onClick={() => setAsking(false)}>Cancel</button>
          <button type="button" className="btn btn-text" onClick={() => { setAsking(false); drop(); }}>Keep marks</button>
          <button type="button" className="btn btn-filled" onClick={() => { setAsking(false); void forget(); }}>Forget them too</button>
        </>
      }>
        <p className="body-large">{held} Forget that too, or keep it while the thing leaves Saved?</p>
      </Dialog>
    )}
    <ItemOverlay
      id={entity.id}
      label={entity.title ?? typeMeta(entity).label}
      back={ctx.data.collection.kind === "saved" ? "Saved" : ctx.data.collection.title}
      full={full}
      onExpand={() => setFull(true)}
      document={readsAsDocument(entity)}
      menu={<EntityMenuItems entity={entity} onRemove={remove} />}
      onClose={ctx.close}
      onDismiss={ctx.dismiss}
      onPrev={idx > 0 ? () => step(idx - 1) : undefined}
      onNext={idx >= 0 && idx < ctx.items.length - 1 ? () => step(idx + 1) : undefined}
      wide={drawsMap(entity)}
    >
      <EntityDetail
        key={entity.id}
        entity={entity}
        marks={marks}
        editable={ctx.collections.filter((c) => (c.role === "admin" || c.role === "edit") && c.id !== ctx.data.collection.id)}
        item={item}
        collectionId={ctx.data.collection.id}
        basePath={ctx.data.basePath}
        role={ctx.data.collection.role}
        token={ctx.data.token}
        canEditNote={canEdit}
        signedIn={Boolean(root.me)}
        frameHeight={full ? 420 : 360}
        level={full ? 1 : 2}
        onRemove={remove}
        menuInHeader
        // Saved is its owner's alone, so an address from it opens for no one else.
        shareUrl={ctx.data.savedMode ? null : itemShareUrl({ canonical: ctx.data.canonical, collectionId: ctx.data.collection.id, collectionTitle: ctx.data.collection.title, entityId: entity.id, title: entity.title, link: ctx.data.acl?.link, token: ctx.data.token })}
      />
    </ItemOverlay>
    </>
  );
}

/** "You've read this and own it." in the type's words, or null with no marks. */
function markSentence(e: Pick<Entity, "media_type" | "subtype">, m: Marks): string | null {
  const w = markWordsFor(e);
  const bits = [m.done && w.done ? w.done.label.toLowerCase() : null, m.want && w.want ? w.want.label.toLowerCase() : null, m.own && w.own ? w.own.label.toLowerCase() : null, m.like ? "like" : null].filter(Boolean) as string[];
  if (bits.length === 0) return null;
  const list = bits.length > 1 ? `${bits.slice(0, -1).join(", ")} and ${bits[bits.length - 1]}` : bits[0];
  return `You marked this: ${list}.`;
}
