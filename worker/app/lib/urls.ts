import type { CollectionSummary } from "./types";

// Addresses (plans/10, URLs). A collection's readable form is canonical;
// /c/{id} is the permanent form and redirects; Saved is its own root.

export function collectionPath(c: Pick<CollectionSummary, "kind" | "slug" | "owner" | "id">, viewerIsOwner = true): string {
  if (c.kind === "saved" && viewerIsOwner) return "/saved";
  return `/@${c.owner.handle}/${c.slug}`;
}

export function personPath(handle: string): string {
  return `/@${handle}`;
}

export function entityPath(id: string): string {
  return `/e/${id}`;
}

/** Strips a trailing child segment (an open item or a mode) from a collection URL. */
export function collectionBase(pathname: string): string {
  return pathname.replace(/\/(e\/[0-9A-Z]{26}|select|reorder|add|share)\/?$/, "");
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
