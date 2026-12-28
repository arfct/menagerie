import { DEFAULT_DISPLAY, describe, listTypes, resolve as resolveType, sameType as catalogSameType, type Display } from "@menagerie/spec/catalog";
import type { components } from "@menagerie/spec/types";

export type Person = components["schemas"]["Person"];
export type PersonWithRelationship = components["schemas"]["PersonWithRelationship"];
export type Entity = components["schemas"]["Entity"];
export type Item = components["schemas"]["Item"];
export type Collection = components["schemas"]["Collection"];
export type CollectionSummary = components["schemas"]["CollectionSummary"];
/** A section as read (plans/30): the API always gives an id; a write may leave it out. */
export type Section = Omit<components["schemas"]["Section"], "id"> & { id: string };
export type Preview = components["schemas"]["Preview"];
/** Where a thing can be sent from its own page (plans/69). */
export type ShareLinks = components["schemas"]["ShareLinks"];
export type Candidate = components["schemas"]["Candidate"];
/** What one of several links to one thing came to (plans/69). */
export type LinkJoin = components["schemas"]["LinkJoin"];
export type Grant = components["schemas"]["Grant"];
export type AccessRequest = components["schemas"]["AccessRequest"];
export type PendingGrant = components["schemas"]["PendingGrant"];
export type FriendInvite = components["schemas"]["FriendInvite"];
/** Someone who invited the viewer, with where they stand (plans/45). */
export type InvitedBy = Person & { relationship: Relationship; via: "collection" | "friend" };
/** Where the viewer and a person stand (plans/48). */
export type Relationship = { you_share: boolean; shares_with_you: boolean; friends: boolean; blocked: boolean };
/** One of the viewer's addresses and how it signs in (plans/44). */
export type EmailAddress = { email: string; sign_in: ("google" | "apple" | "email")[]; removable: boolean };
export type Token = components["schemas"]["Token"];
export type Deleted = components["schemas"]["Deleted"];
export type Activity = components["schemas"]["Activity"];
export type Comment = components["schemas"]["Comment"];
export type Status = components["schemas"]["Status"];
export type Marks = components["schemas"]["Marks"];
export type MarkKind = components["schemas"]["MarkKind"];
export type MarkWords = components["schemas"]["MarkWords"];
export const NO_MARKS: Marks = { want: false, done: null, own: false, like: null, private: false };
export type Role = components["schemas"]["Role"];
export type TypeRef = components["schemas"]["TypeRef"];

/** A collection's own display settings, over its type's defaults (plans/20). */
export type DisplayOverride = components["schemas"]["Display"];
export type { Display };

/**
 * How a collection's items show (plans/20): the defaults, then its type's
 * display from the catalog, then the owner's settings, field by field.
 */
/** "12 people" when the collection has a type (plans/15, plans/24), "12 things" otherwise. */
export function countOf(c: { type?: TypeRef | null }, n: number): string {
  if (!c.type) return `${n} ${n === 1 ? "thing" : "things"}`;
  const m = typeMeta(c.type);
  return `${n} ${(n === 1 ? m.label : m.plural).toLowerCase()}`;
}

export function displayFor(c: { display?: DisplayOverride | null; type?: TypeRef | null }): Display {
  const base = c.type ? resolveType(c.type).display : DEFAULT_DISPLAY;
  return { ...base, ...(c.display ?? {}) } as Display;
}

/** The words that stand for an entity in lists, on cards, and in page descriptions (plans/20). */
export function describeEntity(e: Pick<Entity, "media_type" | "subtype" | "title"> & { body?: string | null }) {
  return describe({ media_type: e.media_type, subtype: e.subtype, title: e.title, body: e.body ?? null });
}

/** An icon name the interface bundles, or null. */
export function iconName(name: unknown): IconName | null {
  return typeof name === "string" && ICON_NAMES.has(name) ? (name as IconName) : null;
}


export type IconName =
  | "search" | "add" | "back" | "close" | "more" | "share" | "check" | "check-circle" | "circle" | "drag" | "grid" | "list" | "map" | "ranked"
  | "prev" | "next" | "open" | "edit" | "delete" | "bookmark" | "bookmarks" | "person" | "people" | "settings" | "logout" | "sun" | "moon" | "auto"
  | "link" | "lock" | "group" | "globe" | "download" | "copy" | "filter" | "image" | "place" | "recipe" | "palette" | "text" | "code" | "home"
  | "rss" | "move" | "select" | "reorder" | "import" | "star" | "heart" | "heart-filled" | "bell" | "tag" | "info" | "gallery" | "collections" | "history" | "expand" | "collapse"
  | "agent" | "down" | "gavel" | "policy" | "tune" | "help"
  | "camera" | "paste" | "note" | "comment" | "move-up" | "move-down" | "takeout" | "attach" | "marble" | "shuffle" | "game" | "refresh" | "sidebar" | "sidebar-open";

/** Type vocabulary (plans/18): the catalog, with inheritance applied, as the UI reads it. */
export interface TypeMeta { key: string; label: string; plural: string; icon: IconName; about: string | null; statuses: Status[]; ranked: boolean }

const ICON_NAMES = new Set<string>(["search", "add", "back", "close", "more", "share", "check", "check-circle", "circle", "drag", "grid", "list", "map", "ranked", "prev", "next", "open", "edit", "delete", "bookmark", "bookmarks", "person", "people", "settings", "logout", "sun", "moon", "auto", "link", "lock", "group", "globe", "download", "copy", "filter", "image", "place", "recipe", "palette", "text", "code", "home", "rss", "move", "select", "reorder", "import", "star", "heart", "heart-filled", "bell", "tag", "info", "gallery", "collections", "history", "expand", "collapse", "agent", "down", "gavel", "policy", "tune", "help", "camera", "paste", "note", "comment", "move-up", "move-down", "takeout", "attach", "marble", "shuffle", "game", "refresh"]);

const metaCache = new Map<string, TypeMeta>();

export function typeMeta(e: Pick<Entity, "media_type" | "subtype">): TypeMeta {
  const k = typeKey(e);
  let m = metaCache.get(k);
  if (!m) {
    const r = resolveType({ media_type: e.media_type, subtype: e.subtype ?? null });
    m = { key: r.key, label: r.label, plural: r.plural, icon: (ICON_NAMES.has(r.icon) ? r.icon : "tag") as IconName, about: r.about, statuses: r.statuses as Status[], ranked: r.ranked };
    metaCache.set(k, m);
  }
  return m;
}

/** Types kept as files that the product no longer offers to add or declare (plans/43, step 6); saved ones still draw. */
const OFF_THE_SHELF = new Set(["config", "keyboard", "gmail", "search"]);

/** The types a collection can declare it holds (plans/15): every catalog entry with a vocabulary key of its own, JSON-LD types first. */
export const TYPE_OPTIONS: (TypeRef & { key: string; meta: TypeMeta })[] = (() => {
  const seen = new Set<string>();
  const out: (TypeRef & { key: string; meta: TypeMeta })[] = [];
  for (const t of listTypes()) {
    if (t.type === "Thing" || t.type === "CreativeWork" || t.media_type === "application/vnd.menagerie+json" || t.media_type === "application/json" || t.media_type === "text/html") continue;
    if (seen.has(t.key) || OFF_THE_SHELF.has(t.key)) continue;
    seen.add(t.key);
    const ref: TypeRef = t.media_type === "application/ld+json" ? { media_type: t.media_type, subtype: t.type } : { media_type: t.media_type === "image/*" ? "image/png" : t.media_type, subtype: null };
    out.push({ ...ref, key: typeKey(ref), meta: typeMeta(ref) });
  }
  return out;
})();

/** The TypeRef a chip key or select value names, or null for "anything". */
export function typeFromKey(key: string | null | undefined): TypeRef | null {
  if (!key) return null;
  const [media_type, subtype] = key.split(";");
  return media_type ? { media_type, subtype: subtype ?? null } : null;
}

/** Same kind of thing: a Places collection takes a Restaurant, a Games collection a video game (ancestry, plans/18). */
export function sameType(a: TypeRef | null | undefined, b: TypeRef | null | undefined): boolean {
  return catalogSameType(a, b);
}

export function typeLabel(e: Pick<Entity, "media_type" | "subtype">): string {
  return typeMeta(e).label;
}

/** A stable key that groups items of one type for the Saved page's chips. */
export function typeKey(e: Pick<Entity, "media_type" | "subtype">): string {
  return e.subtype ? `${e.media_type};${e.subtype}` : e.media_type;
}

/** How the thing's type says each mark (plans/25): Want to read, Read, Own; null where the type has no such mark. */
export function markWordsFor(e: Pick<Entity, "media_type" | "subtype">): MarkWords {
  return resolveType({ media_type: e.media_type, subtype: e.subtype ?? null }).marks as MarkWords;
}

/** The word for where the viewer stands with a thing, for its type line: done, else want. */
export function markWord(e: Pick<Entity, "media_type" | "subtype">, m: Marks | null | undefined): string | null {
  if (!m) return null;
  const w = markWordsFor(e);
  if (m.done && w.done) return w.done.label;
  if (m.want && w.want) return w.want.label;
  return null;
}
