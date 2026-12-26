import { infiniteQueryOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import type { AnyRouter } from "@tanstack/react-router";
import { getCollection, getCollectionPage, getCollectionsPage, getSaved, listCollections } from "../server/collections";
import { getEntity, getItem } from "../server/entities";
import { getAddPage, getFeed, getFriendsPage, getHome, getImportPage, getSettings, getSharePage, search } from "../server/pages";
import { getDeleted } from "../server/deleted";
import { getPerson } from "../server/people";
import { getSession } from "../server/session";

// What the pages read, as queries with keys (plans/23). A loader asks the
// query client for one of these: fresh data comes from the cache, stale
// data from the server. A write names the scopes it changed (afterWrite),
// and only those refetch.

export const sessionQuery = queryOptions({ queryKey: ["session"], queryFn: () => getSession(), staleTime: 60_000 });
export const collectionsQuery = queryOptions({ queryKey: ["collections"], queryFn: () => listCollections(), staleTime: 30_000 });
// Without ?sort= the order comes from a cookie the page sets, so a cached copy may be in an order since changed.
export const collectionsPageQuery = (sort?: string) => queryOptions({ queryKey: ["collections", "page", sort ?? ""], queryFn: () => getCollectionsPage({ data: { sort } }), staleTime: 0 });
export const collectionQuery = (handleAt: string, slug: string, tag?: string | null, token?: string | null, rest = "", sort?: string | null) =>
  queryOptions({ queryKey: ["collection", handleAt, slug, tag ?? null, token ?? null, sort ?? null], queryFn: () => getCollection({ data: { handleAt, slug, tag, token, rest, sort } }) });
/** The pages after a collection's first (plans/24); `first` is the first page's `next`. */
export const collectionPagesQuery = (id: string, first: string | null, tag?: string | null, token?: string | null, sort?: string | null) =>
  infiniteQueryOptions({
    queryKey: ["collection", id, "pages", tag ?? null, token ?? null, sort ?? null, first],
    queryFn: ({ pageParam }) => getCollectionPage({ data: { id, cursor: pageParam, tag, token, sort } }),
    initialPageParam: first ?? "",
    getNextPageParam: (last) => last.next,
    enabled: first !== null,
  });
export const savedQuery = (tag?: string | null, sort?: string | null) => queryOptions({ queryKey: ["saved", tag ?? null, sort ?? null], queryFn: () => getSaved({ data: { tag, sort } }) });
export const entityQuery = (id: string) => queryOptions({ queryKey: ["entity", id], queryFn: () => getEntity({ data: { id } }) });
export const itemQuery = (id: string, token: string | null = null) => queryOptions({ queryKey: ["entity", id, "item", token], queryFn: () => getItem({ data: { id, token } }) });
export const personQuery = (handleAt: string) => queryOptions({ queryKey: ["person", handleAt], queryFn: () => getPerson({ data: { handleAt } }) });
export const homeQuery = queryOptions({ queryKey: ["home"], queryFn: () => getHome() });
export const searchQuery = (q: string, within?: string) => queryOptions({ queryKey: ["search", q, within ?? ""], queryFn: () => search({ data: { q, within } }) });
export const feedQuery = queryOptions({ queryKey: ["feed"], queryFn: () => getFeed() });
export const friendsPageQuery = (activity: boolean) => queryOptions({ queryKey: ["feed", "friends", activity], queryFn: () => getFriendsPage({ data: { activity } }) });
export const settingsQuery = queryOptions({ queryKey: ["settings"], queryFn: () => getSettings(), staleTime: 0 });
export const deletedQuery = queryOptions({ queryKey: ["deleted"], queryFn: () => getDeleted(), staleTime: 0 });
export const addPageQuery = (next: string) => queryOptions({ queryKey: ["collections", "add", next], queryFn: () => getAddPage({ data: { next } }) });
export const importPageQuery = queryOptions({ queryKey: ["collections", "import"], queryFn: () => getImportPage() });
export const sharePageQuery = queryOptions({ queryKey: ["collections", "share"], queryFn: () => getSharePage(), staleTime: 0 });

/**
 * What a write changes. Items touch the collection they are in, Saved, the
 * lists of collections, and the rail; a status touches the thing and the
 * lists it shows in; a person's relationship touches their page and the
 * feed; settings touch the viewer. "all" is everything.
 */
export type Scope = "items" | "collections" | "status" | "person" | "settings" | "session" | "all";

const SCOPES: Record<Exclude<Scope, "all">, string[]> = {
  items: ["collection", "saved", "collections", "home", "session", "entity", "search", "deleted"],
  collections: ["collection", "saved", "collections", "home", "session", "search", "deleted"],
  status: ["entity", "collection", "saved", "home"],
  person: ["person", "feed", "search", "session"],
  settings: ["session", "settings", "person"],
  session: ["session"],
};

export async function afterWrite(queryClient: QueryClient, router: AnyRouter, scope: Scope | Scope[]): Promise<void> {
  const scopes = Array.isArray(scope) ? scope : [scope];
  if (scopes.includes("all")) await queryClient.invalidateQueries();
  else {
    const keys = new Set(scopes.flatMap((s) => SCOPES[s as Exclude<Scope, "all">]));
    await queryClient.invalidateQueries({ predicate: (q) => keys.has(String(q.queryKey[0])) });
  }
  await router.invalidate();
}
