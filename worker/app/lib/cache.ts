import type { Entity, Item, Status } from "./types";

// The client's memory of pages (plans/17). A route's clientLoader answers
// from here when it has seen the address before, so back, forward, and a
// return visit show at once; an answer older than a few seconds refreshes
// in the background through one revalidation. Any write the app sends
// clears everything, because writes are rare and their effects cascade
// across pages. Nothing here outlives the tab.

const FRESH_MS = 5_000;
const MAX_ENTRIES = 60;

const pages = new Map<string, { data: unknown; at: number }>();
const items = new Map<string, { entity: Entity; status: Status | null }>();

/** Forgets every page and every item. */
export function invalidate(): void {
  pages.clear();
  items.clear();
}

let refresher: (() => Promise<void>) | null = null;
let refreshing = 0;
let scheduled = false;

/** Root hands over the router's revalidate, which background refreshes go through. */
export function setRefresher(fn: (() => Promise<void>) | null): void {
  refresher = fn;
}

function scheduleRefresh(): void {
  if (scheduled || !refresher) return;
  scheduled = true;
  // After the navigation settles, one revalidation refreshes every stale route on the page at once.
  setTimeout(async () => {
    refreshing++;
    try {
      await refresher?.();
    } finally {
      refreshing--;
      scheduled = false;
    }
  }, 50);
}

/**
 * A clientLoader body: the remembered answer for this route and address if
 * there is one, else the server's. `route` names the route, because two
 * routes on one address hold different data.
 */
export async function cached<T>(route: string, request: Request, serverLoader: () => Promise<T>): Promise<T> {
  const url = new URL(request.url);
  const key = `${route} ${url.pathname}${url.search}`;
  const hit = pages.get(key);
  if (hit && refreshing === 0) {
    if (Date.now() - hit.at > FRESH_MS) scheduleRefresh();
    return hit.data as T;
  }
  const data = await serverLoader();
  pages.delete(key);
  pages.set(key, { data, at: Date.now() });
  while (pages.size > MAX_ENTRIES) pages.delete(pages.keys().next().value!);
  return data;
}

/** The list a page shows, kept so opening one of its items needs no call. */
export function rememberItems(list: Item[]): void {
  for (const i of list) items.set(i.entity.id, { entity: i.entity, status: i.status ?? null });
}

export function knownItem(entityId: string | undefined): { entity: Entity; status: Status | null } | null {
  return (entityId && items.get(entityId)) || null;
}

// Every write clears the memory: a form or fetcher submission, a menu
// entry's call, the add flow. They all go through fetch with a method
// other than GET, so one wrapper catches them all, before the request
// leaves and again after it lands.
if (typeof window !== "undefined" && !(window.fetch as { __invalidates?: boolean }).__invalidates) {
  const original = window.fetch.bind(window);
  const wrapped = (input: RequestInfo | URL, init?: RequestInit) => {
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    if (method === "GET" || method === "HEAD") return original(input, init);
    invalidate();
    return original(input, init).finally(invalidate);
  };
  (wrapped as { __invalidates?: boolean }).__invalidates = true;
  window.fetch = wrapped as typeof window.fetch;
}
