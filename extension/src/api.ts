import { ORIGIN } from "./config";
import { defaultFetch, errorMessage, HttpError, SignedOut, type Fetch } from "./http";
import type { AddResult, Candidate, Collection, CollectionSummary, CollectionWithItems, Tokens } from "./types";

export interface TokenStore {
  get(): Promise<Tokens | null>;
  set(tokens: Tokens): Promise<void>;
  clear(): Promise<void>;
}

export interface ApiOptions {
  store: TokenStore;
  refresh: (refreshToken: string) => Promise<Tokens>;
  fetch?: Fetch;
  origin?: string;
  now?: () => number;
}

/** What the page in front of the person says about itself, sent with its URL (plans/10, step 3). */
export interface PageHint { url: string; title?: string; og?: Record<string, string>; jsonld?: string[] }
export type ResolveHint = { url: string; page?: PageHint } | { text: string };

// Refresh a minute early so a request never races the expiry.
const EARLY_MS = 60_000;
const EDITABLE = new Set(["admin", "edit"]);

/** Whether the person's role on a collection lets them add to it. */
export const canAdd = (c: Collection): boolean => EDITABLE.has(c.role);

export function createApi(o: ApiOptions) {
  const f = o.fetch ?? defaultFetch;
  const origin = o.origin ?? ORIGIN;
  const now = o.now ?? Date.now;
  let refreshing: Promise<Tokens> | null = null;

  // One refresh at a time: rotation invalidates the token a second caller would send.
  function renew(current: Tokens): Promise<Tokens> {
    refreshing ??= o
      .refresh(current.refresh)
      .then(
        async (next) => {
          await o.store.set(next);
          return next;
        },
        async (e: unknown) => {
          if (e instanceof HttpError && (e.status === 400 || e.status === 401)) {
            await o.store.clear();
            throw new SignedOut();
          }
          throw e;
        },
      )
      .finally(() => {
        refreshing = null;
      });
    return refreshing;
  }

  function send(method: string, path: string, body: unknown, access: string, accept: string): Promise<Response> {
    const headers: Record<string, string> = { authorization: `Bearer ${access}`, accept };
    if (body !== undefined) headers["content-type"] = "application/json";
    return f(`${origin}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  }

  /** An authorized request: a 401 refreshes once, and a second 401 signs out. */
  async function authed(method: string, path: string, body?: unknown, accept = "application/json"): Promise<Response> {
    let tokens = await o.store.get();
    if (!tokens) throw new SignedOut();
    if (tokens.expires_at - now() < EARLY_MS) tokens = await renew(tokens);
    let res = await send(method, path, body, tokens.access, accept);
    if (res.status === 401) {
      tokens = await renew(tokens);
      res = await send(method, path, body, tokens.access, accept);
    }
    if (res.status === 401) {
      await o.store.clear();
      throw new SignedOut();
    }
    if (!res.ok) throw new HttpError(res.status, await errorMessage(res));
    return res;
  }

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    return (await (await authed(method, path, body)).json()) as T;
  }

  async function mine(): Promise<CollectionSummary[]> {
    const body = await request<{ items: CollectionSummary[] }>("GET", "/api/collections");
    return body.items;
  }

  /** A current access token, renewed first when it is about to expire: what the share page exchanges for a session (plans/41). */
  async function accessToken(): Promise<string> {
    let tokens = await o.store.get();
    if (!tokens) throw new SignedOut();
    if (tokens.expires_at - now() < EARLY_MS) tokens = await renew(tokens);
    return tokens.access;
  }

  return {
    accessToken,
    async resolve(hint: ResolveHint): Promise<Candidate[]> {
      const body = await request<{ candidates: Candidate[] }>("POST", "/api/entities/resolve", { type: "application/ld+json", hint });
      return body.candidates;
    },
    /** The person's Saved collection, the default target, without its items. */
    saved(): Promise<CollectionSummary> {
      return request<CollectionSummary>("GET", "/api/me/saved?limit=0");
    },
    /** The person's own collections, Saved aside: the first page, newest first. */
    mine,
    /** Collections the person can add to. */
    async collections(): Promise<CollectionSummary[]> {
      return (await mine()).filter(canAdd);
    },
    /** A collection with its first page of items. */
    collection(id: string): Promise<CollectionWithItems> {
      return request<CollectionWithItems>("GET", `/api/collections/${encodeURIComponent(id)}`);
    },
    /** An entity's preview image. It needs the token, so an <img> cannot load the URL itself. */
    async preview(url: string): Promise<Blob> {
      if (!url.startsWith(`${origin}/api/`)) throw new Error("Not a Menagerie preview URL");
      return (await authed("GET", url.slice(origin.length), undefined, "image/*")).blob();
    },
    addItems(collectionId: string, candidates: Candidate[]): Promise<AddResult> {
      const items = candidates.map((c) => (c.entity_id ? { entity_id: c.entity_id } : { entity: c.entity_input }));
      return request<AddResult>("POST", `/api/collections/${collectionId}/items`, { items });
    },
  };
}

export type Api = ReturnType<typeof createApi>;
