// The share tags for the site's own pages (the homepage and /about): the
// static preview in public/og.png, drawn by scripts/brand-images.mjs.
// Collections carry their own card (routes/$handleAt.$slug.tsx).

import { countOf, describeEntity, typeMeta, type Collection, type Entity } from "./types";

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

/** A collection's page tags and share card (plans/03, plans/05): noindex unless public. */
export function collectionHead(data: { collection: Collection; canonical: string; token: string | null } | undefined): Head {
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
    { property: "og:url", content: data.canonical },
    { property: "og:site_name", content: "Menagerie" },
    { name: "twitter:card", content: "summary_large_image" },
    { property: "og:image", content: `${new URL(data.canonical).origin}/api/collections/${c.id}/og.png${query ? `?${query}` : ""}` },
    ...(cover ? (cover.title ? [{ property: "og:image:alt", content: cover.title }] : []) : [{ property: "og:image:width", content: "1200" }, { property: "og:image:height", content: "630" }]),
  ];
  if (c.visibility !== "public") meta.push({ name: "robots", content: "noindex" });
  return { meta };
}

/**
 * A thing's page tags (plans/20): its name, and for a description the
 * type's subtitle and its own description ("Guy Gavriel Kay · 1990. A
 * kingdom's name, stolen."), as link previews and search results show it.
 */
export function entityHead(e: Entity, noindex = false): Head {
  const words = describeEntity(e);
  const title = words.title ?? typeMeta(e).label;
  const description = [words.subtitle, words.description].filter(Boolean).join(". ").slice(0, 300) || typeMeta(e).label;
  return {
    meta: [
      { title: `${title} · Menagerie` },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:site_name", content: "Menagerie" },
      ...(e.preview_url ? [{ property: "og:image", content: e.preview_url }, { name: "twitter:card", content: "summary_large_image" }] : []),
      ...(noindex ? [{ name: "robots", content: "noindex" }] : []),
    ],
  };
}
