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
  | "camera" | "paste" | "note" | "takeout" | "attach" | "marble" | "shuffle";

/** Type vocabulary: a label and an icon per media type or schema.org subtype (plans/04 order). */
export interface TypeMeta { key: string; label: string; plural: string; icon: IconName }

const BY_SUBTYPE: Record<string, TypeMeta> = {
  Place: { key: "place", label: "Place", plural: "Places", icon: "place" },
  Restaurant: { key: "place", label: "Restaurant", plural: "Restaurants", icon: "place" },
  Recipe: { key: "recipe", label: "Recipe", plural: "Recipes", icon: "recipe" },
  Product: { key: "product", label: "Product", plural: "Products", icon: "tag" },
  SoftwareApplication: { key: "app", label: "App", plural: "Apps", icon: "code" },
  Movie: { key: "film", label: "Film", plural: "Films", icon: "image" },
  Book: { key: "book", label: "Book", plural: "Books", icon: "text" },
  Event: { key: "event", label: "Event", plural: "Events", icon: "star" },
};
const BY_MEDIA: Record<string, TypeMeta> = {
  "text/vnd.menagerie.colors": { key: "palette", label: "Palette", plural: "Palettes", icon: "palette" },
  "application/vnd.menagerie.marble+json": { key: "marble", label: "Marble", plural: "Marbles", icon: "marble" },
  "text/html": { key: "site", label: "Site", plural: "Sites", icon: "code" },
  "text/plain": { key: "text", label: "Text", plural: "Texts", icon: "text" },
  "text/markdown": { key: "text", label: "Note", plural: "Notes", icon: "text" },
  "text/uri-list": { key: "link", label: "Link", plural: "Links", icon: "link" },
  "application/gpx+xml": { key: "trail", label: "Route", plural: "Routes", icon: "map" },
  "application/geo+json": { key: "place", label: "Map", plural: "Maps", icon: "map" },
  "application/vnd.menagerie+json": { key: "list", label: "Collection", plural: "Collections", icon: "collections" },
  "application/json": { key: "json", label: "Data", plural: "Data", icon: "code" },
  "application/ld+json": { key: "json", label: "Data", plural: "Data", icon: "code" },
};

export function typeMeta(e: Pick<Entity, "media_type" | "subtype">): TypeMeta {
  if (e.subtype && BY_SUBTYPE[e.subtype]) return BY_SUBTYPE[e.subtype]!;
  if (BY_MEDIA[e.media_type]) return BY_MEDIA[e.media_type]!;
  if (e.subtype) return { key: e.subtype.toLowerCase(), label: e.subtype.replace(/([a-z])([A-Z])/g, "$1 $2"), plural: e.subtype.replace(/([a-z])([A-Z])/g, "$1 $2") + "s", icon: "tag" };
  if (e.media_type.startsWith("image/")) return { key: "image", label: "Image", plural: "Images", icon: "image" };
  const sub = e.media_type.split("/")[1] ?? e.media_type;
  return { key: sub, label: sub, plural: sub, icon: "tag" };
}

/** The types a collection can declare it holds (plans/15), as the type vocabulary names them. */
export const TYPE_OPTIONS: (TypeRef & { key: string; meta: TypeMeta })[] = [
  ...Object.entries(BY_SUBTYPE).map(([subtype, meta]) => ({ media_type: "application/ld+json", subtype, key: `application/ld+json;${subtype}`, meta })),
  ...Object.entries(BY_MEDIA)
    .filter(([mt]) => !["application/vnd.menagerie+json", "application/json", "application/ld+json", "text/html"].includes(mt))
    .map(([media_type, meta]) => ({ media_type, subtype: null, key: media_type, meta })),
];

/** The TypeRef a chip key or select value names, or null for "anything". */
export function typeFromKey(key: string | null | undefined): TypeRef | null {
  if (!key) return null;
  const [media_type, subtype] = key.split(";");
  return media_type ? { media_type, subtype: subtype ?? null } : null;
}

/** Same kind of thing, by the vocabulary's key: a Places collection takes a Restaurant. */
export function sameType(a: TypeRef | null | undefined, b: TypeRef | null | undefined): boolean {
  return Boolean(a && b) && typeMeta(a!).key === typeMeta(b!).key;
}

export function typeLabel(e: Pick<Entity, "media_type" | "subtype">): string {
  return typeMeta(e).label;
}

/** A stable key that groups items of one type for the Saved page's chips. */
export function typeKey(e: Pick<Entity, "media_type" | "subtype">): string {
  return e.subtype ? `${e.media_type};${e.subtype}` : e.media_type;
}

export function statusesFor(e: Pick<Entity, "media_type" | "subtype">): Status[] {
  const k = typeMeta(e).key;
  if (k === "product" || k === "app" || k === "palette" || k === "book" || k === "film" || k === "marble") return ["own", "want", "recommend"];
  if (k === "recipe") return ["been", "want", "recommend"];
  return ["been", "want", "recommend"];
}
