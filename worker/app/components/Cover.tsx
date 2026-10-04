import { Icon } from "./Icon";
import { MarbleCover, marbleSpecOf } from "./MarbleCover";
import { typeMeta, type Entity, type Preview } from "../lib/types";

/** A tile for an item with no image: the type's icon on a tonal surface (plans/05, rule 4). */
export function TypeTile({ entity, className = "" }: { entity: Pick<Entity, "media_type" | "subtype">; className?: string }) {
  return (
    <div className={`tile ${className}`} aria-hidden>
      <Icon name={typeMeta(entity).icon} />
    </div>
  );
}

/** An item's picture in a card: its stored preview, a marble drawn in place, or its type's tile. */
export function EntityImage({ entity, mine }: { entity: Pick<Entity, "id" | "media_type" | "subtype" | "preview_url" | "body">; mine?: boolean }) {
  if (entity.preview_url) return <img src={entity.preview_url} alt="" loading="lazy" />;
  if (marbleSpecOf(entity)) return <MarbleCover entity={entity} mine={mine} className="h-full w-full" />;
  return <TypeTile entity={entity} />;
}

export function Thumb({ entity, size = 56, rounded = "rounded-squircle-sm" }: { entity: Pick<Entity, "media_type" | "subtype" | "preview_url" | "title"> & Partial<Pick<Entity, "id" | "body">>; size?: number; rounded?: string }) {
  return entity.preview_url ? (
    <img src={entity.preview_url} alt="" width={size} height={size} className={`${rounded} object-cover flex-none`} style={{ width: size, height: size }} loading="lazy" />
  ) : entity.id && marbleSpecOf({ media_type: entity.media_type, body: entity.body ?? null }) ? (
    <MarbleCover entity={{ id: entity.id, media_type: entity.media_type, body: entity.body ?? null }} className="flex-none" style={{ width: size, height: size }} />
  ) : (
    <div className={`tile ${rounded} flex-none`} style={{ width: size, height: size }} aria-hidden>
      <Icon name={typeMeta(entity).icon} className="!w-[40%] !h-[40%]" />
    </div>
  );
}

/**
 * The cover mosaic (plans/10, Layout): one image fills alone; two split; three
 * are one large tile and two small; four are a two-by-two grid. Items without
 * an image contribute a typed tile.
 */
export function CoverMosaic({ previews, className = "" }: { previews: Preview[]; className?: string }) {
  const n = Math.min(previews.length, 4);
  const cls = n === 0 ? "" : n === 1 ? "" : n === 2 ? "mosaic-2" : n === 3 ? "mosaic-3" : "mosaic-4";
  return (
    <div className={`cover rounded-squircle-md ${cls} ${className}`} aria-hidden>
      {n === 0 && <div className="tile"><Icon name="bookmarks" /></div>}
      {previews.slice(0, 4).map((p) => (p.preview_url ? <img key={p.entity_id} src={p.preview_url} alt="" loading="lazy" /> : <TypeTile key={p.entity_id} entity={p} />))}
    </div>
  );
}
