import { env } from "cloudflare:test";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { ApiEnv } from "../src/api";
import { authRoutes, firstLanding } from "../src/auth/routes";
import { sign, verify, verifyJwt } from "../src/auth/crypto";
import { createSession } from "../src/auth/session";
import { authenticate } from "../src/auth/viewer";
import { changeHandle, findOrCreatePerson, suggestHandle } from "../src/auth/people";
import { me } from "../src/me/routes";
import { isLoginFormPost, loginFormPost } from "../src/auth/loginForm";
import { base64url, nowIso, ulid } from "../src/db/ids";
import { call, makePerson, type Json } from "./helpers";

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const withSecret = { ...env, SESSION_SECRET: "test-secret", PUBLIC_ORIGIN: "https://collections.test" };

function cookieHeader(setCookie: string[]): string {
  return setCookie.map((c) => c.split(";")[0]!).join("; ");
}

describe("sessions and /me", () => {
  it("a session cookie identifies the person with every scope", async () => {
    const p = await makePerson("sess");
    const s = await createSession(env.DB, p.id);
    const res = await call("GET", "/me", { headers: { cookie: `session=${s.cookieValue}` } });
    expect(res.status).toBe(200);
    expect(res.json.handle).toBe(p.handle);
    expect((await call("GET", "/me", { headers: { cookie: "session=nope" } })).status).toBe(401);
  });

  it("updates profile and handle, keeping the old handle as a redirect", async () => {
    const p = await makePerson("old");
    const q = await makePerson("taken");
    const newHandle = `renamed-${ulid().slice(-5).toLowerCase()}`;
    const ok = await call("PATCH", "/me", { headers: p.headers, body: { handle: newHandle, bio: "hi" } });
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ handle: newHandle, bio: "hi" });
    expect((await call("PATCH", "/me", { headers: p.headers, body: { handle: q.handle } })).status).toBe(409);
    expect((await call("PATCH", "/me", { headers: p.headers, body: { handle: "Bad Handle" } })).status).toBe(400);
    expect((await call("PATCH", "/me", { headers: p.headers, body: { handle: "api" } })).status).toBe(400);
    const redirect = await env.DB.prepare("SELECT person_id FROM handle_redirect WHERE old_handle = ?").bind(p.handle).first<{ person_id: string }>();
    expect(redirect?.person_id).toBe(p.id);
    // Taking the old handle back removes the redirect and writes one for the interim handle.
    expect(await changeHandle(env, p.id, p.handle)).toBe("ok");
    expect(await env.DB.prepare("SELECT 1 AS x FROM handle_redirect WHERE old_handle = ?").bind(newHandle).first()).not.toBeNull();
  });

  it("manages personal tokens from a session only", async () => {
    const p = await makePerson("tok");
    const s = await createSession(env.DB, p.id);
    const cookie = { cookie: `session=${s.cookieValue}` };
    expect((await call("POST", "/me/tokens", { headers: p.headers, body: { name: "x", scopes: ["read"] } })).status).toBe(403);
    const created = await call("POST", "/me/tokens", { headers: cookie, body: { name: "agent", scopes: ["read", "write:collections"] } });
    expect(created.status).toBe(201);
    const secret = created.json.secret as string;
    expect(secret).toMatch(/^mfyi_/);
    const asToken = await call("GET", "/me", { headers: { authorization: `Bearer ${secret}` } });
    expect(asToken.status).toBe(200);
    const list = await call("GET", "/me/tokens", { headers: cookie });
    expect((list.json.items as Json[]).some((t) => t.id === created.json.id && !("secret" in t))).toBe(true);
    expect((await call("DELETE", `/me/tokens/${created.json.id}`, { headers: cookie })).status).toBe(204);
    expect((await call("GET", "/me", { headers: { authorization: `Bearer ${secret}` } })).status).toBe(401);
  });

  it("logout deletes the session", async () => {
    const p = await makePerson("bye");
    const s = await createSession(env.DB, p.id);
    const cookie = { cookie: `session=${s.cookieValue}` };
    expect((await call("POST", "/auth/logout", { headers: cookie })).status).toBe(204);
    expect((await call("GET", "/me", { headers: cookie })).status).toBe(401);
  });
});

describe("people", () => {
  it("suggests valid handles", () => {
    expect(suggestHandle("Ada Lovelace")).toBe("ada-lovelace");
    expect(suggestHandle("ada@example.com")).toBe("ada");
    expect(suggestHandle("Zoë")).toBe("zoe");
    expect(suggestHandle("a")).toMatch(/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/);
    expect(suggestHandle("api")).toBe("api-1");
  });

  it("creates one person per identity and claims pending grants", async () => {
    const inviter = await makePerson("inviter");
    const email = `new-${ulid().slice(-6).toLowerCase()}@example.com`;
    const resId = ulid();
    await env.DB.prepare("INSERT INTO pending_grant (id, email, resource_kind, resource_id, role, invited_by, created_at) VALUES (?, ?, 'entity', ?, 'edit', ?, ?)")
      .bind(ulid(), email, resId, inviter.id, nowIso())
      .run();
    const first = await findOrCreatePerson(env, { provider: "google", subject: `g-${email}`, email, name: "New Person" });
    const again = await findOrCreatePerson(env, { provider: "google", subject: `g-${email}`, email, name: "New Person" });
    expect(first.created).toBe(true);
    expect(again.created).toBe(false);
    expect(again.person.id).toBe(first.person.id);
    const grant = await env.DB.prepare("SELECT role FROM access_grant WHERE resource_id = ? AND principal_id = ?").bind(resId, first.person.id).first<{ role: string }>();
    expect(grant?.role).toBe("edit");
    // Same verified email through another provider is the same person (plans/03).
    const viaEmail = await findOrCreatePerson(env, { provider: "email", subject: email, email });
    expect(viaEmail).toMatchObject({ person: { id: first.person.id }, created: false });
  });

  it("never joins accounts by an Apple relay address, or by an address two people share", async () => {
    const relay = `r${ulid().slice(-8).toLowerCase()}@privaterelay.appleid.com`;
    const apple = await findOrCreatePerson(env, { provider: "apple", subject: `a-${relay}`, email: relay });
    const typed = await findOrCreatePerson(env, { provider: "email", subject: relay, email: relay });
    expect(typed.person.id).not.toBe(apple.person.id);

    const shared = `shared-${ulid().slice(-6).toLowerCase()}@example.com`;
    const one = await makePerson("one");
    const two = await makePerson("two");
    const now = nowIso();
    await env.DB.batch([one.id, two.id].map((id, i) => env.DB.prepare("INSERT INTO auth_identity (provider, subject, person_id, email, created_at) VALUES ('google', ?, ?, ?, ?)").bind(`g-${i}-${shared}`, id, shared, now)));
    const third = await findOrCreatePerson(env, { provider: "email", subject: shared, email: shared });
    expect([one.id, two.id]).not.toContain(third.person.id);
  });

  it("an Apple sign-in with a real address joins the account that has it", async () => {
    const email = `apple-${ulid().slice(-6).toLowerCase()}@example.com`;
    const google = await findOrCreatePerson(env, { provider: "google", subject: `g-${email}`, email });
    const apple = await findOrCreatePerson(env, { provider: "apple", subject: `a-${email}`, email: email.toUpperCase() });
    expect(apple.person.id).toBe(google.person.id);
  });
});

describe("magic link", () => {
  function app(sent: { to: string; text: string }[]) {
    const a = new Hono<ApiEnv>().basePath("/api");
    a.use("*", authenticate);
    a.route("/auth", authRoutes({ mailer: () => ({ async send(m) { sent.push(m); } }) }));
    a.route("/me", me);
    return a;
  }

  // The link's page posts the token; the post is what signs in (#226).
  const useLink = (a: ReturnType<typeof app>, token: string) =>
    a.request("http://x/api/auth/email/verify", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: `token=${encodeURIComponent(token)}` }, withSecret, ctx);
<<<<<<< HEAD
=======
  it("sends the link from a plain form post, without JavaScript (plans/23)", async () => {
    const sent: { to: string; text: string }[] = [];
    const a = app(sent);
    const apiFetch = async (r: Request) => a.fetch(r, withSecret, ctx);
    const email = `form-${ulid().slice(-6).toLowerCase()}@example.com`;
    const post = (fields: Record<string, string>, headers: Record<string, string> = {}) =>
      new Request("https://collections.test/login?next=%2Fc%2Fabc", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams(fields).toString() });
    const req = post({ intent: "email", email, next: "/c/abc" });
    expect(isLoginFormPost(req, "/login")).toBe(true);
    expect(isLoginFormPost(new Request("https://collections.test/login", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }), "/login")).toBe(false);
    const res = await loginFormPost(req, withSecret.PUBLIC_ORIGIN, apiFetch);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/login?next=%2Fc%2Fabc&sent=1");
    expect(sent.map((m) => m.to)).toEqual([email]);
    // A form on another site cannot post here.
    const foreign = await loginFormPost(post({ intent: "email", email }, { origin: "https://evil.example" }), withSecret.PUBLIC_ORIGIN, apiFetch);
    expect(foreign.status).toBe(403);
    expect(sent).toHaveLength(1);
    // A bad address comes back as a line on the page, and next stays a same-site path.
    const bad = await loginFormPost(post({ intent: "email", email: "not an address", next: "//evil.example" }), withSecret.PUBLIC_ORIGIN, apiFetch);
    expect(bad.status).toBe(303);
    expect(new URL(bad.headers.get("location")!, "https://x").searchParams.get("error")).toMatch(/email address/);
    expect(new URL(bad.headers.get("location")!, "https://x").searchParams.get("next")).toBeNull();
  });
>>>>>>> origin/main

  it("sends a single-use link that signs the person in", async () => {
    const sent: { to: string; text: string }[] = [];
    const a = app(sent);
    const email = `magic-${ulid().slice(-6).toLowerCase()}@example.com`;
    const start = await a.request("http://x/api/auth/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, next: "/c/abc" }) }, withSecret, ctx);
    expect(start.status).toBe(202);
    expect(sent).toHaveLength(1);
    const link = /https:\/\/\S+/.exec(sent[0]!.text)![0];
    expect(link).toMatch(/^https:\/\/collections\.test\/l\/[A-Za-z0-9_-]{22}$/);
    const token = new URL(link).pathname.split("/")[2]!;
    const verifyRes = await useLink(a, token);
    expect(verifyRes.status).toBe(302);
    // A new account sees the welcome page first (plans/45).
    expect(verifyRes.headers.get("location")).toBe("/welcome?next=%2Fc%2Fabc");
    const cookie = cookieHeader(verifyRes.headers.getSetCookie());
    expect(cookie).toMatch(/^session=/);
    const meRes = await a.request("http://x/api/me", { headers: { cookie } }, withSecret, ctx);
    expect(meRes.status).toBe(200);
    // Second use fails.
    expect((await useLink(a, token)).status).toBe(400);
    // Signing in again goes straight where it was headed.
    await a.request("http://x/api/auth/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, next: "/c/abc" }) }, withSecret, ctx);
    const again = new URL(/https:\/\/\S+/.exec(sent[1]!.text)![0]).pathname.split("/")[2]!;
    expect((await useLink(a, again)).headers.get("location")).toBe("/c/abc");
  });

  it("a first sign-in mid-flow skips the welcome page", () => {
    expect(firstLanding("/collections")).toBe("/welcome?next=%2Fcollections");
    for (const next of ["/oauth/authorize?client_id=x", "/share?url=x", "/panel", "/add?url=x", "/i/abc", "/welcome?next=%2F"]) expect(firstLanding(next)).toBe(next);
    expect(firstLanding("/shared-thing")).toBe("/welcome?next=%2Fshared-thing");
  });

  it("rate limits requests per address and rejects unsafe next paths", async () => {
    const sent: { to: string; text: string }[] = [];
    const a = app(sent);
    const email = `limit-${ulid().slice(-6).toLowerCase()}@example.com`;
    for (let i = 0; i < 5; i++) {
      const r = await a.request("http://x/api/auth/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, next: "//evil.example" }) }, withSecret, ctx);
      expect(r.status).toBe(202);
    }
    const sixth = await a.request("http://x/api/auth/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) }, withSecret, ctx);
    expect(sixth.status).toBe(429);
    const next = await env.DB.prepare("SELECT next FROM login_token WHERE email = ? LIMIT 1").bind(email).first<{ next: string }>();
    expect(next?.next).toBe("/");
  });

  it("answers 503 when no mailer is configured", async () => {
    const res = await call("POST", "/auth/email", { body: { email: "x@example.com" } });
    expect(res.status).toBe(503);
  });
});

describe("OpenID Connect sign-in", () => {
  async function rsaJwks() {
    const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
    const pub = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey & { kid?: string };
    pub.kid = "k1";
    return { pair, jwks: [{ ...pub, kid: "k1", alg: "RS256" }] };
  }
  async function idToken(pair: CryptoKeyPair, claims: Record<string, unknown>) {
    const enc = new TextEncoder();
    const h = base64url(enc.encode(JSON.stringify({ alg: "RS256", kid: "k1", typ: "JWT" })));
    const c = base64url(enc.encode(JSON.stringify(claims)));
    const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, enc.encode(`${h}.${c}`));
    return `${h}.${c}.${base64url(new Uint8Array(sig))}`;
  }

  it("verifies RS256 tokens and rejects bad issuer, audience, expiry, and signature", async () => {
    const { pair, jwks } = await rsaJwks();
    const now = Math.floor(Date.now() / 1000);
    const good = await idToken(pair, { iss: "https://accounts.google.com", aud: "client", sub: "123", exp: now + 60 });
    expect((await verifyJwt(good, jwks, { issuer: ["https://accounts.google.com"], audience: "client" }))?.sub).toBe("123");
    expect(await verifyJwt(good, jwks, { issuer: "https://other", audience: "client" })).toBeNull();
    expect(await verifyJwt(good, jwks, { issuer: "https://accounts.google.com", audience: "someone-else" })).toBeNull();
    const expired = await idToken(pair, { iss: "https://accounts.google.com", aud: "client", sub: "123", exp: now - 120 });
    expect(await verifyJwt(expired, jwks, { issuer: "https://accounts.google.com", audience: "client" })).toBeNull();
    const other = await rsaJwks();
    expect(await verifyJwt(good, other.jwks, { issuer: "https://accounts.google.com", audience: "client" })).toBeNull();
    expect(await verifyJwt(good.slice(0, -3) + "AAA", jwks, { issuer: "https://accounts.google.com", audience: "client" })).toBeNull();
  });

  it("completes the Google flow against a mocked provider", async () => {
    const { pair, jwks } = await rsaJwks();
    const googleEnv = { ...withSecret, GOOGLE_CLIENT_ID: "client", GOOGLE_CLIENT_SECRET: "shh" };
    let capturedNonce = "";
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url === "https://oauth2.googleapis.com/token") {
        const body = new URLSearchParams(String(init?.body));
        expect(body.get("client_secret")).toBe("shh");
        expect(body.get("redirect_uri")).toBe("https://collections.test/api/auth/google/callback");
        const now = Math.floor(Date.now() / 1000);
        const sub = `sub-${ulid().slice(-6)}`;
        const token = await idToken(pair, { iss: "https://accounts.google.com", aud: "client", sub, exp: now + 300, nonce: capturedNonce, email: `${sub}@example.com`, email_verified: true, name: "Goo Gle", picture: "https://img.example/p.png" });
        return new Response(JSON.stringify({ id_token: token }), { headers: { "content-type": "application/json" } });
      }
      if (url === "https://www.googleapis.com/oauth2/v3/certs") return new Response(JSON.stringify({ keys: jwks }), { headers: { "content-type": "application/json" } });
      return new Response("nope", { status: 500 });
    };
    const a = new Hono<ApiEnv>().basePath("/api");
    a.use("*", authenticate);
    a.route("/auth", authRoutes({ fetcher }));
    a.route("/me", me);

    const start = await a.request("http://x/api/auth/google?next=/after", {}, googleEnv, ctx);
    expect(start.status).toBe(302);
    const redirect = new URL(start.headers.get("location")!);
    expect(redirect.origin + redirect.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    const state = redirect.searchParams.get("state")!;
    capturedNonce = redirect.searchParams.get("nonce")!;
    const stateCookie = cookieHeader(start.headers.getSetCookie());
    expect(stateCookie).toMatch(/^auth_state=/);

    // Wrong state is refused.
    const bad = await a.request(`http://x/api/auth/google/callback?code=abc&state=wrong`, { headers: { cookie: stateCookie } }, googleEnv, ctx);
    expect(bad.status).toBe(400);

    const cb = await a.request(`http://x/api/auth/google/callback?code=abc&state=${state}`, { headers: { cookie: stateCookie } }, googleEnv, ctx);
    expect(cb.status).toBe(302);
    // A new account: the welcome page, then on to /after (plans/45).
    expect(cb.headers.get("location")).toBe("/welcome?next=%2Fafter");
    const session = cookieHeader(cb.headers.getSetCookie().filter((c) => c.startsWith("session=")));
    const meRes = await a.request("http://x/api/me", { headers: { cookie: session } }, googleEnv, ctx);
    expect(meRes.status).toBe(200);
    expect((await meRes.json<Json>()).display_name).toBe("Goo Gle");
  });

  it("answers 503 for a provider without credentials", async () => {
    const res = await call("GET", "/auth/apple");
    expect(res.status).toBe(503);
  });

  it("signs and verifies state cookies", async () => {
    const t = await sign("k", '{"a":1}');
    expect(await verify("k", t)).toBe('{"a":1}');
    expect(await verify("other", t)).toBeNull();
    expect(await verify("k", t.slice(0, -2) + "zz")).toBeNull();
  });
});
