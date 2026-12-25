import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import tools from "@menagerie/spec/tools.json";
import { pkceChallenge } from "../src/auth/crypto";
import { createSession } from "../src/auth/session";
import { mcpApp } from "../src/mcp/server";
import { describeTool, type Tool } from "../src/mcp/tools";
import { loadClient } from "../src/oauth/clients";
import { APP_IDS, firstPartyClientId, firstPartyMetadata } from "../src/oauth/firstparty";
import { oauthApp, scopesForConsent } from "../src/oauth/server";
import { base64url, secret, sha256Hex } from "../src/db/ids";
import kotlinFlow from "../../android/core/src/main/kotlin/com/artifact/menagerie/core/OAuthFlow.kt?raw";
import swiftFlow from "../../apple/MenagerieKit/Sources/MenagerieKit/OAuthFlow.swift?raw";
import extensionConfig from "../../extension/src/config.ts?raw";
import { call, makeAgentToken, makePerson, type Json } from "./helpers";

// Plan 14, step 0: the first-party clients sign in over OAuth with a
// metadata document the Worker serves itself and return to /oauth/app; the
// platform association files appear only when configured; ChatGPT's review
// finds userinfo, OpenID discovery, and per-tool security schemes.

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const origin = "https://collections.test";
const testEnv = { ...env, SESSION_SECRET: "apps-test", PUBLIC_ORIGIN: origin };
const neverFetch: typeof fetch = async (input) => {
  throw new Error(`unexpected fetch of ${String(input)}`);
};
const oauth = oauthApp({ fetcher: neverFetch });
const mcp = mcpApp();
const form = (data: Record<string, string>, cookie?: string) => ({ method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...(cookie ? { cookie } : {}) }, body: new URLSearchParams(data).toString() });

async function signIn(clientId: string, redirectUri: string, scope = "read write:collections") {
  const p = await makePerson("apps");
  const s = await createSession(env.DB, p.id);
  const cookie = `session=${s.cookieValue}`;
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const u = new URL(`${origin}/oauth/authorize`);
  for (const [k, v] of Object.entries({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope, state: "s1", code_challenge: await pkceChallenge(verifier), code_challenge_method: "S256", resource: `${origin}/mcp` })) u.searchParams.set(k, v);
  const page = await oauth.request(u.toString(), { headers: { cookie } }, testEnv, ctx);
  expect(page.status).toBe(200);
  const htmlText = await page.text();
  const csrf = /name="csrf" value="([^"]+)"/.exec(htmlText)![1]!;
  const allow = await oauth.request(`${origin}/oauth/authorize`, form({ csrf, decision: "allow" }, cookie), testEnv, ctx);
  expect(allow.status).toBe(302);
  const loc = new URL(allow.headers.get("location")!);
  const token = await oauth.request(`${origin}/oauth/token`, form({ grant_type: "authorization_code", client_id: clientId, code: loc.searchParams.get("code")!, code_verifier: verifier, redirect_uri: redirectUri }), testEnv, ctx);
  expect(token.status).toBe(200);
  return { person: p, html: htmlText, location: loc, tokens: (await token.json()) as { access_token: string; refresh_token: string; scope: string } };
}

describe("first-party clients", () => {
  it("serves a metadata document per client and nothing else under /clients", async () => {
    for (const name of ["extension", "ios", "android"] as const) {
      const res = await oauth.request(`${origin}/clients/${name}.json`, {}, testEnv, ctx);
      expect(res.status).toBe(200);
      const doc = (await res.json()) as Json;
      expect(doc.client_id).toBe(`${origin}/clients/${name}.json`);
      expect(doc.token_endpoint_auth_method).toBe("none");
      expect(doc.redirect_uris).toContain(`${origin}/oauth/app`);
    }
    const ext = (await (await oauth.request(`${origin}/clients/extension.json`, {}, testEnv, ctx)).json()) as { redirect_uris: string[] };
    expect(ext.redirect_uris).toContain(`https://${APP_IDS.chromeExtension}.chromiumapp.org/oauth`);
    expect((await oauth.request(`${origin}/clients/other.json`, {}, testEnv, ctx)).status).toBe(404);
    expect((await oauth.request(`${origin}/clients/ios`, {}, testEnv, ctx)).status).toBe(404);
  });

  it("signs the iOS app in without fetching its own origin and returns to /oauth/app", async () => {
    const clientId = firstPartyClientId(testEnv, "ios");
    const { html, location, tokens } = await signIn(clientId, `${origin}/oauth/app`);
    expect(html).toContain("Menagerie for iOS");
    expect(location.origin + location.pathname).toBe(`${origin}/oauth/app`);
    expect(location.searchParams.get("state")).toBe("s1");
    expect(tokens.scope).toBe("read write:collections");
    // The token reaches the API like any other.
    const me = await oauth.request(`${origin}/oauth/userinfo`, { headers: { authorization: `Bearer ${tokens.access_token}` } }, testEnv, ctx);
    expect(me.status).toBe(200);
    // Settings lists the client by its name.
    const row = await env.DB.prepare("SELECT name, origin FROM oauth_client WHERE id = ?").bind(clientId).first<{ name: string; origin: string }>();
    expect(row).toEqual({ name: "Menagerie for iOS", origin });
  });

  it("registers the two apps for what their screens need, and the extension for no more than before (plans/76)", async () => {
    const scopeOf = async (name: string) => ((await (await oauth.request(`${origin}/clients/${name}.json`, {}, testEnv, ctx)).json()) as Json).scope;
    expect(await scopeOf("ios")).toBe("read write:collections write:social share");
    expect(await scopeOf("android")).toBe("read write:collections write:social share");
    expect(await scopeOf("extension")).toBe("read write:collections");
  });

  it.each([["ios", swiftFlow], ["android", kotlinFlow], ["extension", extensionConfig]] as const)("asks from %s for the scope its client document names", (name, source) => {
    const asked = /scope(?:: | = )"([^"]+)"/i.exec(source)![1];
    expect(asked).toBe(firstPartyMetadata(testEnv, name).scope);
  });

  it("names all four scopes on the consent screen of a new build, and grants them", async () => {
    const { html, tokens } = await signIn(firstPartyClientId(testEnv, "ios"), `${origin}/oauth/app`, "read write:collections write:social share");
    for (const s of ["read", "write:collections", "write:social", "share"]) expect(html).toContain(`<code>${s}</code>`);
    expect(tokens.scope).toBe("read write:collections write:social share");
  });

  it("gives an old build what it asks for, and never more by refreshing", async () => {
    const clientId = firstPartyClientId(testEnv, "android");
    const { html, tokens } = await signIn(clientId, `${origin}/oauth/app`);
    expect(html).not.toContain("<code>share</code>");
    expect(tokens.scope).toBe("read write:collections");
    const refresh = async (refresh_token: string, extra: Record<string, string> = {}) => {
      const r = await oauth.request(`${origin}/oauth/token`, form({ grant_type: "refresh_token", client_id: clientId, refresh_token, ...extra }), testEnv, ctx);
      expect(r.status).toBe(200);
      return (await r.json()) as { access_token: string; refresh_token: string; scope: string };
    };
    const second = await refresh(tokens.refresh_token);
    expect(second.scope).toBe("read write:collections");
    const third = await refresh(second.refresh_token, { scope: "read write:collections write:social share" });
    expect(third.scope).toBe("read write:collections");
    const headers = { authorization: `Bearer ${third.access_token}` };
    expect((await call("POST", "/collections", { headers, body: { title: "Still works" } })).status).toBe(201);
    expect((await call("GET", "/me/friends", { headers })).status).toBe(200);
    expect((await call("POST", "/groups", { headers, body: { name: "No" } })).status).toBe(403);
  });

  it("lets the extension return through Chrome's identity redirect", async () => {
    const clientId = firstPartyClientId(testEnv, "extension");
    const redirect = `https://${APP_IDS.chromeExtension}.chromiumapp.org/oauth`;
    const { location } = await signIn(clientId, redirect);
    expect(location.origin + location.pathname).toBe(redirect);
  });

  it("shows the return page without echoing the code", async () => {
    const ok = await oauth.request(`${origin}/oauth/app?code=secret-code&state=s1`, {}, testEnv, ctx);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    const text = await ok.text();
    expect(text).toContain("Signed in");
    expect(text).not.toContain("secret-code");
    const denied = await oauth.request(`${origin}/oauth/app?error=access_denied&error_description=The+person+declined`, {}, testEnv, ctx);
    expect(denied.status).toBe(400);
    expect(await denied.text()).toContain("The person declined");
  });
});

describe("a generic OAuth client, such as Muse's custom connector", () => {
  it("drops unknown scopes, falls back to the client's registered scope, then read and write:collections, and always keeps read", () => {
    expect(scopesForConsent("openid email", "read write:collections")).toEqual(["read", "write:collections"]);
    expect(scopesForConsent(undefined, "read write:collections")).toEqual(["read", "write:collections"]);
    expect(scopesForConsent("write:social", "read write:collections")).toEqual(["read", "write:social"]);
    expect(scopesForConsent(undefined, undefined)).toEqual(["read", "write:collections"]);
    expect(scopesForConsent("", " ")).toEqual(["read", "write:collections"]);
    expect(scopesForConsent("share+read", "")).toEqual(["read", "share"]);
  });

  it("completes consent without a resource indicator or a known scope, granting the registered scope", async () => {
    const reg = await oauth.request(`${origin}/oauth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Muse", redirect_uris: ["https://agent.example/oauth/callback"], scope: "read write:collections" }) }, testEnv, ctx);
    expect(reg.status).toBe(201);
    const { client_id } = (await reg.json()) as { client_id: string };
    const p = await makePerson("muser");
    const s = await createSession(env.DB, p.id);
    const cookie = `session=${s.cookieValue}`;
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const u = new URL(`${origin}/oauth/authorize`);
    for (const [k, v] of Object.entries({ client_id, redirect_uri: "https://agent.example/oauth/callback", response_type: "code", scope: "openid profile", state: "m1", code_challenge: await pkceChallenge(verifier), code_challenge_method: "S256" })) u.searchParams.set(k, v);
    const page = await oauth.request(u.toString(), { headers: { cookie } }, testEnv, ctx);
    expect(page.status).toBe(200);
    const htmlText = await page.text();
    expect(htmlText).toContain("write:collections");
    expect(htmlText).not.toContain("openid");
    const csrf = /name="csrf" value="([^"]+)"/.exec(htmlText)![1]!;
    const allow = await oauth.request(`${origin}/oauth/authorize`, form({ csrf, decision: "allow" }, cookie), testEnv, ctx);
    expect(allow.status).toBe(302);
    const loc = new URL(allow.headers.get("location")!);
    const token = await oauth.request(`${origin}/oauth/token`, form({ grant_type: "authorization_code", client_id, code: loc.searchParams.get("code")!, code_verifier: verifier, redirect_uri: "https://agent.example/oauth/callback" }), testEnv, ctx);
    expect(token.status).toBe(200);
    expect(((await token.json()) as { scope: string }).scope).toBe("read write:collections");
  });
});

describe("a session from a first-party token (plans/16)", () => {
  it("sets the cookie for the product's own clients and refuses every other token", async () => {
    const p = await makePerson("sharer");
    // A token issued to the iOS client: the client row exists once loadClient has seen it.
    const clientId = firstPartyClientId(env, "ios");
    await loadClient(env, clientId);
    const token = `mfyi_a_${secret(32)}`;
    await env.DB.prepare("INSERT INTO oauth_token (id, client_id, person_id, scopes, created_at) VALUES (?, ?, ?, 'read write:collections', ?)").bind(await sha256Hex(token), clientId, p.id, new Date().toISOString()).run();
    const res = await call("POST", "/auth/session", { headers: { authorization: `Bearer ${token}` } });
    expect(res.status).toBe(204);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^session=/);
    // The cookie is a real session for that person.
    const me = await call("GET", "/me", { headers: { cookie: cookie.split(";")[0]! } });
    expect(me.status).toBe(200);
    expect(me.json.id).toBe(p.id);
    // A personal token and an outside client's token do not get one.
    expect((await call("POST", "/auth/session", { headers: p.headers })).status).toBe(403);
    const agent = await makeAgentToken(p.id, "Outsider");
    expect((await call("POST", "/auth/session", { headers: agent.headers })).status).toBe(403);
    expect((await call("POST", "/auth/session", {})).status).toBe(401);
  });
});

describe("platform files", () => {
  it("publishes the Apple and Android association files only when configured", async () => {
    expect((await oauth.request(`${origin}/.well-known/apple-app-site-association`, {}, { ...testEnv, APPLE_TEAM_ID: undefined }, ctx)).status).toBe(404);
    expect((await oauth.request(`${origin}/.well-known/assetlinks.json`, {}, testEnv, ctx)).status).toBe(404);
    expect((await oauth.request(`${origin}/.well-known/openai-apps-challenge`, {}, testEnv, ctx)).status).toBe(404);

    const configured = { ...testEnv, APPLE_TEAM_ID: "TEAM12345", ANDROID_CERT_SHA256: "AA:BB, CC:DD", OPENAI_APPS_CHALLENGE: "challenge-token" };
    const apple = await oauth.request(`${origin}/.well-known/apple-app-site-association`, {}, configured, ctx);
    expect(apple.headers.get("content-type")).toMatch(/application\/json/);
    expect(await apple.json()).toMatchObject({ applinks: { details: [{ appIDs: [`TEAM12345.${APP_IDS.ios}`] }] }, webcredentials: { apps: [`TEAM12345.${APP_IDS.ios}`] } });
    const android = (await (await oauth.request(`${origin}/.well-known/assetlinks.json`, {}, configured, ctx)).json()) as { target: { package_name: string; sha256_cert_fingerprints: string[] } }[];
    expect(android[0]!.target).toEqual({ namespace: "android_app", package_name: APP_IDS.android, sha256_cert_fingerprints: ["AA:BB", "CC:DD"] });
    expect(await (await oauth.request(`${origin}/.well-known/openai-apps-challenge`, {}, configured, ctx)).text()).toBe("challenge-token");
  });
});

describe("what ChatGPT's review reads", () => {
  it("publishes OpenID discovery pointing at userinfo", async () => {
    const res = await oauth.request(`${origin}/.well-known/openid-configuration`, {}, testEnv, ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ issuer: origin, userinfo_endpoint: `${origin}/oauth/userinfo`, subject_types_supported: ["public"], claims_supported: expect.arrayContaining(["sub", "email"]) });
  });

  it("answers userinfo with the subject, handle, and email, and 401 without a token", async () => {
    const p = await makePerson("reviewer");
    await env.DB.prepare("INSERT INTO auth_identity (provider, subject, person_id, email, created_at) VALUES ('email', ?, ?, ?, ?)").bind(`${p.handle}@example.test`, p.id, `${p.handle}@example.test`, new Date().toISOString()).run();
    const res = await oauth.request(`${origin}/oauth/userinfo`, { headers: p.headers }, testEnv, ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ sub: p.id, preferred_username: p.handle, email: `${p.handle}@example.test`, profile: `${origin}/@${p.handle}` });
    const anon = await oauth.request(`${origin}/oauth/userinfo`, {}, testEnv, ctx);
    expect(anon.status).toBe(401);
    expect(anon.headers.get("www-authenticate")).toMatch(/resource_metadata/);
  });

  it("gives every tool a security scheme and an open-world hint in tools/list", async () => {
    for (const t of tools as Tool[]) {
      expect(t.securitySchemes, t.name).toEqual([{ type: "oauth2", scopes: [t.scope] }]);
      expect(typeof t.annotations.openWorldHint, t.name).toBe("boolean");
      expect(describeTool(t)._meta).toEqual({ securitySchemes: [{ type: "oauth2", scopes: [t.scope] }] });
    }
    const open = (tools as Tool[]).filter((t) => t.annotations.openWorldHint).map((t) => t.name);
    expect(open).toEqual(["resolve_entity", "credits", "lookup", "import_google_maps_list"]);
    const p = await makePerson("lister");
    const res = await mcp.request("http://x/", { method: "POST", headers: { ...p.headers, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }, { ...env, SESSION_SECRET: "apps-test" }, ctx);
    const listed = ((await res.json()) as { result: { tools: { name: string; _meta: Json }[] } }).result.tools;
    expect(listed.find((t) => t.name === "add_items")!._meta).toEqual({ securitySchemes: [{ type: "oauth2", scopes: ["write:collections"] }] });
  });
});
