// The share tags for the site's own pages (the homepage and /about): the
// static preview in public/og.png, drawn by scripts/brand-images.mjs.
// Collections carry their own card (routes/$handleAt.$slug.tsx).

import { sizedImage } from "@menagerie/spec/catalog";
import { itemShareUrl, withLinkKey } from "./share";
import { countOf, describeEntity, typeMeta, type Collection, type Entity, type Item } from "./types";

export const PITCH = "Collect anything. Curate together, with your friends and agents.";

type Meta = Record<string, string>;
export interface Head { meta: Meta[]; links?: Meta[] }

/** The root loader's public origin, read from a route's head matches. */
export function originOf(matches: readonly { loaderData?: unknown }[]): string {
  const root = matches[0]?.loaderData as { origin?: string } | undefined;
  return root?.origin ?? "https://menagerie.fyi";
}

export function siteHead(origin: string, path: string, title: string): Head {
  const url = `${origin}${path}`;
  return {
    meta: [
      { title },
      { name: "description", content: PITCH },
      { property: "og:title", content: title },
      { property: "og:description", content: PITCH },
      { property: "og:type", content: "website" },
      { property: "og:url", content: url },
      { property: "og:site_name", content: "Menagerie" },
      { property: "og:image", content: `${origin}/og.png` },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "collect any thing. curate together, with your friends and agents." },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: url }],
  };
}

/**
 * A friend link's landing (plans/26): the site's own share image, with text
 * that names who is asking. The address carries a token, so it is not indexed.
 */
export function friendLinkHead(origin: string, person: { display_name: string; handle: string }): Head {
  const title = `${person.display_name} invites you to join their Menagerie`;
  const description = "See their collections and make your own.";
  return {
    meta: [
      { title: `${person.display_name} · Menagerie` },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Menagerie" },
      { property: "og:image", content: `${origin}/og.png` },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "collect any thing. curate together, with your friends and agents." },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  };
}

/** A collection invite link's landing (plans/24): the site's own share image, with text naming who invites and to what. Not indexed. */
export function collectionInviteHead(origin: string, invite: { title: string; by: { display_name: string } | null }): Head {
  const title = invite.by ? `${invite.by.display_name} invites you to ${invite.title}` : `You're invited to ${invite.title}`;
  const description = "See the collection and add to it on Menagerie.";
  return {
    meta: [
      { title: `${invite.title} · Menagerie` },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Menagerie" },
      { property: "og:image", content: `${origin}/og.png` },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "collect any thing. curate together, with your friends and agents." },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  };
}

/** A page with a title and nothing else to say about itself. */
export function titleHead(title: string, noindex = false): Head {
  return { meta: [{ title }, ...(noindex ? [{ name: "robots", content: "noindex" }] : [])] };
}

/** A collection's page tags and share card (plans/03, plans/05): noindex unless public. Under an open item the item's page gives the picture (itemShareHead), so the card's tags are left out. */
export function collectionHead(data: { collection: Collection; canonical: string; token: string | null } | undefined, matches: readonly { routeId?: string }[] = []): Head {
  if (!data) return { meta: [{ title: "Not found" }] };
  const c = data.collection;
  const description = c.description ?? `${countOf(c, c.item_count)} by @${c.owner.handle}`;
  // With a cover (plans/51) the image is the cover's picture, at its own size; the address changes with it so share caches refetch.
  const cover = c.cover_item_id ? (c.previews[0] ?? null) : null;
  const query = new URLSearchParams({ ...(data.token ? { token: data.token } : {}), ...(cover ? { v: c.cover_item_id! } : {}) }).toString();
  const meta: Meta[] = [
    { title: `${c.title} · Menagerie` },
    { name: "description", content: description },
    { property: "og:title", content: c.title },
    { property: "og:description", content: description },
    { property: "og:type", content: "article" },
    // With the key where access is by link, so an app that follows og:url lands where the link did.
    { property: "og:url", content: withLinkKey(data.canonical, data.token) },
    { property: "og:site_name", content: "Menagerie" },
    { name: "twitter:card", content: "summary_large_image" },
  ];
  if (!matches.some((m) => m.routeId?.endsWith("/e/$entityId")))
    meta.push(
      { property: "og:image", content: `${new URL(data.canonical).origin}/api/collections/${c.id}/og.png${query ? `?${query}` : ""}` },
      ...(cover ? (cover.title ? [{ property: "og:image:alt", content: cover.title }] : []) : [{ property: "og:image:width", content: "1200" }, { property: "og:image:height", content: "630" }]),
    );
  if (c.visibility !== "public") meta.push({ name: "robots", content: "noindex" });
  return { meta };
}

/**
 * A thing's page tags (plans/20): its name, and for a description the
 * type's subtitle and its own description ("Guy Gavriel Kay · 1990. A
 * kingdom's name, stolen."), as link previews and search results show it.
 */
/**
 * A thing's preview tags. `url`, when given, is its address (`og:url`), the
 * one its Share button sends (plans/69). A thing with no preview of its own
 * shows its first link's picture, so a film made from links sends a poster.
 */
export function entityHead(e: Entity, noindex = false, url: string | null = null): Head {
  const words = describeEntity(e);
  const title = words.title ?? typeMeta(e).label;
  const description = [words.subtitle, words.description].filter(Boolean).join(". ").slice(0, 300) || typeMeta(e).label;
  const image = e.preview_url ?? e.anchors?.find((a) => a.image_url && !a.image_grid)?.image_url ?? null;
  return {
    meta: [
      { title: `${title} · Menagerie` },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:site_name", content: "Menagerie" },
      ...(url ? [{ property: "og:url", content: url }] : []),
      ...(image ? [{ property: "og:image", content: image }, { name: "twitter:card", content: "summary_large_image" }] : []),
      ...(noindex ? [{ name: "robots", content: "noindex" }] : []),
    ],
  };
}

/** Pixels asked of a poster for a link preview: Messages draws it at most about this wide on a phone at 3x. */
const SHARE_IMAGE_WIDTH = 600;

const firstOf = (v: unknown) => (Array.isArray(v) ? v[0] : v);
const textOf = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/**
 * The work a thing is about (a Recast's film, plans/59), read from its
 * JSON-LD body: a line for the preview ("Rope (1948), directed by Alfred
 * Hitchcock") and its poster's address. Nothing for any other body.
 */
export function aboutOf(e: Pick<Entity, "media_type" | "body">): { name: string | null; line: string | null; image: string | null } {
  const none = { name: null, line: null, image: null };
  if (!e.body || !e.media_type.startsWith("application/ld+json")) return none;
  let about: Record<string, unknown> | null = null;
  try {
    const b = JSON.parse(e.body) as { about?: unknown };
    const a = firstOf(b?.about);
    about = a && typeof a === "object" ? (a as Record<string, unknown>) : null;
  } catch {
    return none;
  }
  if (!about) return none;
  const name = textOf(about.name);
  const year = textOf(firstOf(about.datePublished))?.slice(0, 4) ?? null;
  const directors = (Array.isArray(about.director) ? about.director : [about.director]).map((d) => textOf((d as { name?: unknown } | null)?.name)).filter(Boolean);
  const line = name ? `${name}${year ? ` (${year})` : ""}${directors.length ? `, directed by ${directors.join(", ")}` : ""}` : null;
  const raw = firstOf(about.image);
  const url = textOf(raw) ?? textOf((raw as { url?: unknown } | null)?.url);
  return { name, line, image: url && /^https?:\/\//.test(url) ? sizedImage(url, SHARE_IMAGE_WIDTH) : null };
}

/**
 * An item's page in a collection (plans/10, URLs), as a link preview shows it
 * when the address is sent (lib/share.ts): the thing's title; for a
 * description who made it and the work it is about; for the picture the
 * item's own, else the thing's, else the work's poster. The collection's tags
 * (its card, its address) are replaced, since the address is the item's.
 */
export function itemShareHead(e: Entity, matches: readonly { loaderData?: unknown }[]): Head {
  const base = entityHead(e);
  const data = matches.map((m) => m.loaderData as { collection?: Collection; canonical?: string; token?: string | null } | undefined).find((d) => d?.collection && d.canonical);
  if (!data?.collection || !data.canonical) return base;
  const item = (data.collection.items as Item[] | undefined)?.find((i) => i.entity.id === e.id) ?? null;
  const maker = item?.made_by ? (item.made_by.display_name || `@${item.made_by.handle}`) : null;
  const about = aboutOf(e);
  const image = item?.image ?? e.preview_url ?? about.image;
  const words = describeEntity(e);
  const description = [maker ? `${e.subtype === "DreamCast" ? "Recast" : "Made"} by ${maker}` : null, about.line ?? words.subtitle, words.description].filter(Boolean).join(". ").slice(0, 300) || typeMeta(e).label;
  const replaced = new Set(["description", "og:description", "og:image", "twitter:card"]);
  return {
    meta: [
      ...base.meta.filter((m) => !replaced.has(m.name ?? m.property ?? "")),
      { name: "description", content: description },
      { property: "og:description", content: description },
      { property: "og:type", content: "article" },
      // The address the Share button sends, key and all where access is by link, so an app that follows og:url lands where the link did.
      { property: "og:url", content: itemShareUrl({ canonical: data.canonical, entityId: e.id, title: e.title, token: data.token }) },
      ...(image ? [{ property: "og:image", content: image }, { property: "og:image:alt", content: image === about.image && about.name ? `${about.name} poster` : (e.title ?? typeMeta(e).label) }, { name: "twitter:card", content: "summary_large_image" }] : []),
    ],
  };
}
