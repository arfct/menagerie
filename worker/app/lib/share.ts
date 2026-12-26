import { thingSegment } from "../../src/slug";

// Sending one item's address to someone (a Recast to a friend over
// iMessage): through the system share sheet where the browser has one
// (Safari on iPhone, iPad and Mac lists Messages there), else copied. The
// page at the address carries the preview Messages draws (lib/meta.ts,
// itemShareHead).

/** How a share ended: sent to the sheet, copied, or neither (dismissed, or the clipboard refused). */
export type Shared = "shared" | "copied" | "none";

/** Opens the share sheet with the address and title, or copies the address where there is no sheet. */
export async function shareLink(url: string, title: string): Promise<Shared> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title, url });
      return "shared";
    } catch (e) {
      // Dismissed by the person: nothing more to do. Any other refusal falls through to the copy.
      if ((e as { name?: string } | null)?.name === "AbortError") return "none";
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    return "none";
  }
}

/** A collection's address, or one under it, with the link key that opens it. */
export function withLinkKey(url: string, key: string | null | undefined): string {
  return key ? `${url}?key=${encodeURIComponent(key)}` : url;
}

/**
 * The address an item in a collection is shared at: the item's page in the
 * collection. Where access is by link it carries the key
 * (`/@{handle}/{slug}/e/{title-slug}-{entity}?key=…`, plans/68), so whoever
 * opens it can see it; `link` is the collection's link as the share settings
 * give it, `token` the key the viewer came in with.
 */
export function itemShareUrl(o: { canonical: string; entityId: string; title?: string | null; link?: string | null; token?: string | null }): string {
  let key = o.token ?? null;
  if (!key && o.link) {
    try {
      key = new URL(o.link).searchParams.get("key");
    } catch {
      key = null;
    }
  }
  return withLinkKey(`${o.canonical}/e/${thingSegment({ id: o.entityId, title: o.title })}`, key);
}
