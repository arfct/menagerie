import type { Env } from "../../workers/env";
import type { ClientMetadata } from "./clients";

// The first-party clients (plans/14): the browser extension and the two
// apps are public OAuth clients whose Client ID Metadata Documents the
// Worker serves itself at /clients/{name}.json. loadClient resolves them in
// process, so the authorization server never fetches its own origin and
// local dev works without HTTPS.

/** The store and extension identities. Changing one orphans every install. */
export const APP_IDS = {
  ios: "com.artifact.menagerie",
  android: "com.artifact.menagerie",
  /** Derived from the key pinned in extension/targets/chrome/manifest.json. */
  chromeExtension: "pkhcmlkoapoebkkppeiidhnbbhdjdffl",
} as const;

export const FIRST_PARTY_CLIENTS = ["extension", "ios", "android"] as const;
export type FirstPartyClient = (typeof FIRST_PARTY_CLIENTS)[number];

export function isFirstPartyClient(name: string): name is FirstPartyClient {
  return (FIRST_PARTY_CLIENTS as readonly string[]).includes(name);
}

export function firstPartyClientId(env: Env, name: FirstPartyClient): string {
  return `${env.PUBLIC_ORIGIN}/clients/${name}.json`;
}

/** The first-party client a client_id names, or null for any other id. */
export function firstPartyClientFor(env: Env, clientId: string): FirstPartyClient | null {
  const prefix = `${env.PUBLIC_ORIGIN}/clients/`;
  if (!clientId.startsWith(prefix) || !clientId.endsWith(".json")) return null;
  const name = clientId.slice(prefix.length, -".json".length);
  return isFirstPartyClient(name) ? name : null;
}

/**
 * The metadata document for a first-party client. Every one returns to
 * /oauth/app, the page the apps claim as a Universal or App Link and the
 * extension reads from a content script; Chrome's identity API gets its
 * own redirect as well.
 */
export function firstPartyMetadata(env: Env, name: FirstPartyClient): ClientMetadata {
  const origin = env.PUBLIC_ORIGIN;
  const app = `${origin}/oauth/app`;
  const names: Record<FirstPartyClient, string> = { extension: "Menagerie for Chrome and Safari", ios: "Menagerie for iOS", android: "Menagerie for Android" };
  const redirects: Record<FirstPartyClient, string[]> = {
    extension: [`https://${APP_IDS.chromeExtension}.chromiumapp.org/oauth`, app],
    ios: [app],
    android: [app],
  };
  // The apps' own screens comment, heart, and share (plans/76); the extension only saves.
  const appScope = "read write:collections write:social share";
  const scopes: Record<FirstPartyClient, string> = { extension: "read write:collections", ios: appScope, android: appScope };
  return {
    client_id: firstPartyClientId(env, name),
    client_name: names[name],
    client_uri: origin,
    logo_uri: `${origin}/icon-192.png`,
    redirect_uris: redirects[name],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    scope: scopes[name],
    software_id: `menagerie-${name}`,
  };
}
