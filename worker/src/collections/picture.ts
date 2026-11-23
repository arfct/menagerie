import type { Env } from "../../workers/env";
import { sizedImage } from "@menagerie/spec/catalog";
import { imageShape, type AnchorRow } from "../entities/anchors";
import { CARD_WIDTH } from "../entities/preview";
import { attrsOf, type RelationRow } from "./store";

// An item's own picture (plans/38, plans/65). The item may carry a picture
// by its address (`attrs.image`) or name one of the thing's links whose
// picture stands for it in this collection (`attrs.link`). Both are read
// here, so the item, the mosaic, the cover, and the share image agree. A
// chosen link that is gone, has no picture, or whose picture is known dead
// ('' in image_hash, plans/64) lapses, and the thing's picture shows.

/** What a chosen link contributes: the anchor's picture columns. */
export type LinkPicture = Pick<AnchorRow, "url" | "image_src" | "image_hash" | "image_width" | "image_height">;

export interface ItemPicture {
  /** The picture's address, sized for a card. */
  image: string;
  image_hash: string | null;
  image_width: number | null;
  image_height: number | null;
  /** The chosen link in use, or null for a picture set by its address. */
  link: string | null;
}

/** Whether a link's picture can stand for an item: it has one, and it isn't known dead. */
export const usableLink = (a: Pick<AnchorRow, "image_src" | "image_hash"> | null | undefined): boolean => Boolean(a?.image_src && a.image_hash !== "");

/** The item's own picture, by address or by its chosen link; null when the thing's shows. */
export function itemPicture(attrs: { image?: string; link?: string }, chosen: LinkPicture | null | undefined): ItemPicture | null {
  if (attrs.image) return { image: sizedImage(attrs.image, CARD_WIDTH), image_hash: null, image_width: null, image_height: null, link: null };
  if (!attrs.link || !chosen || chosen.url !== attrs.link || !usableLink(chosen)) return null;
  const shape = imageShape(chosen);
  return {
    image: sizedImage(chosen.image_src!, CARD_WIDTH),
    // '~' marks a picture that loaded and wouldn't hash (plans/64): it shows, with no blur.
    image_hash: chosen.image_hash && chosen.image_hash !== "~" ? chosen.image_hash : null,
    image_width: shape.image_width,
    image_height: shape.image_height,
    link: chosen.url,
  };
}

/**
 * The chosen links of many items, in one statement per 45 items: by
 * thing id and url, each item finds its own.
 */
export async function chosenLinks(env: Env, rows: Pick<RelationRow, "to_id" | "attrs">[]): Promise<Map<string, LinkPicture>> {
  const out = new Map<string, LinkPicture>();
  const pairs = rows.flatMap((r) => {
    const link = attrsOf<{ link?: string; image?: string }>(r as RelationRow);
    return link.link && !link.image && r.to_id ? [{ entityId: r.to_id, url: link.link }] : [];
  });
  if (pairs.length === 0) return out;
  const stmts = [];
  for (let i = 0; i < pairs.length; i += 45) {
    const c = pairs.slice(i, i + 45);
    const ids = [...new Set(c.map((p) => p.entityId))];
    const urls = [...new Set(c.map((p) => p.url))];
    stmts.push(
      env.DB.prepare(`SELECT entity_id, url, image_src, image_hash, image_width, image_height FROM entity_anchor WHERE entity_id IN (${ids.map(() => "?").join(", ")}) AND url IN (${urls.map(() => "?").join(", ")})`).bind(...ids, ...urls),
    );
  }
  const res = await env.DB.batch(stmts);
  for (const r of res) for (const a of r.results as (LinkPicture & { entity_id: string })[]) out.set(linkKey(a.entity_id, a.url), a);
  return out;
}

export const linkKey = (entityId: string, url: string) => `${entityId} ${url}`;

/** One item's picture, read on its own (the share image). */
export async function pictureOfItem(env: Env, item: Pick<RelationRow, "to_id" | "attrs">): Promise<ItemPicture | null> {
  const attrs = attrsOf<{ image?: string; link?: string }>(item as RelationRow);
  const chosen = attrs.link && !attrs.image ? (await chosenLinks(env, [item])).get(linkKey(item.to_id!, attrs.link)) : null;
  return itemPicture(attrs, chosen);
}
