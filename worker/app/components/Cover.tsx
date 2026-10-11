import { useCallback, useState, type CSSProperties } from "react";
import { Icon } from "./Icon";
import { usePlaceholder } from "../lib/placeholder";
import { canRender, isTextType, Renderer } from "./Renderer";
import { displayFor, typeMeta, type Entity, type Preview } from "../lib/types";

// A drawn cover (plans/13, Preview): the first time the owner sees a thing
// whose renderer draws previews but has no stored picture, the preview is
// asked for its PNG and stored, so crawlers, share cards, and other clients
// get one too. Once per thing per visit.
const stored = new Set<string>();
async function storeCover(id: string, png: Blob) {
  if (stored.has(id)) return;
  stored.add(id);
  const bytes = new Uint8Array(await png.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  await fetch(`/api/entities/${id}/preview`, { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ png_base64: btoa(bin) }) }).catch(() => undefined);
}

type Drawable = Pick<Entity, "id" | "media_type" | "subtype" | "preview_url" | "body"> & Partial<Pick<Entity, "preview_hash">>;

/**
 * A thing's picture (plans/29): its ThumbHash paints the box, and the
 * source fades in over it once it has loaded, so a card goes from a soft
 * version of the picture to the picture. A source that fails leaves the
 * hash in place. Outside sources are asked without a referrer, so they
 * don't learn which page asked. A picture the browser already has shows
 * at once, with no fade.
 */
export function PreviewImage({ src, hash, className = "", style, width, height }: { src: string; hash?: string | null; className?: string; style?: CSSProperties; width?: number; height?: number }) {
  const placeholder = usePlaceholder(hash);
  // The source still on its way, so it is held clear until it lands; and the one that failed, so a new source gets its own try.
  const [loading, setLoading] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const img = useCallback((el: HTMLImageElement | null) => {
    if (!el) return;
    const at = el.getAttribute("src");
    // A failure before hydration fires no onError; a finished image with no pixels is one.
    if (el.complete) setFailedSrc(el.naturalWidth === 0 ? at : null);
    else setLoading(at);
  }, []);
  return (
    <span className={`preview-image ${className}`} style={{ ...style, ...placeholder }} aria-hidden>
      {failedSrc !== src && (
        <img
          ref={img}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          width={width}
          height={height}
          className={loading === src ? "is-loading" : undefined}
          onLoad={() => setLoading(null)}
          onError={() => setFailedSrc(src)}
        />
      )}
    </span>
  );
}

/** The renderer's preview of a thing, when its type draws one and the bytes are at hand. */
function DrawnPreview({ entity, mine, className = "" }: { entity: Drawable; mine?: boolean; className?: string }) {
  const ask = Boolean(mine) && !stored.has(entity.id);
  return <Renderer entity={{ ...entity, title: null }} body={entity.body} mode="preview" className={`bare ${className}`} image={ask} onMessage={(m) => { if (m.image && ask) void storeCover(entity.id, m.image); }} />;
}

// A text thing's preview needs its text at hand; a binary one (a font, plans/42) is fetched by the renderer.
const drawable = (e: Pick<Entity, "media_type" | "subtype" | "body">) => (Boolean(e.body) || !isTextType(e.media_type)) && canRender(e, "preview");

/** A tile for an item with no image: the type's icon on a tonal surface (plans/05, rule 4). */
export function TypeTile({ entity, className = "" }: { entity: Pick<Entity, "media_type" | "subtype">; className?: string }) {
  return (
    <div className={`tile ${className}`} aria-hidden>
      <Icon name={typeMeta(entity).icon} />
    </div>
  );
}

/** An item's picture in a card: its stored preview, its renderer's preview drawn in place, or its type's tile. */
export function EntityImage({ entity, mine }: { entity: Drawable; mine?: boolean }) {
  if (entity.preview_url) return <PreviewImage src={entity.preview_url} hash={entity.preview_hash} />;
  if (drawable(entity)) return <DrawnPreview entity={entity} mine={mine} className="h-full w-full" />;
  return <TypeTile entity={entity} />;
}

export function Thumb({ entity, size = 56, rounded = "rounded-squircle-sm", mine }: { entity: Pick<Entity, "media_type" | "subtype" | "preview_url" | "title"> & Partial<Pick<Entity, "id" | "body" | "preview_hash">>; size?: number; rounded?: string; mine?: boolean }) {
  return entity.preview_url ? (
    <PreviewImage src={entity.preview_url} hash={entity.preview_hash} width={size} height={size} className={`${rounded} flex-none`} style={{ width: size, height: size }} />
  ) : entity.id && drawable({ media_type: entity.media_type, subtype: entity.subtype, body: entity.body ?? null }) ? (
    <div className={`${rounded} flex-none overflow-hidden`} style={{ width: size, height: size }}><DrawnPreview entity={{ id: entity.id, media_type: entity.media_type, subtype: entity.subtype, preview_url: entity.preview_url, body: entity.body ?? null }} mine={mine} className="h-full w-full" /></div>
  ) : (
    <div className={`tile ${rounded} flex-none`} style={{ width: size, height: size }} aria-hidden>
      <Icon name={typeMeta(entity).icon} className="!w-[40%] !h-[40%]" />
    </div>
  );
}

/**
 * The cover mosaic (plans/10, Layout, plans/24): one image fills alone; two to
 * four sit in square quarters, in reading order, so no picture is stretched
 * into a strip. Items without an image contribute a typed tile.
 */
export function CoverMosaic({ previews, className = "" }: { previews: Preview[]; className?: string }) {
  const n = Math.min(previews.length, 4);
  return (
    <div className={`cover rounded-squircle-md ${n > 1 ? "mosaic" : ""} ${previews.some((p) => p.preview_url) ? "has-image" : ""} ${className}`} aria-hidden>
      {n === 0 && <div className="tile"><Icon name="bookmarks" /></div>}
      {previews.slice(0, 4).map((p) => {
        // Each picture sits as its type sets pictures (plans/20): a type specimen from the top left, the rest centered.
        const align = displayFor({ type: { media_type: p.media_type, subtype: p.subtype ?? null } }).align;
        return p.preview_url
          ? <PreviewImage key={p.entity_id} src={p.preview_url} hash={p.preview_hash} className={align === "top-left" ? "align-top-left" : undefined} />
          : <TypeTile key={p.entity_id} entity={p} />;
      })}
    </div>
  );
}
