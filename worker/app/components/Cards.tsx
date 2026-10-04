import { Link } from "react-router";
import { CoverMosaic, Thumb, TypeTile } from "./Cover";
import { Icon } from "./Icon";
import { plural, timeAgo } from "../lib/format";
import { STATUS_LABEL, typeLabel, type CollectionSummary, type Item } from "../lib/types";
import { collectionPath } from "../lib/urls";
import { Avatar } from "./Avatar";

/** A collection in the library grid: cover, title, one metadata line (plans/09, Whitespace rule 3). */
export function CollectionCard({ c, viewerId }: { c: CollectionSummary; viewerId?: string | null }) {
  const own = viewerId === c.owner.id;
  const meta = [plural(c.item_count, "item"), c.visibility === "private" ? null : c.visibility, c.kind !== "list" && c.kind !== "saved" ? c.kind : null].filter(Boolean).join(" · ");
  return (
    <Link to={collectionPath(c, own)} className="group block" viewTransition>
      <CoverMosaic previews={c.previews} className="transition-transform duration-200 group-hover:scale-[1.01]" />
      <div className="mt-2 flex items-start gap-2">
        <div className="min-w-0 grow">
          <div className="title-medium truncate">{c.title}</div>
          <div className="label-medium muted truncate">{meta}</div>
        </div>
        {!own && <Avatar person={c.owner} size={24} />}
      </div>
    </Link>
  );
}

/** An item as a card, for the Grid view. */
export function ItemCard({ item, to, selected, onSelect, selecting }: { item: Item; to: string; selected?: boolean; onSelect?: () => void; selecting?: boolean }) {
  const e = item.entity;
  const body = (
    <>
      <div className="cover relative">
        {e.preview_url ? <img src={e.preview_url} alt="" loading="lazy" /> : <TypeTile entity={e} />}
        {selecting && (
          <span className={`absolute left-2 top-2 grid h-7 w-7 place-items-center rounded-full ${selected ? "bg-primary text-on-primary" : "bg-surface-lowest/80 text-on-surface-variant"}`}>
            <Icon name={selected ? "check" : "circle"} className="!h-5 !w-5" />
          </span>
        )}
      </div>
      <div className="mt-2">
        <div className="title-medium line-clamp-2">{e.title ?? typeLabel(e)}</div>
        <div className="label-medium muted truncate">
          {typeLabel(e)}
          {item.status ? ` · ${STATUS_LABEL[item.status]}` : ""}
          {typeof item.score === "number" ? ` · ${item.score.toFixed(1)}` : ""}
        </div>
        {item.note && <p className="body-medium mt-1 line-clamp-2">{item.note}</p>}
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
    <Link to={to} className="group block" viewTransition>
      {body}
    </Link>
  );
}

/** An item as a list row: thumbnail, title, note at two lines, status, adder (plans/09, Collection). */
export function ItemListRow({ item, to, showAdder, selected, onSelect, selecting, trailing, draggable, position }: {
  item: Item; to: string; showAdder?: boolean; selected?: boolean; onSelect?: () => void; selecting?: boolean; trailing?: React.ReactNode; draggable?: boolean; position?: number;
}) {
  const e = item.entity;
  const content = (
    <>
      {selecting && (
        <span className={`grid h-6 w-6 flex-none place-items-center rounded-full ${selected ? "bg-primary text-on-primary" : "text-on-surface-variant"}`}>
          <Icon name={selected ? "check" : "circle"} className="!h-5 !w-5" />
        </span>
      )}
      {draggable && <Icon name="drag" className="muted cursor-grab" />}
      {typeof position === "number" && <span className="label-large tabular muted w-6 text-right">{position}</span>}
      <Thumb entity={e} />
      <div className="min-w-0 grow">
        <div className="flex flex-wrap items-center gap-x-2">
          <span className="title-medium truncate">{e.title ?? typeLabel(e)}</span>
          <span className="label-medium muted">{typeLabel(e)}</span>
          {item.status && <span className="chip !h-6 !px-2 label-small selected">{STATUS_LABEL[item.status]}</span>}
          {typeof item.score === "number" && <span className="label-medium tabular muted">{item.score.toFixed(1)}</span>}
        </div>
        {item.note && <p className="body-medium mt-0.5 line-clamp-2">{item.note}</p>}
        {showAdder && (
          <p className="label-medium mt-0.5" style={{ color: "var(--md-tertiary)" }}>
            added by @{item.added_by.handle}{item.via ? ` via ${item.via}` : ""} · {timeAgo(item.created_at)}
          </p>
        )}
      </div>
      {trailing}
    </>
  );
  if (selecting) {
    return (
      <li>
        <button type="button" className={`row-item w-full text-left ${selected ? "selected" : ""}`} onClick={onSelect} aria-pressed={selected}>{content}</button>
      </li>
    );
  }
  return (
    <li className="h-entry">
      <Link to={to} className="row-item" viewTransition>{content}</Link>
    </li>
  );
}
