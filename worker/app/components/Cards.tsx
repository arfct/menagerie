import { Link, useViewTransitionState } from "react-router";
import { CoverMosaic, EntityImage, Thumb } from "./Cover";
import { useRoot } from "../root";
import { Icon } from "./Icon";
import { plural } from "../lib/format";
import { STATUS_LABEL, typeLabel, typeMeta, type CollectionSummary, type Item } from "../lib/types";
import { collectionPath } from "../lib/urls";
import { Avatar } from "./Avatar";
import { MoreButton, useContextMenu, useMenuDeps, type MenuEntry } from "./ContextMenu";
import { collectionEntries } from "../lib/menus";

/** A collection in a grid: a square cover, its count as a label, its title in italic (plans/11). */
export function CollectionCard({ c, viewerId }: { c: CollectionSummary; viewerId?: string | null }) {
  const own = viewerId === c.owner.id;
  // "12 recipes" when the collection has a type (plans/15), "12 things" otherwise;
  // "shared" for named grants, the preset's word for the rest.
  const count = c.type ? `${c.item_count} ${(c.item_count === 1 ? typeMeta(c.type).label : typeMeta(c.type).plural).toLowerCase()}` : plural(c.item_count, "thing");
  const audience = c.visibility === "private" || c.kind === "saved" ? null : c.visibility === "custom" ? "shared" : c.visibility;
  const label = [c.kind === "ranked" ? "Ranked" : null, count, audience].filter(Boolean).join(" · ");
  const deps = useMenuDeps();
  const path = collectionPath(c, own);
  const entries = () => collectionEntries({ c, path, admin: c.role === "admin", signedIn: Boolean(viewerId), here: "" }, deps);
  const menu = useContextMenu(entries);
  return (
    <div className="has-more group relative">
      <Link to={path} className="block" viewTransition prefetch="intent" {...menu}>
        <CoverMosaic previews={c.previews} className="transition-transform duration-200 group-hover:scale-[1.01]" />
        <div className="mt-2.5 flex items-start gap-2">
          <div className="min-w-0 grow">
            <div className="type-label truncate">{label}</div>
            <div className="title-serif mt-0.5 truncate text-[19px] leading-tight">{c.title}</div>
          </div>
          {!own && <Avatar person={c.owner} size={24} />}
        </div>
      </Link>
      <MoreButton entries={entries} label={`More for ${c.title}`} className="more-on-cover" />
    </div>
  );
}

/** An item as a card, for the Grid view. */
export function ItemCard({ item, to, selected, onSelect, selecting, menu, hero }: { item: Item; to: string; selected?: boolean; onSelect?: () => void; selecting?: boolean; menu?: () => MenuEntry[]; hero?: "auto" | "hero" | "none" }) {
  const e = item.entity;
  const me = useRoot()?.me;
  const menuProps = useContextMenu(menu ?? (() => []));
  // Opening this item turns its picture into the dialog (ItemOverlay); closing turns it back.
  const opening = useViewTransitionState(to);
  const body = (
    <>
      <div className={`cover relative ${e.preview_url ? "has-image" : ""}`} style={hero === "hero" || (opening && hero !== "none") ? { viewTransitionName: "item-hero" } : undefined}>
        <EntityImage entity={e} mine={Boolean(me && item.added_by.id === me.id)} />
        {selecting && (
          <span className={`absolute left-2 top-2 grid h-7 w-7 place-items-center rounded-full ${selected ? "bg-primary text-on-primary" : "bg-surface-lowest/80 text-on-surface-variant"}`}>
            <Icon name={selected ? "check" : "circle"} className="!h-5 !w-5" />
          </span>
        )}
      </div>
      <div className="mt-2">
        <div className="type-label truncate">{typeLine(item)}</div>
        <div className="title-medium line-clamp-2">{e.title ?? typeLabel(e)}</div>
        {item.note && <p className="margin-note small mt-1 line-clamp-3">{item.note}</p>}
      </div>
    </>
  );
  if (selecting) {
    return (
      <button type="button" className={`block w-full text-left ${selected ? "opacity-100" : ""}`} onClick={onSelect} aria-pressed={selected}>
        {body}
      </button>
    );
  }
  return (
    <div className="has-more group relative">
      <Link to={to} className="block" viewTransition prefetch="intent" {...menuProps}>
        {body}
      </Link>
      {menu && <MoreButton entries={menu} label={`More for ${e.title ?? typeLabel(e)}`} className="more-on-cover" />}
    </div>
  );
}

/** The label line above an item's title, set as type: type, status, score. */
function typeLine(item: Item): string {
  return [typeLabel(item.entity), item.status ? STATUS_LABEL[item.status] : null, typeof item.score === "number" ? item.score.toFixed(1) : null].filter(Boolean).join(" · ");
}

/**
 * An item as a list row, laid out like a herbarium sheet's label (brand round
 * 3): the type in tracked capitals, the name, then the person's note in the
 * margin voice, indented under the record. No boxes.
 */
export function ItemListRow({ item, to, selected, onSelect, selecting, trailing, draggable, position, menu, hero }: {
  item: Item; to: string; selected?: boolean; onSelect?: () => void; selecting?: boolean; trailing?: React.ReactNode; draggable?: boolean; position?: number; menu?: () => MenuEntry[]; hero?: "auto" | "hero" | "none";
}) {
  const e = item.entity;
  const me = useRoot()?.me;
  const menuProps = useContextMenu(menu ?? (() => []));
  const opening = useViewTransitionState(to);
  const content = (
    <>
      {selecting && (
        <span className={`mt-4 grid h-6 w-6 flex-none place-items-center rounded-full ${selected ? "bg-primary text-on-primary" : "text-on-surface-variant"}`}>
          <Icon name={selected ? "check" : "circle"} className="!h-5 !w-5" />
        </span>
      )}
      {draggable && <Icon name="drag" className="muted mt-4 cursor-grab" />}
      {typeof position === "number" && <span className="title-medium tabular muted w-6 pt-5 text-right">{position}</span>}
      <span className="flex-none" style={hero === "hero" || (opening && hero !== "none") ? { viewTransitionName: "item-hero" } : undefined}>
        <Thumb entity={e} size={56} rounded="rounded-squircle-md" mine={Boolean(me && item.added_by.id === me.id)} />
      </span>
      <div className="min-w-0 grow">
        <div className="type-label truncate">{typeLine(item)}</div>
        <div className="title-medium truncate">{e.title ?? typeLabel(e)}</div>
        {item.note && <p className="margin-note medium mt-1.5 line-clamp-3">{item.note}</p>}
      </div>
      {trailing}
    </>
  );
  if (selecting) {
    return (
      <li>
        <button type="button" className={`row-item specimen w-full text-left ${selected ? "selected" : ""}`} onClick={onSelect} aria-pressed={selected}>{content}</button>
      </li>
    );
  }
  return (
    <li className="h-entry has-more relative">
      <Link to={to} className="row-item specimen" viewTransition prefetch="intent" {...menuProps}>{content}</Link>
      {menu && <MoreButton entries={menu} label={`More for ${e.title ?? typeLabel(e)}`} className="more-on-row" />}
    </li>
  );
}
