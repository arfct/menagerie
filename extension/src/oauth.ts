import { CLIENT_ID, ORIGIN, RESOURCE, SCOPE } from "./config";
import { defaultFetch, errorMessage, HttpError, type Fetch } from "./http";
import type { Tokens } from "./types";

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomToken(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return base64url(buf);
}

/** PKCE S256: base64url(sha256(ascii(verifier))). */
export async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

export function authorizeUrl(p: { redirectUri: string; state: string; challenge: string }): string {
  const url = new URL(`${ORIGIN}/oauth/authorize`);
  url.search = new URLSearchParams({
    client_id: CLIENT_ID,
    response_type: "code",
    redirect_uri: p.redirectUri,
    scope: SCOPE,
    resource: RESOURCE,
    state: p.state,
    code_challenge: p.challenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

async function tokenRequest(form: Record<string, string>, f: Fetch, now: () => number): Promise<Tokens> {
  const res = await f(`${ORIGIN}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ client_id: CLIENT_ID, ...form }).toString(),
  });
  if (!res.ok) throw new HttpError(res.status, await errorMessage(res));
  const body = (await res.json()) as TokenResponse;
  return { access: body.access_token, refresh: body.refresh_token, expires_at: now() + body.expires_in * 1000 };
}

export function exchangeCode(p: { code: string; verifier: string; redirectUri: string }, f: Fetch = defaultFetch, now: () => number = Date.now): Promise<Tokens> {
  return tokenRequest({ grant_type: "authorization_code", code: p.code, code_verifier: p.verifier, redirect_uri: p.redirectUri }, f, now);
}

/** The server rotates: the returned refresh token replaces the one sent. */
export function refreshTokens(refreshToken: string, f: Fetch = defaultFetch, now: () => number = Date.now): Promise<Tokens> {
  return tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken }, f, now);
}

export async function revokeToken(token: string, f: Fetch = defaultFetch): Promise<void> {
  const res = await f(`${ORIGIN}/oauth/revoke`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token, client_id: CLIENT_ID }).toString(),
  });
  if (!res.ok) throw new HttpError(res.status, await errorMessage(res));
}
