import { describeEntity, typeLabel, type Item } from "./types";

// Drag and drop and the clipboard (plans/52): what a drop means, where it
// lands, and what things become outside the browser and are taken as when
// they come back in. Pure, so the table and the formats are tested without a
// browser; components/ItemDnd.tsx wires them to Pragmatic drag and drop.

export type Effect = "move" | "copy";

/** Menagerie's own type: exact items between tabs and windows, read only by Menagerie. */
export const MENAGERIE_TYPE = "application/vnd.artifact.menagerie+json";

/** What's dragged: items of one collection, as the drag starts. */
export interface Dragged {
  type: "menagerie-items";
  collectionId: string;
  /** Saved moves out by default (plans/40, plans/52). */
  saved: boolean;
  /** Whether the person may change the source: without it, a drop can only copy. */
  canEdit: boolean;
  itemIds: string[];
  entityIds: string[];
  /** Their names, for what the drop says it did. */
  titles?: string[];
  /** Where each sat, so a move's Undo puts it back (lib/dropActions.ts). */
  spots?: { id: string; section: string | null; after: string | null }[];
}

export const isDragged = (d: Record<string | symbol, unknown>): d is Dragged & Record<string | symbol, unknown> => d.type === "menagerie-items";

export interface Keys {
  altKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
}

/** macOS and iOS use ⌥ to copy and ⌘ to move; Windows and Linux use Ctrl and Shift, as their file managers do. */
export const isApple = (platform: string) => /Mac|iPhone|iPad|iPod/i.test(platform);

/**
 * What a drop does (plans/52, "What a drop means"): null when it can't
 * happen. Within a collection it moves; out of Saved it moves; between
 * other collections it copies; the platform's keys say otherwise.
 */
export function effectFor(source: Pick<Dragged, "collectionId" | "saved" | "canEdit">, target: { collectionId: string; canEdit: boolean }, keys: Keys, apple: boolean): Effect | null {
  if (!target.canEdit) return null;
  if (source.collectionId === target.collectionId) return source.canEdit ? "move" : null;
  if (!source.canEdit) return "copy";
  if (apple ? keys.metaKey : keys.shiftKey) return "move";
  if (apple ? keys.altKey : keys.ctrlKey) return "copy";
  return source.saved ? "move" : "copy";
}

/**
 * Where dropped things land beside another item: after it, or after the one
 * before it, skipping the dragged ones. `order` is the target section's item
 * ids in order. Null is the start of the section.
 */
export function anchorFor(order: string[], overId: string, side: "before" | "after", dragged: string[]): string | null {
  const moving = new Set(dragged);
  const at = order.indexOf(overId);
  const from = side === "after" ? at : at - 1;
  for (let i = from; i >= 0; i--) if (!moving.has(order[i]!)) return order[i]!;
  return null;
}

/**
 * The list with the dragged items taken out and put back after `after`, or
 * with null before the first of the section `inSection` picks out, each
 * taking `section`. For showing a drop before the server answers.
 */
export function arrange<T extends { id: string; section?: string | null }>(list: T[], dragged: string[], after: string | null, section: string | null, inSection: (item: T) => boolean): T[] {
  const moving = new Set(dragged);
  const picked = dragged.map((id) => list.find((i) => i.id === id)).filter((x): x is T => Boolean(x)).map((i) => ({ ...i, section }));
  const rest = list.filter((i) => !moving.has(i.id));
  let at = after ? rest.findIndex((i) => i.id === after) + 1 : rest.findIndex(inSection);
  if (at <= 0 && after) at = rest.length;
  if (at < 0) at = rest.length;
  return [...rest.slice(0, at), ...picked, ...rest.slice(at)];
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A web page thing's own address (plans/42), the one link a person expects when they drag it out. */
function pageOf(item: Item): string | null {
  const e = item.entity;
  if (e.media_type === "text/uri-list" && e.body) return e.body.split(/\r?\n/).find((l) => /^https?:\/\//.test(l.trim()))?.trim() ?? null;
  return null;
}

/** The text a thing stands for on its own: a note's words, a palette's colors, a contact's card. */
function ownText(item: Item): string | null {
  const e = item.entity;
  if (!e.body) return null;
  if (e.media_type === "text/plain" || e.media_type === "text/markdown" || e.media_type === "text/vcard") return e.body;
  return null;
}

export interface Outgoing {
  "text/uri-list": string;
  "text/plain": string;
  "text/html": string;
  [MENAGERIE_TYPE]: string;
}

/**
 * What items become outside Menagerie (plans/52, "Out of the browser"), the
 * same for a drag and ⌘C: their addresses, a line each as text, a small
 * card each as HTML, and Menagerie's own JSON for another tab.
 */
export function outgoing(items: Item[], at: { origin: string; pathFor: (i: Item) => string; source: Omit<Dragged, "type" | "itemIds" | "entityIds"> }): Outgoing {
  const rows = items.map((i) => {
    const words = describeEntity(i.entity);
    const name = words.title ?? typeLabel(i.entity);
    const href = pageOf(i) ?? `${at.origin}${at.pathFor(i)}`;
    return { i, name, subtitle: words.subtitle, href };
  });
  const plain = rows.map(({ i, name, href }) => {
    const own = ownText(i);
    if (own && rows.length === 1) return own;
    return own && own.trim() !== name ? `${name}\n${own}` : `${name}\n${href}`;
  });
  const html = rows
    .map(({ i, name, subtitle, href }) => {
      const pic = i.image ?? i.entity.preview_url;
      return `<div>${pic ? `<a href="${esc(href)}"><img src="${esc(pic)}" alt="" width="120" referrerpolicy="no-referrer"></a><br>` : ""}<a href="${esc(href)}"><b>${esc(name)}</b></a>${subtitle ? `<br>${esc(subtitle)}` : ""}</div>`;
    })
    .join("\n");
  const own = { type: "menagerie-items", ...at.source, itemIds: items.map((i) => i.id), entityIds: items.map((i) => i.entity.id), titles: rows.map((r) => r.name), origin: at.origin };
  return {
    "text/uri-list": rows.map((r) => r.href).join("\r\n"),
    "text/plain": plain.join("\n\n"),
    "text/html": html,
    [MENAGERIE_TYPE]: JSON.stringify(own),
  };
}

/** What arrived, from a drop or a paste, sorted by kind (plans/52, "Into the browser"); the first kind present wins. */
export type Incoming =
  | { kind: "menagerie"; dragged: Dragged; origin: string | null }
  | { kind: "files"; files: File[] }
  | { kind: "urls"; urls: string[] }
  | { kind: "text"; text: string };

/** Links in a uri-list (comments are lines starting with #) or in HTML's anchors and images. */
function linksIn(uriList: string | null, html: string | null): string[] {
  const out: string[] = [];
  for (const line of (uriList ?? "").split(/\r?\n/)) {
    const t = line.trim();
    if (t && !t.startsWith("#") && /^https?:\/\//i.test(t)) out.push(t);
  }
  if (out.length === 0 && html) {
    for (const m of html.matchAll(/<(?:a\b[^>]*\bhref|img\b[^>]*\bsrc)\s*=\s*["']([^"']+)["']/gi)) if (/^https?:\/\//i.test(m[1]!)) out.push(m[1]!.replace(/&amp;/g, "&"));
  }
  return [...new Set(out)];
}

export function incoming(read: (type: string) => string | null, files: File[], origin: string): Incoming | null {
  const own = read(MENAGERIE_TYPE);
  if (own) {
    try {
      const parsed = JSON.parse(own) as Dragged & { origin?: string };
      // Another deployment's ids mean nothing here: take its links instead.
      if (parsed.type === "menagerie-items" && (!parsed.origin || parsed.origin === origin)) return { kind: "menagerie", dragged: parsed, origin: parsed.origin ?? null };
    } catch {
      // Not ours after all; fall through to the other kinds.
    }
  }
  if (files.length) return { kind: "files", files };
  const urls = linksIn(read("text/uri-list"), read("text/html"));
  const text = read("text/plain")?.trim() ?? "";
  // A plain-text link is a link: browsers often send a dragged address as text alone.
  if (urls.length === 0 && /^https?:\/\/\S+$/i.test(text)) return { kind: "urls", urls: [text] };
  if (urls.length) return { kind: "urls", urls };
  if (text) return { kind: "text", text };
  return null;
}

/** "Moved 3 things to Dinner", "Copied Tigana to Books". */
export function dropMessage(effect: Effect, names: string[], where: string): string {
  const what = names.length === 1 ? names[0]! : `${names.length} things`;
  return `${effect === "move" ? "Moved" : "Copied"} ${what} to ${where}`;
}
