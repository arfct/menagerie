import { collectionIdPath, idOfSegment, thingSegment } from "../../src/slug";
import type { CollectionSummary } from "./types";

export { collectionIdPath, idOfSegment, thingSegment };

// Addresses (plans/10, URLs). A collection's readable form is canonical;
// /c/{title-slug}-{id} is the permanent form and redirects; Saved is its own root.

export function collectionPath(c: Pick<CollectionSummary, "kind" | "slug" | "owner" | "id">, viewerIsOwner = true): string {
  if (c.kind === "saved" && viewerIsOwner) return "/saved";
  return `/@${c.owner.handle}/${c.slug}`;
}

export function personPath(handle: string): string {
  return `/@${handle}`;
}

/** A thing on its own (plans/68): `/e/{title-slug}-{id}`. */
export function entityPath(e: { id: string; title?: string | null }): string {
  return `/e/${thingSegment(e)}`;
}

/** A thing open in a collection, under the collection's path. */
export function itemPathIn(base: string, e: { id: string; title?: string | null }): string {
  return `${base}/e/${thingSegment(e)}`;
}

/** The canonical form of `pathname` whose last segment addresses `e`, or null when it already is. */
export function canonicalThingPath(pathname: string, e: { id: string; title?: string | null }): string | null {
  const at = pathname.lastIndexOf("/");
  const segment = thingSegment(e);
  return pathname.slice(at + 1) === segment ? null : `${pathname.slice(0, at + 1)}${segment}`;
}

/** Strips a trailing child segment (an open item or a mode) from a collection URL. */
export function collectionBase(pathname: string): string {
  return pathname.replace(/\/(e\/[^/]+|select|reorder|add|share)\/?$/, "");
}

export type Destination = "gallery" | "collections" | "saved" | "friends";

/** The pages that sit at the root of the hierarchy: no back arrow, a destination selected. */
export function isRootPath(pathname: string): boolean {
  return pathname === "/" || pathname === "/collections" || pathname === "/saved" || pathname === "/friends";
}

export function tabFor(pathname: string): Destination | null {
  if (pathname === "/") return "gallery";
  if (pathname.startsWith("/collections") || pathname.startsWith("/@") || pathname.startsWith("/c/")) return "collections";
  if (pathname.startsWith("/saved")) return "saved";
  if (pathname.startsWith("/friends") || pathname.startsWith("/following")) return "friends";
  return null;
}

/**
 * The view's title for the top band (plans/11): lowercase, and a link to the
 * root of the section, so inside a collection it is the way out.
 */
export function viewTitle(pathname: string, search = ""): { label: string; to: string } | null {
  // Searching, the title is what was typed, as typed.
  if (pathname === "/search") {
    const q = new URLSearchParams(search).get("q")?.trim();
    return { label: q || "search", to: `/search${search}` };
  }
  const tab = tabFor(pathname);
  if (tab === "gallery") return { label: "gallery", to: "/" };
  if (tab === "saved") return { label: "saved", to: "/saved" };
  if (tab === "friends") return { label: "sharing", to: "/friends" };
  if (pathname.startsWith("/@") && !pathname.slice(2).includes("/")) return { label: pathname.slice(1).toLowerCase(), to: pathname };
  if (tab === "collections") return { label: "collections", to: "/collections" };
  const first = pathname.split("/")[1] ?? "";
  const named: Record<string, string> = { settings: "settings", welcome: "welcome", add: "add", new: "new collection", import: "import", terms: "terms", privacy: "privacy", support: "support", e: "thing" };
  return named[first] ? { label: named[first]!, to: pathname } : null;
}
