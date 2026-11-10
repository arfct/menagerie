import { entries } from "@menagerie/spec/catalog";
import type { Env } from "../../workers/env";
import { classesOf, description, getItems, label, searchItems } from "./client";
import { imagesForItems } from "./portraits";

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
export async function lookup(fetcher: typeof fetch, type: string, q: string, limit = 10, env: Env | null = null): Promise<LookupResult[]> {
  const classes = lookupClasses(type);
  if (!classes || !q.trim()) return [];
  const hits = await searchItems(fetcher, q.trim(), 20);
  if (!hits.length) return [];
  const reached = await classesOf(fetcher, hits.map((h) => h.id), classes);
  const kept = hits.filter((h) => reached.has(h.id)).slice(0, limit);
  const items = new Map((await getItems(fetcher, kept.map((h) => h.id), "labels|descriptions|claims|sitelinks")).map((e) => [e.id, e]));
  const images = await imagesForItems(env, fetcher, [...items.values()], () => type !== "Person");
  return kept.map((h) => {
    const e = items.get(h.id);
    return { name: (e && label(e)) ?? h.label, sameAs: `wikidata:${h.id}`, image: images.get(h.id) ?? null, description: (e && description(e)) ?? h.description };
  });
}
