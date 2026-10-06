/** The product origin. Every API, OAuth, and link URL hangs off it. */
export const ORIGIN = "https://menagerie.fyi";
export const CLIENT_ID = `${ORIGIN}/clients/extension.json`;
export const SCOPE = "read write:collections";
export const RESOURCE = `${ORIGIN}/mcp`;
/** Where a tab-based sign-in (Safari) returns; the content script reads the code there. */
export const APP_REDIRECT = `${ORIGIN}/oauth/app`;
/** The Chrome extension id the pinned key in targets/chrome/manifest.json yields. */
export const CHROME_EXTENSION_ID = "pkhcmlkoapoebkkppeiidhnbbhdjdffl";

export const entityUrl = (id: string): string => `${ORIGIN}/e/${id}`;

/** A collection's readable address, as worker/app/lib/urls.ts makes it: Saved is its own root. */
export const collectionUrl = (c: { kind: string; slug: string; owner: { handle: string } }): string =>
  c.kind === "saved" ? `${ORIGIN}/saved` : `${ORIGIN}/@${c.owner.handle}/${c.slug}`;
