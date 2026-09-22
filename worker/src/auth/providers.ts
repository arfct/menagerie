import type { Env } from "../../workers/env";
import { signEs256Jwt, verifyJwt, type Jwk, type JwtClaims } from "./crypto";

// Sign in with Google and Sign in with Apple, both OpenID Connect
// authorization code flows verified by the provider's ID token (plans/03).
// Apple returns the callback as a form POST and needs a client secret that
// is itself a short-lived ES256 JWT.

export type Provider = "google" | "apple";

export interface ProviderConfig {
  name: Provider;
  authorizeUrl: string;
  tokenUrl: string;
  jwksUrl: string;
  issuer: string | string[];
  clientId: string;
  scope: string;
  responseMode?: "form_post";
  clientSecret: (env: Env) => Promise<string>;
}

export function providerConfig(env: Env, name: Provider): ProviderConfig | null {
  if (name === "google") {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return null;
    return {
      name,
      authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      jwksUrl: "https://www.googleapis.com/oauth2/v3/certs",
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      clientId: env.GOOGLE_CLIENT_ID,
      scope: "openid email profile",
      clientSecret: async () => env.GOOGLE_CLIENT_SECRET!,
    };
  }
  if (!env.APPLE_CLIENT_ID || !env.APPLE_TEAM_ID || !env.APPLE_KEY_ID || !env.APPLE_PRIVATE_KEY) return null;
  return {
    name,
    authorizeUrl: "https://appleid.apple.com/auth/authorize",
    tokenUrl: "https://appleid.apple.com/auth/token",
    jwksUrl: "https://appleid.apple.com/auth/keys",
    issuer: "https://appleid.apple.com",
    clientId: env.APPLE_CLIENT_ID,
    scope: "name email",
    responseMode: "form_post",
    clientSecret: async (e) => {
      const now = Math.floor(Date.now() / 1000);
      return signEs256Jwt(e.APPLE_PRIVATE_KEY!, { kid: e.APPLE_KEY_ID }, {
        iss: e.APPLE_TEAM_ID,
        iat: now,
        exp: now + 300,
        aud: "https://appleid.apple.com",
        sub: e.APPLE_CLIENT_ID,
      });
    },
  };
}

export function redirectUri(env: Env, name: Provider): string {
  return `${env.PUBLIC_ORIGIN}/api/auth/${name}/callback`;
}

export function authorizeUrl(env: Env, cfg: ProviderConfig, state: string, nonce: string): string {
  const u = new URL(cfg.authorizeUrl);
  u.searchParams.set("client_id", cfg.clientId);
  u.searchParams.set("redirect_uri", redirectUri(env, cfg.name));
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", cfg.scope);
  u.searchParams.set("state", state);
  u.searchParams.set("nonce", nonce);
  if (cfg.responseMode) u.searchParams.set("response_mode", cfg.responseMode);
  if (cfg.name === "google") u.searchParams.set("prompt", "select_account");
  return u.toString();
}

export interface Identity {
  subject: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  avatar: string | null;
}

/** Exchanges the code and verifies the ID token. Throws with a short reason on failure. */
export async function exchangeCode(env: Env, cfg: ProviderConfig, code: string, nonce: string, fetcher: typeof fetch = fetch): Promise<Identity> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: cfg.clientId,
    client_secret: await cfg.clientSecret(env),
    redirect_uri: redirectUri(env, cfg.name),
  });
  const tokenRes = await fetcher(cfg.tokenUrl, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body });
  if (!tokenRes.ok) throw new Error(`token_exchange_failed:${tokenRes.status}`);
  const tokens = (await tokenRes.json()) as { id_token?: string };
  if (!tokens.id_token) throw new Error("no_id_token");

  const jwksRes = await fetcher(cfg.jwksUrl);
  if (!jwksRes.ok) throw new Error(`jwks_failed:${jwksRes.status}`);
  const { keys } = (await jwksRes.json()) as { keys: Jwk[] };
  const claims = await verifyJwt(tokens.id_token, keys, { issuer: cfg.issuer, audience: cfg.clientId });
  if (!claims) throw new Error("invalid_id_token");
  if (claims.nonce !== nonce) throw new Error("nonce_mismatch");
  return identityFromClaims(claims);
}

export function identityFromClaims(claims: JwtClaims): Identity {
  const verified = claims.email_verified === true || claims.email_verified === "true";
  return {
    subject: String(claims.sub),
    email: typeof claims.email === "string" ? claims.email.toLowerCase() : null,
    emailVerified: verified,
    name: typeof claims.name === "string" ? claims.name : null,
    avatar: typeof claims.picture === "string" ? claims.picture : null,
  };
}
