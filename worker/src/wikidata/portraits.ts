import type { Env } from "../../workers/env";
import { commonsUrl, enwikiImages, enwikiTitle, stringValue, type WikidataItem } from "./client";

// Pictures for Wikidata items (plans/58): a person's portrait is its P18,
// else the freely licensed lead image of its English Wikipedia article; a
// work's picture is its poster (P3383) and nothing else: a film's P18 and its
// article's free image are stills, often of an actor (Rope's P18 is James
// Stewart in the trailer), and would stand in for the poster as a person.
// Never a non-free image: the Wikipedia read asks for `pilicense=free`.

/** The Commons picture an item itself names, or null: a work's poster only, a person's P18. */
export function ownImage(item: WikidataItem, work: boolean): string | null {
  return commonsUrl(stringValue(item, work ? "P3383" : "P18"));
}

/** Item id to picture for `items`: their own first, then the Wikipedia fallback for the rest in one batched read. Items with neither are absent. */
export async function imagesForItems(env: Env | null, fetcher: typeof fetch, items: WikidataItem[], isWork: (item: WikidataItem) => boolean = () => false): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const needed: WikidataItem[] = [];
  for (const item of items) {
    const own = ownImage(item, isWork(item));
    if (own) out.set(item.id, own);
    else if (!isWork(item) && enwikiTitle(item)) needed.push(item);
  }
  if (!needed.length) return out;
  const found = await enwikiImages(env, fetcher, needed.map((i) => enwikiTitle(i)!));
  for (const item of needed) {
    const url = found.get(enwikiTitle(item)!);
    if (url) out.set(item.id, url);
  }
  return out;
}
