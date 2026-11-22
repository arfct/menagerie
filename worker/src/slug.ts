// Title slugs (plans/68): the readable words an address carries before an id.
// One module for the server (exports, email) and the web app (routes, links),
// so every address for a thing is spelled the same way.

/** Lowercase ASCII words from a title, joined by hyphens, at most `max` characters, cut at a word. Empty when nothing Latin is left. */
export function titleSlug(title: string, max = 80): string {
  const s = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (s.length <= max) return s;
  const cut = s.slice(0, max + 1);
  const at = cut.lastIndexOf("-");
  return (at > 0 ? cut.slice(0, at) : s.slice(0, max)).replace(/-+$/g, "");
}

/** The longest title slug a thing's address carries. */
export const THING_SLUG_MAX = 60;

/**
 * A thing's path segment: its title's slug, then its id in lowercase
 * (`ichiran-shibuya-01jx5k3q9w7n2b4c6d8e0f1g2h`). A thing with no title, or
 * one whose title has no Latin letters, is its id alone.
 */
export function thingSegment(e: { id: string; title?: string | null }): string {
  const words = e.title ? titleSlug(e.title, THING_SLUG_MAX) : "";
  const id = e.id.toLowerCase();
  return words ? `${words}-${id}` : id;
}

const ID_TAIL = /(?:^|-)([0-9a-hjkmnp-tv-z]{26})$/i;

/** The id a thing's or collection's segment ends with, in the stored (uppercase) form; any other segment comes back as given, so an unknown id still reads as not found. */
export function idOfSegment(segment: string): string {
  const m = ID_TAIL.exec(segment);
  return m ? m[1]!.toUpperCase() : segment;
}

/** A collection's permanent address (plans/68): `/c/{title-slug}-{id}`. It works for anyone the collection is shared with, after a rename, and after the owner is gone, and redirects to the readable form. */
export function collectionIdPath(c: { id: string; title?: string | null }): string {
  return `/c/${thingSegment(c)}`;
}
