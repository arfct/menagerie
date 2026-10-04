// The share tags for the site's own pages (the homepage and /about): the
// static preview in public/og.png, drawn by scripts/brand-images.mjs.
// Collections carry their own card (routes/collection.tsx).

export const PITCH = "Collect anything. Curate together, with your friends and agents.";

/** The root loader's public origin, read from a route's meta matches. */
export function originOf(matches: readonly unknown[]): string {
  const root = matches.find((m) => (m as { id?: string } | undefined)?.id === "root") as { data?: { origin?: string } } | undefined;
  return root?.data?.origin ?? "https://menagerie.fyi";
}

export function siteMeta(origin: string, path: string, title: string) {
  const url = `${origin}${path}`;
  return [
    { title },
    { name: "description", content: PITCH },
    { tagName: "link", rel: "canonical", href: url },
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
  ];
}
