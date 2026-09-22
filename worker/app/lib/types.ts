import type { components } from "@collections/spec/types";

export type Person = components["schemas"]["Person"];
export type PersonWithRelationship = components["schemas"]["PersonWithRelationship"];
export type Entity = components["schemas"]["Entity"];
export type Item = components["schemas"]["Item"];
export type Collection = components["schemas"]["Collection"];
export type CollectionSummary = components["schemas"]["CollectionSummary"];
export type Grant = components["schemas"]["Grant"];
export type Token = components["schemas"]["Token"];
export type Activity = components["schemas"]["Activity"];
export type Status = components["schemas"]["Status"];
export type Role = components["schemas"]["Role"];

export const STATUS_LABEL: Record<Status, string> = { been: "Been", want: "Want to go", recommend: "Recommend", own: "Own" };

export function typeLabel(e: Pick<Entity, "media_type" | "subtype">): string {
  if (e.subtype) return e.subtype.replace(/([a-z])([A-Z])/g, "$1 $2");
  switch (e.media_type) {
    case "text/vnd.collections.colors": return "Palette";
    case "text/html": return "Site";
    case "text/plain": return "Text";
    case "text/markdown": return "Markdown";
    case "text/uri-list": return "Links";
    case "application/gpx+xml": return "Route";
    default: return e.media_type.split("/")[1] ?? e.media_type;
  }
}
