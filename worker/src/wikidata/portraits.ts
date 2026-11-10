import type { Env } from "../../workers/env";
import { commonsUrl, enwikiImages, enwikiTitle, stringValue, type WikidataItem } from "./client";

// Pictures for Wikidata items (plans/58): a person's portrait is its P18,
// else the freely licensed lead image of its English Wikipedia article; a
// work's picture is its poster (P3383), else P18, else that article image.
// Never a non-free image: the Wikipedia read asks for `pilicense=free`.

/** The Commons picture an item itself names, or null. A work's poster comes before any still. */
export function ownImage(item: WikidataItem, work: boolean): string | null {
  return commonsUrl((work ? stringValue(item, "P3383") : null) ?? stringValue(item, "P18"));
}

/** Item id to picture for `items`: their own first, then the Wikipedia fallback for the rest in one batched read. Items with neither are absent. */
export async function imagesForItems(env: Env | null, fetcher: typeof fetch, items: WikidataItem[], isWork: (item: WikidataItem) => boolean = () => false): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const needed: WikidataItem[] = [];
  for (const item of items) {
    const own = ownImage(item, isWork(item));
    if (own) out.set(item.id, own);
    else if (enwikiTitle(item)) needed.push(item);
  }
  if (!needed.length) return out;
  const found = await enwikiImages(env, fetcher, needed.map((i) => enwikiTitle(i)!));
  for (const item of needed) {
    const url = found.get(enwikiTitle(item)!);
    if (url) out.set(item.id, url);
  }
  return out;
}
