import { useEffect, useRef } from "react";
import { isEmbedHost } from "../../src/framing";

// What is on screen, told to an embedding host (plans/67). A page framed by
// one of the hosts frameAncestors names (src/framing.ts), or shown in its
// phone app's WebView, posts the host one message describing the view: the
// URL, a title, the selected text, and the records shown by their API IDs.
// Each message replaces the last; the host never answers. The bridge to the
// extensions (hostBridge.ts) is separate and still hears only them.

/** The protocol's message type, as the host's page API names it. */
export const EMBED_MESSAGE_TYPE = "embed:context";

/** A record on screen: an ID the API's tools take, its kind, and its name. */
export interface EmbedItem {
  id: string;
  type: string;
  name?: string | null;
}

/** What a page reports: what a person calls the view, and the records in it, most relevant first. */
export interface EmbedContext {
  title?: string | null;
  items?: EmbedItem[];
}

export interface EmbedMessage {
  type: typeof EMBED_MESSAGE_TYPE;
  url: string;
  title?: string;
  selection?: string;
  items?: { id: string; type: string; name?: string }[];
}

export const LIMITS = { title: 200, name: 200, selection: 2000, items: 20 } as const;
const TOKEN = /^[A-Za-z0-9_.:-]{1,100}$/;

/** At most max code points, never half a surrogate pair. */
function cut(s: string, max: number): string {
  const points = Array.from(s);
  return points.length > max ? points.slice(0, max).join("") : s;
}

/** One line: breaks, tabs and other control characters become spaces, runs collapse, at most max code points. */
export function oneLine(value: unknown, max: number = LIMITS.title): string {
  if (typeof value !== "string") return "";
  // eslint-disable-next-line no-control-regex
  const flat = value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
  return cut(flat, max).trim();
}

/** Plain text as selected: control characters other than line breaks and tabs removed, at most max code points; "" when blank. */
export function plainText(value: unknown, max: number = LIMITS.selection): string {
  if (typeof value !== "string") return "";
  // eslint-disable-next-line no-control-regex
  const text = value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "");
  return text.trim() ? cut(text, max) : "";
}

/** The items as sent: valid tokens only (an item with a bad id or type is dropped, not mangled), no repeats, at most 20. */
export function embedItems(items: readonly EmbedItem[] | undefined): { id: string; type: string; name?: string }[] {
  const out: { id: string; type: string; name?: string }[] = [];
  const seen = new Set<string>();
  for (const i of items ?? []) {
    if (out.length >= LIMITS.items) break;
    if (!i || typeof i.id !== "string" || typeof i.type !== "string" || !TOKEN.test(i.id) || !TOKEN.test(i.type)) continue;
    const key = `${i.type}\u0000${i.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const name = oneLine(i.name, LIMITS.name);
    out.push(name ? { id: i.id, type: i.type, name } : { id: i.id, type: i.type });
  }
  return out;
}

/** The message for a URL, a page's context, and the selected text. */
export function embedMessage(url: string, context: EmbedContext | null, selection: unknown): EmbedMessage {
  const msg: EmbedMessage = { type: EMBED_MESSAGE_TYPE, url };
  const title = oneLine(context?.title, LIMITS.title);
  if (title) msg.title = title;
  const sel = plainText(selection);
  if (sel) msg.selection = sel;
  const items = embedItems(context?.items);
  if (items.length) msg.items = items;
  return msg;
}

/**
 * Whether a user agent is an app's embedded WebView: Android's marks itself
 * "; wv)", and an iOS WebKit view leaves out the "Safari/" every iOS browser
 * (Safari, Chrome, Firefox, Edge) sends.
 */
export function isEmbeddedWebView(userAgent: string): boolean {
  if (/; wv\)/.test(userAgent)) return true;
  return /\b(iPhone|iPad|iPod)\b/.test(userAgent) && /AppleWebKit\//.test(userAgent) && !/Safari\//.test(userAgent);
}

/** What the page knows about where it is shown. */
export interface Placement {
  /** window.parent !== window. */
  framed: boolean;
  /** location.ancestorOrigins[0], where the browser has it. */
  ancestor: string | null;
  /** document.referrer. */
  referrer: string;
  /** The host remembered for this tab, for a reload inside the frame. */
  remembered: string | null;
  /** location.origin. */
  self: string;
  userAgent: string;
  /** Menagerie's own apps' bridge is present (window.webkit.messageHandlers.menagerie, MenagerieHost). */
  ownApp: boolean;
}

const originOf = (url: string): string | null => {
  try {
    return url ? new URL(url).origin : null;
  } catch {
    return null;
  }
};

/**
 * The origin to post to, or null to stay quiet. Framed: the framing page's
 * origin when it is an embedding host. Not framed: the page's own origin, in
 * an app's WebView that isn't Menagerie's own; a browser tab stays quiet.
 */
export function embedTarget(p: Placement): string | null {
  if (!p.framed) return !p.ownApp && isEmbeddedWebView(p.userAgent) ? p.self : null;
  const fromReferrer = originOf(p.referrer);
  // A reload inside the frame can leave our own address as the referrer.
  const origin = p.ancestor ?? (fromReferrer && fromReferrer !== p.self ? fromReferrer : p.remembered);
  return origin && isEmbedHost(origin) ? origin : null;
}

// What each page reports (plans/67, What 2), from what it already draws.

interface Named {
  id: string;
  name: string;
}
interface CollectionRef extends Named {
  saved?: boolean;
}

const collectionItem = (c: CollectionRef): EmbedItem => ({ id: c.id, type: "collection", name: c.saved ? "Saved" : c.name });
const joined = (parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ");

/** A collection: its title with what narrows it, the collection, then the first 19 things in the order shown. */
export function collectionView(c: CollectionRef, items: readonly Named[], narrowedBy: (string | null | undefined)[] = []): EmbedContext {
  return {
    title: joined([c.saved ? "Saved" : c.name, ...narrowedBy]),
    items: [collectionItem(c), ...items.slice(0, LIMITS.items - 1).map((i) => ({ id: i.id, type: "item", name: i.name }))],
  };
}

/** The open item: the item, its collection, and the thing; by address and not in the list, the thing and the collection. */
export function itemView(thing: { entityId: string; itemId: string | null; name: string }, c: CollectionRef, tab: "details" | "links"): EmbedContext {
  const entity: EmbedItem = { id: thing.entityId, type: "entity", name: thing.name };
  return {
    title: joined([thing.name, c.saved ? "Saved" : c.name, tab === "links" && "Links"]),
    items: thing.itemId ? [{ id: thing.itemId, type: "item", name: thing.name }, collectionItem(c), entity] : [entity, collectionItem(c)],
  };
}

/** A thing's own page. */
export function thingView(thing: Named, tab: "details" | "links"): EmbedContext {
  return { title: joined([thing.name, tab === "links" && "Links"]), items: [{ id: thing.id, type: "entity", name: thing.name }] };
}

/** A person, by handle, then the collections shown. */
export function personView(p: { handle: string; name: string }, collections: readonly Named[]): EmbedContext {
  return {
    title: p.name && p.name !== p.handle ? `${p.name} (@${p.handle})` : `@${p.handle}`,
    items: [{ id: p.handle, type: "person", name: p.name || `@${p.handle}` }, ...collections.map(collectionItem)],
  };
}

/** Search: the query, then the collections and the things found. */
export function searchView(q: string, collections: readonly Named[], things: readonly Named[]): EmbedContext {
  return {
    title: q ? `Search: ${q}` : "Search",
    items: [...collections.map(collectionItem), ...things.map((t) => ({ id: t.id, type: "entity", name: t.name }))],
  };
}

/** A page of collections. */
export function collectionsView(title: string, collections: readonly CollectionRef[]): EmbedContext {
  return { title, items: collections.map(collectionItem) };
}

// The page's side: each page reports its context; the deepest one mounted wins.

interface Entry {
  level: number;
  seq: number;
  context: EmbedContext;
}

const entries = new Map<symbol, Entry>();
let seq = 0;
let schedule: () => void = () => {};

/** The context the deepest page reports, else the document's title. */
function current(): EmbedContext {
  let best: Entry | null = null;
  for (const e of entries.values()) if (!best || e.level > best.level || (e.level === best.level && e.seq > best.seq)) best = e;
  if (best) return best.context;
  return { title: document.title.replace(/\s*·\s*Menagerie$/, "") };
}

/**
 * Reports what this page shows to an embedding host, while mounted. A page
 * inside another (the open item over its collection) passes a higher level.
 */
export function useEmbedContext(context: EmbedContext | null, level = 1): void {
  const key = useRef<symbol | null>(null);
  const json = context ? JSON.stringify(context) : null;
  useEffect(() => {
    if (json == null) return;
    const id = (key.current ??= Symbol("embed-context"));
    entries.set(id, { level, seq: ++seq, context: JSON.parse(json) as EmbedContext });
    schedule();
    return () => {
      entries.delete(id);
      schedule();
    };
  }, [json, level]);
}

const REMEMBER = "menagerie.embed-host";

/**
 * Starts telling the host, when there is one: on every navigation the
 * router's history makes, back and forward, a hash change, a selection
 * change, and a page's new context, 250 ms after the last of them.
 */
export function startEmbedContext(history: { subscribe(cb: () => void): () => void }): () => void {
  let remembered: string | null = null;
  try {
    remembered = window.sessionStorage.getItem(REMEMBER);
  } catch {
    // Storage off: a reload inside the frame finds the host by referrer alone.
  }
  const framed = window.parent !== window;
  const target = embedTarget({
    framed,
    ancestor: location.ancestorOrigins?.[0] ?? null,
    referrer: document.referrer,
    remembered,
    self: location.origin,
    userAgent: navigator.userAgent,
    ownApp: Boolean(window.webkit?.messageHandlers?.menagerie || window.MenagerieHost),
  });
  if (target == null) return () => {};
  if (framed) {
    try {
      window.sessionStorage.setItem(REMEMBER, target);
    } catch {
      // As above.
    }
  }
  const into = framed ? window.parent : window;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const post = () => {
    timer = null;
    into.postMessage(embedMessage(location.href, current(), String(document.getSelection() ?? "")), target);
  };
  schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(post, 250);
  };
  const unsubscribe = history.subscribe(() => schedule());
  const on = () => schedule();
  window.addEventListener("popstate", on);
  window.addEventListener("hashchange", on);
  document.addEventListener("selectionchange", on);
  schedule();
  return () => {
    unsubscribe();
    window.removeEventListener("popstate", on);
    window.removeEventListener("hashchange", on);
    document.removeEventListener("selectionchange", on);
    if (timer) clearTimeout(timer);
    schedule = () => {};
  };
}
