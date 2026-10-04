import { useEffect, useState } from "react";
import { MARBLE_MEDIA_TYPE, parseMarble, type MarbleSpec } from "../lib/marble/params";
import type { Entity } from "../lib/types";

// A marble's cover (plans/12). No server can draw a marble, so the owner's
// browser does: a still is drawn from the record, shown at once, and stored
// as the entity's preview so every other view (mosaics, share cards, other
// people) has an image. Until it is stored, any viewer draws it locally.

type Drawable = Pick<Entity, "id" | "media_type" | "body">;

export function marbleSpecOf(e: Pick<Entity, "media_type" | "body">): MarbleSpec | null {
  if (e.media_type !== MARBLE_MEDIA_TYPE || !e.body) return null;
  try {
    const r = parseMarble(JSON.parse(e.body));
    return "spec" in r ? r.spec : null;
  } catch {
    return null;
  }
}

const stills = new Map<string, Promise<Blob>>();
const stored = new Set<string>();

function still(spec: MarbleSpec): Promise<Blob> {
  const key = JSON.stringify(spec);
  let p = stills.get(key);
  if (!p) {
    p = import("../lib/marble/scene").then(({ drawMarbleStill }) => drawMarbleStill(spec));
    stills.set(key, p);
    p.catch(() => stills.delete(key));
  }
  return p;
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Draws the marble's still and stores it as its cover, once per entity per visit. Only the owner may. */
export async function storeMarbleCover(e: Drawable): Promise<boolean> {
  const spec = marbleSpecOf(e);
  if (!spec || stored.has(e.id)) return false;
  stored.add(e.id);
  const png = await still(spec);
  const res = await fetch(`/api/entities/${e.id}/preview`, { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ png_base64: await toBase64(png) }) });
  return res.ok;
}

/** The marble drawn in place, for one that has no stored cover yet; `mine` also stores it. */
export function MarbleCover({ entity, mine = false, className, style }: { entity: Drawable; mine?: boolean; className?: string; style?: React.CSSProperties }) {
  const [url, setUrl] = useState<string | null>(null);
  const body = entity.body;
  useEffect(() => {
    const spec = marbleSpecOf({ media_type: entity.media_type, body });
    if (!spec) return;
    let live = true;
    let made: string | null = null;
    still(spec)
      .then((blob) => {
        if (!live) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      })
      .catch(() => undefined);
    if (mine) void storeMarbleCover({ id: entity.id, media_type: entity.media_type, body }).catch(() => undefined);
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [entity.id, entity.media_type, body, mine]);
  return url ? <img src={url} alt="" className={className} style={style} /> : <span className={className} style={style} aria-hidden />;
}
