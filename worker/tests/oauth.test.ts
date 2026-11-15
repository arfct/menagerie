import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { pkceChallenge } from "../src/auth/crypto";
import { createSession } from "../src/auth/session";
import { hit, LIMITS } from "../src/auth/ratelimit";
import { mcpApp } from "../src/mcp/server";
import { oauthApp } from "../src/oauth/server";
import { redirectAllowed, validateRedirectUris } from "../src/oauth/clients";
import { base64url } from "../src/db/ids";
import { call, makePerson, type Json } from "./helpers";

// Step 12's exit tests: a host completes the flow without a pre-registered
// client (Client ID Metadata Document), PKCE is enforced, a revoked token
// fails every tool, and the wide-audience tool still asks.

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const origin = "https://collections.test";
const testEnv = { ...env, SESSION_SECRET: "oauth-test", PUBLIC_ORIGIN: origin };
const CLIENT_ID = "https://host.example/.well-known/collections-client.json";
const REDIRECT = "https://host.example/callback";

const metadataFetcher: typeof fetch = async (input) => {
  if (String(input) === CLIENT_ID) {
    return new Response(JSON.stringify({ client_id: CLIENT_ID, client_name: "Host Assistant", client_uri: "https://host.example", redirect_uris: [REDIRECT, "http://127.0.0.1/cb"] }), { headers: { "content-type": "application/json" } });
  }
  return new Response("nope", { status: 404 });
};

const oauth = oauthApp({ fetcher: metadataFetcher });
const mcp = mcpApp();

function verifier() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}
const form = (data: Record<string, string>) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(data).toString() });

async function authorizeUrl(v: string, extra: Record<string, string> = {}) {
  const u = new URL(`${origin}/oauth/authorize`);
  const params = { client_id: CLIENT_ID, redirect_uri: REDIRECT, response_type: "code", scope: "read write:collections share", state: "xyz", code_challenge: await pkceChallenge(v), code_challenge_method: "S256", resource: `${origin}/mcp`, ...extra };
  for (const [k, val] of Object.entries(params)) if (val !== "") u.searchParams.set(k, val);
  return u.toString();
}

/** Runs consent as the person and returns the code. */
async function consent(cookie: string, url: string): Promise<string> {
  const page = await oauth.request(url, { headers: { cookie } }, testEnv, ctx);
  expect(page.status).toBe(200);
  const htmlText = await page.text();
  expect(htmlText).toContain("Host Assistant");
  expect(htmlText).toContain("write:collections");
  const csrf = /name="csrf" value="([^"]+)"/.exec(htmlText)![1]!;
  const allow = await oauth.request(`${origin}/oauth/authorize`, { ...form({ csrf, decision: "allow" }), headers: { ...form({}).headers, cookie } }, testEnv, ctx);
  expect(allow.status).toBe(302);
  const loc = new URL(allow.headers.get("location")!);
  expect(loc.origin + loc.pathname).toBe(REDIRECT);
  expect(loc.searchParams.get("state")).toBe("xyz");
  return loc.searchParams.get("code")!;
}

describe("OAuth 2.1", () => {
  it("publishes RFC 8414 and RFC 9728 metadata", async () => {
    const as = (await (await oauth.request(`${origin}/.well-known/oauth-authorization-server`, {}, testEnv, ctx)).json()) as Json;
    expect(as).toMatchObject({ issuer: origin, token_endpoint: `${origin}/oauth/token`, code_challenge_methods_supported: ["S256"], client_id_metadata_document_supported: true });
    const pr = (await (await oauth.request(`${origin}/.well-known/oauth-protected-resource`, {}, testEnv, ctx)).json()) as Json;
    expect(pr).toMatchObject({ resource: `${origin}/mcp`, authorization_servers: [origin] });
    // The resource's own path finds the same document, and both name the default scopes, not social or sharing.
    const atPath = (await (await oauth.request(`${origin}/.well-known/oauth-protected-resource/mcp`, {}, testEnv, ctx)).json()) as Json;
    expect(atPath).toEqual(pr);
    expect(pr.scopes_supported).toEqual(["read", "write:collections"]);
    expect(as.scopes_supported).toEqual(["read", "write:collections", "write:social", "share"]);
  });

  it("asks MCP clients for read and write:collections in the 401 challenge", async () => {
    const res = await mcp.request("http://x/", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }, testEnv, ctx);
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource", scope="read write:collections"`);
  });

  it("serves a client like Google's custom apps: no scope asks for the default, and the code redeems with HTTP Basic", async () => {
    const p = await makePerson("gem");
    const s = await createSession(env.DB, p.id);
    const cookie = `session=${s.cookieValue}`;
    const redirect = "https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-1-collections_test";
    const reg = await oauth.request(`${origin}/oauth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Google", redirect_uris: [redirect], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }) }, testEnv, ctx);
    const clientId = ((await reg.json()) as { client_id: string }).client_id;
    const v = verifier();
    const page = await oauth.request(await authorizeUrl(v, { client_id: clientId, redirect_uri: redirect, scope: "" }), { headers: { cookie } }, testEnv, ctx);
    const html = await page.text();
    expect(html).toContain("<code>write:collections</code>");
    expect(html).not.toContain("<code>write:social</code>");
    expect(html).not.toContain("<code>share</code>");
    const csrf = /name="csrf" value="([^"]+)"/.exec(html)![1]!;
    const allow = await oauth.request(`${origin}/oauth/authorize`, { ...form({ csrf, decision: "allow" }), headers: { ...form({}).headers, cookie } }, testEnv, ctx);
    const code = new URL(allow.headers.get("location")!).searchParams.get("code")!;
    const basic = (id: string) => `Basic ${btoa(`${encodeURIComponent(id)}:`)}`;
    // A header and a body that name different clients name no one.
    const clash = await oauth.request(`${origin}/oauth/token`, { ...form({ grant_type: "authorization_code", code, client_id: "someone-else", code_verifier: v, redirect_uri: redirect }), headers: { ...form({}).headers, authorization: basic(clientId) } }, testEnv, ctx);
    expect(clash.status).toBe(400);
    const tok = await oauth.request(`${origin}/oauth/token`, { ...form({ grant_type: "authorization_code", code, code_verifier: v, redirect_uri: redirect }), headers: { ...form({}).headers, authorization: basic(clientId) } }, testEnv, ctx);
    expect(tok.status).toBe(200);
    const tokens = (await tok.json()) as { refresh_token: string; scope: string };
    expect(tokens.scope).toBe("read write:collections");
    // A JSON body works too.
    const refreshed = await oauth.request(`${origin}/oauth/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: clientId }) }, testEnv, ctx);
    expect(refreshed.status).toBe(200);
  });

  it("completes the flow for a Client ID Metadata Document client, then the token works and refreshes and revokes", async () => {
    const p = await makePerson("granter");
    const s = await createSession(env.DB, p.id);
    const cookie = `session=${s.cookieValue}`;
    const v = verifier();
    const url = await authorizeUrl(v);
    // Logged out: sent to sign in, then back.
    const anon = await oauth.request(url, {}, testEnv, ctx);
    expect(anon.status).toBe(302);
    expect(anon.headers.get("location")).toMatch(/^\/login\?next=%2Foauth%2Fauthorize/);
    const code = await consent(cookie, url);

    // Wrong verifier fails and does not burn the code.
    const bad = await oauth.request(`${origin}/oauth/token`, form({ grant_type: "authorization_code", code, client_id: CLIENT_ID, redirect_uri: REDIRECT, code_verifier: verifier(), resource: `${origin}/mcp` }), testEnv, ctx);
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as Json).error).toBe("invalid_grant");

    const tok = await oauth.request(`${origin}/oauth/token`, form({ grant_type: "authorization_code", code, client_id: CLIENT_ID, redirect_uri: REDIRECT, code_verifier: v, resource: `${origin}/mcp` }), testEnv, ctx);
    expect(tok.status).toBe(200);
    const tokens = (await tok.json()) as { access_token: string; refresh_token: string; scope: string; expires_in: number };
    expect(tokens.scope).toBe("read write:collections share");
    expect(tokens.expires_in).toBe(24 * 3600);
    // A code is single use.
    expect((await oauth.request(`${origin}/oauth/token`, form({ grant_type: "authorization_code", code, client_id: CLIENT_ID, code_verifier: v }), testEnv, ctx)).status).toBe(400);

    // The token drives MCP as the person, with the client's name on writes.
    const rpc = async (token: string, method: string, params?: Record<string, unknown>) => {
      const res = await mcp.request("http://x/", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }, testEnv, ctx);
      return { status: res.status, body: (await res.json()) as { result?: Json; error?: Json } };
    };
    const created = await rpc(tokens.access_token, "tools/call", { name: "create_collection", arguments: { title: "From the host" } });
    expect(created.body.result!.isError).toBeUndefined();
    const collection = created.body.result!.structuredContent as Json;
    const activity = await call("GET", `/collections/${collection.id}/activity`, { headers: p.headers });
    expect((activity.json.items as Json[])[0]).toMatchObject({ verb: "created", via: "Host Assistant" });
    // Making it public does not ask (plans/62, decision 4).
    const pub = await rpc(tokens.access_token, "tools/call", { name: "grant", arguments: { id: collection.id, principal_kind: "public", role: "view" } });
    expect(pub.body.result!.status).toBeUndefined();
    // Settings lists the connected client.
    const list = await call("GET", "/me/tokens", { headers: { cookie } });
    expect((list.json.items as Json[]).some((t) => t.client_name === "Host Assistant")).toBe(true);

    // Refresh rotates: the old pair dies, the new access token works.
    const refreshed = await oauth.request(`${origin}/oauth/token`, form({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: CLIENT_ID }), testEnv, ctx);
    expect(refreshed.status).toBe(200);
    const next = (await refreshed.json()) as { access_token: string; refresh_token: string };
    expect((await rpc(tokens.access_token, "ping")).status).toBe(401);
    expect((await rpc(next.access_token, "ping")).body.result).toEqual({});
    expect((await oauth.request(`${origin}/oauth/token`, form({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: CLIENT_ID }), testEnv, ctx)).status).toBe(400);

    // Revocation: every tool fails afterwards.
    expect((await oauth.request(`${origin}/oauth/revoke`, form({ token: next.refresh_token, client_id: CLIENT_ID }), testEnv, ctx)).status).toBe(200);
    expect((await rpc(next.access_token, "ping")).status).toBe(401);
    expect((await rpc(next.access_token, "tools/call", { name: "get_me", arguments: {} })).status).toBe(401);
  });

  it("refuses unregistered redirect URIs, missing PKCE, and a wrong resource; a missing resource or scope is tolerated", async () => {
    const p = await makePerson("strict");
    const s = await createSession(env.DB, p.id);
    const cookie = `session=${s.cookieValue}`;
    const v = verifier();
    const badRedirect = await oauth.request(await authorizeUrl(v, { redirect_uri: "https://evil.example/cb" }), { headers: { cookie } }, testEnv, ctx);
    expect(badRedirect.status).toBe(400);
    const noPkce = await oauth.request(await authorizeUrl(v, { code_challenge: "", code_challenge_method: "plain" }), { headers: { cookie } }, testEnv, ctx);
    expect(noPkce.status).toBe(302);
    expect(new URL(noPkce.headers.get("location")!).searchParams.get("error")).toBe("invalid_request");
    const wrongResource = await oauth.request(await authorizeUrl(v, { resource: "https://other.example/mcp" }), { headers: { cookie } }, testEnv, ctx);
    expect(new URL(wrongResource.headers.get("location")!).searchParams.get("error")).toBe("invalid_target");
    // A generic OAuth client (plans/14, Muse) sends no resource and scopes of
    // its own: the one resource is assumed and unknown scopes are dropped.
    const noResource = await oauth.request(await authorizeUrl(v, { resource: "" }), { headers: { cookie } }, testEnv, ctx);
    expect(noResource.status).toBe(200);
    const oddScope = await oauth.request(await authorizeUrl(v, { scope: "admin read" }), { headers: { cookie } }, testEnv, ctx);
    expect(oddScope.status).toBe(200);
    expect(await oddScope.text()).not.toContain("admin");
    const unknownClient = await oauth.request(await authorizeUrl(v, { client_id: "https://nowhere.example/client.json" }), { headers: { cookie } }, testEnv, ctx);
    expect(unknownClient.status).toBe(400);
    // Declining sends access_denied back.
    const url = await authorizeUrl(v);
    const page = await oauth.request(url, { headers: { cookie } }, testEnv, ctx);
    const csrf = /name="csrf" value="([^"]+)"/.exec(await page.text())![1]!;
    const deny = await oauth.request(`${origin}/oauth/authorize`, { ...form({ csrf, decision: "deny" }), headers: { ...form({}).headers, cookie } }, testEnv, ctx);
    expect(new URL(deny.headers.get("location")!).searchParams.get("error")).toBe("access_denied");
    // Loopback redirects match on any port; others exactly.
    expect(redirectAllowed(["http://127.0.0.1/cb"], "http://127.0.0.1:53211/cb")).toBe(true);
    expect(redirectAllowed(["https://a.example/cb"], "https://a.example/cb2")).toBe(false);
    expect(() => validateRedirectUris(["http://a.example/cb"])).toThrow(/https/);
  });

  it("registers a client dynamically (RFC 7591) and runs the flow with it", async () => {
    const p = await makePerson("dyn");
    const s = await createSession(env.DB, p.id);
    const cookie = `session=${s.cookieValue}`;
    const reg = await oauth.request(`${origin}/oauth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Old Host", redirect_uris: ["http://localhost/cb"] }) }, testEnv, ctx);
    expect(reg.status).toBe(201);
    const meta = (await reg.json()) as { client_id: string; token_endpoint_auth_method: string };
    expect(meta.client_id).toMatch(/^dyn_/);
    expect(meta.token_endpoint_auth_method).toBe("none");
    const v = verifier();
    const url = await authorizeUrl(v, { client_id: meta.client_id, redirect_uri: "http://localhost:4123/cb" });
    const page = await oauth.request(url, { headers: { cookie } }, testEnv, ctx);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Old Host");
    expect((await oauth.request(`${origin}/oauth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris: ["http://not-loopback.example/cb"] }) }, testEnv, ctx)).status).toBe(400);
  });
});

describe("TokenRateLimiter", () => {
  it("allows up to the limit in a window and then refuses with a retry hint", async () => {
    const key = `test:${Math.random()}`;
    const real = { ...env, RATE_LIMIT_SCALE: "1" };
    for (let i = 0; i < 5; i++) expect((await hit(real, key, 5, 60_000)).allowed).toBe(true);
    const sixth = await hit(real, key, 5, 60_000);
    expect(sixth.allowed).toBe(false);
    expect(sixth.retryAfterMs).toBeGreaterThan(0);
    expect(LIMITS.tokenWrites).toBeLessThan(LIMITS.sessionWrites);
  });

  it("returns 429 on the API once a token exceeds its write limit", async () => {
    // Scaled so the token's limit is 5 writes a minute: reaching the real 360
    // takes 361 writes, each a few D1 and Durable Object round trips, which
    // has timed out under a full parallel run. The budget scales up from 5
    // too, so the minute limit is the one that refuses.
    const limit = 5;
    const tight = { ...env, RATE_LIMIT_SCALE: String(limit / LIMITS.tokenWrites) } as typeof env;
    const p = await makePerson("busy");
    const write = () => call("PUT", `/entities/01J8Z3A9K7QWERTYASDFGH1234/note`, { headers: p.headers, body: { body: "x" }, env: tight });
    for (let i = 0; i < limit; i++) expect((await write()).status).not.toBe(429);
    const over = await write();
    expect(over.status).toBe(429);
    expect(over.json.limit).toBe("minute");
    expect(over.json.retry_after_seconds).toBeGreaterThan(0);
    expect(Number(over.headers.get("Retry-After"))).toBeGreaterThan(0);
  });
});
