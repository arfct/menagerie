import { listTypes, resolve as resolveType, sameType as catalogSameType } from "@menagerie/spec/catalog";
import type { components } from "@menagerie/spec/types";

export type Person = components["schemas"]["Person"];
export type PersonWithRelationship = components["schemas"]["PersonWithRelationship"];
export type Entity = components["schemas"]["Entity"];
export type Item = components["schemas"]["Item"];
export type Collection = components["schemas"]["Collection"];
export type CollectionSummary = components["schemas"]["CollectionSummary"];
export type Preview = components["schemas"]["Preview"];
export type Candidate = components["schemas"]["Candidate"];
export type Grant = components["schemas"]["Grant"];
export type Token = components["schemas"]["Token"];
export type Activity = components["schemas"]["Activity"];
export type Status = components["schemas"]["Status"];
export type Role = components["schemas"]["Role"];
export type TypeRef = components["schemas"]["TypeRef"];

export const STATUS_LABEL: Record<Status, string> = { been: "Been", want: "Want", recommend: "Recommend", own: "Own" };

export type IconName =
  | "search" | "add" | "back" | "close" | "more" | "share" | "check" | "check-circle" | "circle" | "drag" | "grid" | "list" | "map" | "ranked"
  | "prev" | "next" | "open" | "edit" | "delete" | "bookmark" | "bookmarks" | "person" | "people" | "settings" | "logout" | "sun" | "moon" | "auto"
  | "link" | "lock" | "group" | "globe" | "download" | "copy" | "filter" | "image" | "place" | "recipe" | "palette" | "text" | "code" | "home"
  | "rss" | "move" | "select" | "reorder" | "import" | "star" | "tag" | "info" | "gallery" | "collections" | "history" | "expand" | "collapse"
  | "agent" | "down" | "gavel" | "policy" | "tune" | "help"
  | "camera" | "paste" | "note" | "takeout" | "attach" | "marble" | "shuffle" | "game";

/** Type vocabulary (plans/18): the catalog, with inheritance applied, as the UI reads it. */
export interface TypeMeta { key: string; label: string; plural: string; icon: IconName; about: string | null; statuses: Status[]; ranked: boolean }

const ICON_NAMES = new Set<string>(["search", "add", "back", "close", "more", "share", "check", "check-circle", "circle", "drag", "grid", "list", "map", "ranked", "prev", "next", "open", "edit", "delete", "bookmark", "bookmarks", "person", "people", "settings", "logout", "sun", "moon", "auto", "link", "lock", "group", "globe", "download", "copy", "filter", "image", "place", "recipe", "palette", "text", "code", "home", "rss", "move", "select", "reorder", "import", "star", "tag", "info", "gallery", "collections", "history", "expand", "collapse", "agent", "down", "gavel", "policy", "tune", "help", "camera", "paste", "note", "takeout", "attach", "marble", "shuffle", "game"]);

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

/** The types a collection can declare it holds (plans/15): every catalog entry with a vocabulary key of its own, JSON-LD types first. */
export const TYPE_OPTIONS: (TypeRef & { key: string; meta: TypeMeta })[] = (() => {
  const seen = new Set<string>();
  const out: (TypeRef & { key: string; meta: TypeMeta })[] = [];
  for (const t of listTypes()) {
    if (t.type === "Thing" || t.type === "CreativeWork" || t.media_type === "application/vnd.menagerie+json" || t.media_type === "application/json" || t.media_type === "text/html") continue;
    if (seen.has(t.key)) continue;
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

export function statusesFor(e: Pick<Entity, "media_type" | "subtype">): Status[] {
  return typeMeta(e).statuses;
}
