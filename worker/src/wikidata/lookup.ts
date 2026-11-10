import { entries } from "@menagerie/spec/catalog";
import { classesOf, commonsUrl, description, getItems, label, searchItems, stringValue } from "./client";

// Lookup (plans/58, decision 6): shared records of a class by name, for an
// editor's suggestions. Wikidata's name search, kept to items whose class
// reaches one of the catalog's Wikidata classes for the type.

export interface LookupResult {
  name: string;
  sameAs: string;
  image: string | null;
  description: string | null;
}

/** The Wikidata classes the catalog lists for a type, or null when it lists none. */
export function lookupClasses(type: string): string[] | null {
  const e = (entries as Record<string, { wikidata?: string[] }>)[type];
  return e?.wikidata?.length ? e.wikidata : null;
}

/** Up to `limit` items named like `q` that are things of `type`, best first. */
export async function lookup(fetcher: typeof fetch, type: string, q: string, limit = 10): Promise<LookupResult[]> {
  const classes = lookupClasses(type);
  if (!classes || !q.trim()) return [];
  const hits = await searchItems(fetcher, q.trim(), 20);
  if (!hits.length) return [];
  const reached = await classesOf(fetcher, hits.map((h) => h.id), classes);
  const kept = hits.filter((h) => reached.has(h.id)).slice(0, limit);
  const items = new Map((await getItems(fetcher, kept.map((h) => h.id), "labels|descriptions|claims")).map((e) => [e.id, e]));
  return kept.map((h) => {
    const e = items.get(h.id);
    return { name: (e && label(e)) ?? h.label, sameAs: `wikidata:${h.id}`, image: e ? commonsUrl(stringValue(e, "P18")) : null, description: (e && description(e)) ?? h.description };
  });
}
