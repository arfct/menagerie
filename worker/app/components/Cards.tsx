import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { hero as heroStore } from "../lib/hero";
import { Link } from "../lib/nav";
import { CoverMosaic, EntityImage, Thumb } from "./Cover";
import { useRoot } from "../lib/session";
import { Icon } from "./Icon";
import { DEFAULT_DISPLAY } from "@menagerie/spec/catalog";
import { countOf, describeEntity, iconName, typeLabel, typeMeta, type CollectionSummary, type Display, type IconName, type Item } from "../lib/types";
import { typeLine } from "../lib/listing";
import { hostOf } from "../lib/format";
import { collectionPath } from "../lib/urls";
import { Avatar } from "./Avatar";
import { useContextMenu, useMenuDeps, type MenuEntry } from "./ContextMenu";
import { collectionEntries } from "../lib/menus";
import { useItemDnd, useRailTarget, type Edge, type ItemDndContext } from "./ItemDnd";
import { HeartSummary } from "./Heart";

/** Where a drop would land beside an item (plans/52): a line on that edge. */
function DropLine({ edge }: { edge: Edge | null }) {
  return edge ? <span className="drop-line" data-edge={edge} aria-hidden /> : null;
}

/** The mark on the item chosen as the collection's picture (plans/51), read from `cover_item_id`. */
function CoverMark({ className = "" }: { className?: string }) {
  return (
    <span className={`cover-mark ${className}`} title="The collection's thumbnail">
      <Icon name="image" />
      <span className="cover-mark-word" aria-hidden>Thumbnail</span>
      <span className="sr-only">The collection's thumbnail</span>
    </span>
  );
}

/** A collection in a grid: a square cover, its count as a label, its title in italic (plans/11). */
export function CollectionCard({ c, viewerId }: { c: CollectionSummary; viewerId?: string | null }) {
  const own = viewerId === c.owner.id;
  // "12 recipes" when the collection has a type (plans/15), "12 things" otherwise;
  // "shared" for named grants, the preset's word for the rest.
  const count = countOf(c, c.item_count);
  const audience = c.visibility === "private" || c.kind === "saved" ? null : c.visibility === "custom" ? "shared" : c.visibility;
  const label = [c.default_sort?.startsWith("rank") ? "Ranked" : null, count, audience].filter(Boolean).join(" · ");
  const deps = useMenuDeps();
  const path = collectionPath(c, own);
  const entries = () => collectionEntries({ c, path, admin: c.role === "admin", signedIn: Boolean(viewerId), here: "" }, deps);
  const menu = useContextMenu(entries);
  // A collection the viewer can add to takes drops here as it does in the rail (plans/52), so a drag that opened this page from "All N" carries on.
  const canAdd = Boolean(viewerId) && (c.role === "admin" || c.role === "edit");
  const { ref, over } = useRailTarget(canAdd ? { kind: "collection", collectionId: c.kind === "saved" ? null : c.id, canEdit: true, title: c.kind === "saved" ? "Saved" : c.title, path, saved: c.kind === "saved" } : null);
  return (
    <div className={`collection-card group relative ${over ? "drop-over" : ""}`}>
      <Link ref={ref} to={path} className="block" viewTransition prefetch="intent" {...menu}>
        <CoverMosaic previews={c.previews} className="transition-transform duration-200 group-hover:scale-[1.01]" />
        <div className="mt-2.5 flex items-start gap-2">
          <div className="min-w-0 grow">
            <div className="type-label truncate">{label}</div>
            <div className="title-serif mt-0.5 truncate text-[19px] leading-tight">{c.title}</div>
          </div>
          {!own && <Avatar person={c.owner} size={24} />}
        </div>
      </Link>
    </div>
  );
}

/** Calls `onNear` while the element is within 600px of the screen, as LoadMore's sentinel does; the latest callback, observed once. */
function useNear<T extends Element>(onNear?: () => void) {
  const ref = useRef<T>(null);
  const latest = useRef(onNear);
  useEffect(() => {
    latest.current = onNear;
  });
  const watching = Boolean(onNear);
  useEffect(() => {
    const el = ref.current;
    if (!el || !watching) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) latest.current?.();
    }, { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [watching]);
  return ref;
}

/**
 * Where a card will be, for a thing not loaded yet (plans/73): its cover at the display's shape and a title's line, in the grid the
 * loaded cards are in. The first of a run asks for the next page as it nears the screen (`onNear`).
 */
export function ItemCardPlaceholder({ display = DEFAULT_DISPLAY, onNear }: { display?: Display; onNear?: () => void }) {
  const ref = useNear<HTMLLIElement>(onNear);
  return (
    <li ref={ref} className="item-placeholder" aria-hidden="true">
      {display.preview !== "none" && <div className="cover placeholder-block" style={{ aspectRatio: display.ratio }} />}
      <div className={`title-medium ${display.preview === "none" ? "" : "mt-2"}`}>
        <span className="placeholder-line w-1/2" />
      </div>
    </li>
  );
}

/** Where a row will be, for a thing not loaded yet (plans/73): its picture and two lines of words. The first of a run asks for the next page (`onNear`). */
export function ItemRowPlaceholder({ onNear }: { onNear?: () => void }) {
  const ref = useNear<HTMLLIElement>(onNear);
  return (
    <li ref={ref} className="item-placeholder" aria-hidden="true">
      <div className="row-item specimen">
        <div className="placeholder-block h-14 w-14 flex-none rounded-squircle-md" />
        <div className="min-w-0 grow pt-1">
          <div className="placeholder-line w-1/4" />
          <div className="placeholder-line mt-1.5 w-1/2" />
        </div>
      </div>
    </li>
  );
}

/** An item as a card, for the Grid view. `showType` is false in a single-type list, where the header says the type once (plans/35). */
export function ItemCard({ item, to, selected, onSelect, selecting, menu, hero, display = DEFAULT_DISPLAY, showType = true, dnd = null, cover = false }: { item: Item; to: string; /** This item is the collection's picture (plans/51). */ cover?: boolean; selected?: boolean; onSelect?: () => void; selecting?: boolean; menu?: () => MenuEntry[]; hero?: "auto" | "hero" | "none"; display?: Display; showType?: boolean; /** Dragging and dropping beside it (plans/52); null when it can't move. */ dnd?: ItemDndContext | null }) {
  const e = shownEntity(item);
  const { ref: dragRef, edge, dragging } = useItemDnd<HTMLDivElement>(item, dnd);
  const me = useRoot()?.me;
  const menuProps = useContextMenu(menu ?? (() => []));
  // Opening this item turns its picture into the dialog (ItemOverlay); closing turns it back.
  const words = describeEntity(e);
  const heroStyle = hero === "hero" ? { viewTransitionName: "item-hero" } : undefined;
  // Marked before the navigation starts, so the old snapshot has the name on this picture.
  const mark = () => flushSync(() => heroStore.set(e.id));
  // The type's display (plans/20): what the cover shows, where a picture sits, whether it has a frame.
  const coverClass = ["cover relative", display.frame ? "" : "frameless", display.align === "top-left" ? "align-top-left" : "", display.preview === "image" && e.preview_url && display.frame ? "has-image" : ""].filter(Boolean).join(" ");
  const tick = selecting && (
    <span className={`absolute left-2 top-2 grid h-7 w-7 place-items-center rounded-full ${selected ? "bg-primary text-on-primary" : "bg-surface-lowest/80 text-on-surface-variant"}`}>
      <Icon name={selected ? "check" : "circle"} className="!h-5 !w-5" />
    </span>
  );
  const body = (
    <>
      {display.preview !== "none" && (
        <div className={coverClass} style={{ ...heroStyle, aspectRatio: display.ratio }}>
          {display.preview === "text" ? (
            <div className="cover-text"><span className="title-large line-clamp-4">{words.title ?? typeLabel(e)}</span>{words.subtitle && <span className="body-small muted line-clamp-2">{words.subtitle}</span>}</div>
          ) : display.preview === "icon" ? (
            <div className="cover-icon"><Icon name={iconFor(e)} /></div>
          ) : (
            <EntityImage entity={e} mine={Boolean(me && item.added_by.id === me.id)} />
          )}
          {tick}
          {cover && <CoverMark />}
        </div>
      )}
      <div className={`${display.preview === "none" ? "relative" : "mt-2"} ${display.caption === "center" ? "text-center" : ""}`} style={display.preview === "none" ? heroStyle : undefined}>
        {display.preview === "none" && tick}
        {display.preview === "none" && cover && <CoverMark className="inline" />}
        <div className="type-label truncate">{typeLine(item, showType)}</div>
        <div className="p-name title-medium line-clamp-2">{words.title ?? typeLabel(e)}</div>
        {words.subtitle && display.preview !== "text" && <div className="p-summary body-small muted line-clamp-1">{words.subtitle}</div>}
        <PageLine page={e.page} />
        {item.tags && item.tags.length > 0 && <TagLine tags={item.tags} />}
        <SourceLine source={item.source} />
        <HeartSummary reactions={item.reactions} className="heart-card" />
        {/* Two lines in a phone's half-width column, three where a card is wider. */}
        {item.note && <p className="e-content margin-note small mt-1 line-clamp-2 compact:line-clamp-3">{item.note}</p>}
      </div>
    </>
  );
  if (selecting) {
    return (
      <div ref={dragRef} className={`relative ${dnd ? "dnd-item" : ""} ${dragging ? "dnd-dragging" : ""}`} data-item-id={item.id}>
        <button type="button" className={`block w-full text-left ${selected ? "opacity-100" : ""}`} onClick={onSelect} aria-pressed={selected}>
          {body}
        </button>
        <DropLine edge={edge} />
      </div>
    );
  }
  // The context menu answers a right click or a long press; nothing sits on the picture.
  return (
    <div ref={dragRef} className={`h-entry group relative ${dnd ? "dnd-item" : ""} ${dragging ? "dnd-dragging" : ""}`} data-item-id={item.id}>
      {/* The item opens as a dialog over the list, so the list keeps its place. The card drags, not the link (plans/52). */}
      <Link to={to} className="u-url block" viewTransition preventScrollReset prefetch="intent" draggable={dnd ? false : undefined} {...menuProps} onClick={mark}>
        {body}
      </Link>
      <DropLine edge={edge} />
    </div>
  );
}

/** The item's thing with the item's own picture in place of the shared one, when it has one (plans/38), with its chosen link's blur and size (plans/65). */
export function shownEntity(item: Item): Item["entity"] {
  return item.image ? { ...item.entity, preview_url: item.image, preview_hash: item.image_hash ?? null, preview_width: item.image_width ?? null, preview_height: item.image_height ?? null } : item.entity;
}

/**
 * A thing as a rich link (plans/38): the rating its canonical page gives,
 * with the count, then that page's domain, so the rating reads as the site's.
 * "4.8★ (4,981) · maps.google.com". Linked to the page where `link` is set.
 */
export function PageLine({ page, link = false, className = "label-medium muted truncate" }: { page: Item["entity"]["page"]; link?: boolean; className?: string }) {
  if (!page) return null;
  const rating = typeof page.rating === "number" ? `${page.rating.toFixed(1)}★${typeof page.rating_count === "number" ? ` (${page.rating_count.toLocaleString("en-US")})` : ""}` : null;
  const domain = link ? <a href={page.url} className="text-on-surface underline" target="_blank" rel="noopener noreferrer">{page.domain}</a> : page.domain;
  return (
    <div className={className} title={rating && page.site_name ? `${rating} on ${page.site_name}` : undefined}>
      {rating && <>{rating} · </>}{domain}
    </div>
  );
}

/** Where the thing came from (plans/37), quietly, under the tags: a person, a name, or a link's site. */
function SourceLine({ source }: { source: Item["source"] }) {
  const label = source?.person ? source.person.display_name || `@${source.person.handle}` : source?.name || (source?.url ? hostOf(source.url) : null);
  return label ? <div className="label-medium muted truncate">via {label}</div> : null;
}

/** An item's tags, quietly, under its title (plans/20). */
function TagLine({ tags }: { tags: string[] }) {
  return <div className="tag-line label-medium muted truncate">{tags.map((t) => `#${t}`).join(" ")}</div>;
}

/** The icon an entity names for itself (a Material Symbols name in its body's `icon`), else its type's. */
function iconFor(e: Item["entity"]): IconName {
  try {
    const named = e.body ? (JSON.parse(e.body) as { icon?: unknown }).icon : null;
    return iconName(named) ?? typeMeta(e).icon;
  } catch {
    return typeMeta(e).icon;
  }
}

/**
 * An item as a list row, laid out like a herbarium sheet's label (brand round
 * 3): the type in tracked capitals, the name, then the person's note in the
 * margin voice, indented under the record. No boxes. In a single-type list
 * the type line leaves the type out (plans/35) but keeps its height, so the
 * handle, the tick, and the rank stay level with the name.
 */
export function ItemListRow({ item, to, selected, onSelect, selecting, trailing, draggable, position, menu, hero, onPoint, showType = true, dnd = null, cover = false }: {
  item: Item; to: string; selected?: boolean; onSelect?: () => void; selecting?: boolean; trailing?: React.ReactNode; draggable?: boolean; position?: number; menu?: () => MenuEntry[]; hero?: "auto" | "hero" | "none";
  /** Called as the pointer comes onto the row, and with null as it leaves (the side map follows it). */
  onPoint?: (id: string | null) => void;
  showType?: boolean;
  /** Dragging and dropping beside it (plans/52); null when it can't move. */
  dnd?: ItemDndContext | null;
  /** This item is the collection's picture (plans/51). */
  cover?: boolean;
}) {
  const e = shownEntity(item);
  const { ref: dragRef, edge, dragging } = useItemDnd<HTMLLIElement>(item, dnd);
  const dndClass = `${dnd ? "dnd-item" : ""} ${dragging ? "dnd-dragging" : ""}`;
  const me = useRoot()?.me;
  const menuProps = useContextMenu(menu ?? (() => []));
  const words = describeEntity(e);
  const mark = () => flushSync(() => heroStore.set(e.id));
  const content = (
    <>
      {selecting && (
        <span className={`mt-4 grid h-6 w-6 flex-none place-items-center rounded-full ${selected ? "bg-primary text-on-primary" : "text-on-surface-variant"}`}>
          <Icon name={selected ? "check" : "circle"} className="!h-5 !w-5" />
        </span>
      )}
      {draggable && <Icon name="drag" className="muted mt-4 cursor-grab" />}
      {typeof position === "number" && <span className="title-medium tabular muted w-6 pt-5 text-right">{position}</span>}
      <span className="relative flex-none" style={hero === "hero" ? { viewTransitionName: "item-hero" } : undefined}>
        <Thumb entity={e} size={56} rounded="rounded-squircle-md" mine={Boolean(me && item.added_by.id === me.id)} />
        {cover && <CoverMark className="small" />}
      </span>
      <div className="min-w-0 grow">
        <div className="type-label truncate">{typeLine(item, showType)}</div>
        <div className="p-name title-medium truncate">{words.title ?? typeLabel(e)}</div>
        {words.subtitle && <div className="p-summary body-small muted truncate">{words.subtitle}</div>}
        <PageLine page={e.page} />
        {item.tags && item.tags.length > 0 && <TagLine tags={item.tags} />}
        <SourceLine source={item.source} />
        <HeartSummary reactions={item.reactions} className="heart-card" />
        {item.note && <p className="e-content margin-note medium mt-1.5 line-clamp-2 compact:line-clamp-3">{item.note}</p>}
      </div>
      {trailing}
    </>
  );
  if (selecting) {
    return (
      <li ref={dragRef} className={`relative ${dndClass}`} data-item-id={item.id}>
        <button type="button" className={`row-item specimen w-full text-left ${selected ? "selected" : ""}`} onClick={onSelect} aria-pressed={selected}>{content}</button>
        <DropLine edge={edge} />
      </li>
    );
  }
  return (
    <li ref={dragRef} className={`h-entry relative ${dndClass}`} data-item-id={item.id} onMouseEnter={onPoint ? () => onPoint(e.id) : undefined} onMouseLeave={onPoint ? () => onPoint(null) : undefined}>
      <Link to={to} className="u-url row-item specimen" viewTransition preventScrollReset prefetch="intent" draggable={dnd ? false : undefined} {...menuProps} onClick={mark}>{content}</Link>
      <DropLine edge={edge} />
    </li>
  );
}
