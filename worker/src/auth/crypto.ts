import { base64url } from "../db/ids";

// WebCrypto helpers for sign-in: HMAC-signed cookies, JWT verification
// against a provider's JWKS, and the ES256 client secret Apple requires.

const enc = new TextEncoder();
const dec = new TextDecoder();

export function base64urlDecode(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/** `payload.signature`, both base64url. */
export async function sign(secret: string, payload: string): Promise<string> {
  const body = base64url(enc.encode(payload));
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(body));
  return `${body}.${base64url(new Uint8Array(sig))}`;
}

export async function verify(secret: string, token: string): Promise<string | null> {
  const dot = token.lastIndexOf(".");
  if (dot < 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  let ok = false;
  try {
    ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), base64urlDecode(sig) as BufferSource, enc.encode(body));
  } catch {
    return null;
  }
  if (!ok) return null;
  try {
    return dec.decode(base64urlDecode(body));
  } catch {
    return null;
  }
}

export interface Jwk extends JsonWebKey {
  kid?: string;
  alg?: string;
}

export interface JwtClaims {
  iss?: string;
  sub?: string;
  aud?: string | string[];
  exp?: number;
  iat?: number;
  nonce?: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
  picture?: string;
  [k: string]: unknown;
}

/** Verifies an RS256 or ES256 JWT against a JWKS and returns its claims, or null. */
export async function verifyJwt(token: string, jwks: Jwk[], opts: { issuer: string | string[]; audience: string; now?: number }): Promise<JwtClaims | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  let header: { alg?: string; kid?: string };
  let claims: JwtClaims;
  try {
    header = JSON.parse(dec.decode(base64urlDecode(parts[0]!)));
    claims = JSON.parse(dec.decode(base64urlDecode(parts[1]!)));
  } catch {
    return null;
  }
  const alg = header.alg;
  if (alg !== "RS256" && alg !== "ES256") return null;
  const candidates = jwks.filter((k) => (header.kid ? k.kid === header.kid : true) && (!k.alg || k.alg === alg));
  const data = enc.encode(`${parts[0]}.${parts[1]}`);
  const sig = base64urlDecode(parts[2]!);
  let valid = false;
  for (const jwk of candidates) {
    try {
      const key = await crypto.subtle.importKey(
        "jwk",
        jwk,
        alg === "RS256" ? { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } : { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["verify"],
      );
      valid = await crypto.subtle.verify(alg === "RS256" ? "RSASSA-PKCS1-v1_5" : { name: "ECDSA", hash: "SHA-256" }, key, sig as BufferSource, data);
    } catch {
      valid = false;
    }
    if (valid) break;
  }
  if (!valid) return null;
  const now = Math.floor((opts.now ?? Date.now()) / 1000);
  const issuers = Array.isArray(opts.issuer) ? opts.issuer : [opts.issuer];
  if (!claims.iss || !issuers.includes(claims.iss)) return null;
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(opts.audience)) return null;
  if (typeof claims.exp !== "number" || claims.exp <= now - 60) return null;
  return claims;
}

/** Signs a compact ES256 JWT; Apple's client secret is one of these. */
export async function signEs256Jwt(pkcs8Pem: string, header: Record<string, unknown>, claims: Record<string, unknown>): Promise<string> {
  const pem = pkcs8Pem.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "");
  const key = await crypto.subtle.importKey("pkcs8", base64urlDecode(pem.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")) as BufferSource, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const h = base64url(enc.encode(JSON.stringify({ alg: "ES256", typ: "JWT", ...header })));
  const c = base64url(enc.encode(JSON.stringify(claims)));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${h}.${c}`));
  return `${h}.${c}.${base64url(new Uint8Array(sig))}`;
}

/** PKCE: S256 challenge for a verifier. */
export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(verifier));
  return base64url(new Uint8Array(digest));
}
