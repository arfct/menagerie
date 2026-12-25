import { env } from "cloudflare:test";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import migration from "../migrations/0024_link_token_hashed.sql?raw";
import type { ApiEnv } from "../src/api";
import type { Env } from "../workers/env";
import { linkTokenMatches, readLinkToken, backfillLinkTokens } from "../src/access/linkToken";
import { daily } from "../src/cron/daily";
import { authRoutes } from "../src/auth/routes";
import { createSession } from "../src/auth/session";
import { authenticate } from "../src/auth/viewer";
import { ulid } from "../src/db/ids";
import { HSTS, isWorkersDevHost, withHsts, workersDevResponse } from "../src/hosts";
import { oauthApp } from "../src/oauth/server";
import { call, makePerson } from "./helpers";

// #226, production hardening: the workers.dev host, HSTS, fail closed
// without SESSION_SECRET, a generic 500, link keys stored hashed, and a
// magic link that a GET does not use up.

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const origin = "https://collections.test";
const withSecret = { ...env, SESSION_SECRET: "hardening-test", PUBLIC_ORIGIN: origin } as unknown as typeof env;
const workerEnv = withSecret as unknown as Env;

describe("hosts", () => {
  it("answers 404 on a workers.dev address and adds HSTS on https", async () => {
    expect(isWorkersDevHost("collections.arfct.workers.dev")).toBe(true);
    expect(isWorkersDevHost("menagerie.fyi")).toBe(false);
    expect(workersDevResponse().status).toBe(404);
    const https = withHsts(new Response("ok"), new URL("https://menagerie.fyi/"));
    expect(https.headers.get("strict-transport-security")).toBe(HSTS);
    const redirect = withHsts(Response.redirect("https://menagerie.fyi/x", 301), new URL("https://www.menagerie.fyi/x"));
    expect(redirect.headers.get("strict-transport-security")).toBe(HSTS);
    expect(withHsts(new Response("ok"), new URL("http://localhost:5173/")).headers.get("strict-transport-security")).toBeNull();
  });
});

describe("SESSION_SECRET missing", () => {
  it("the consent route answers 500 and signs nothing", async () => {
    const CLIENT_ID = "https://host.example/client.json";
    const oauth = oauthApp({
      fetcher: async (input) =>
        String(input) === CLIENT_ID ? Response.json({ client_id: CLIENT_ID, client_name: "Host", redirect_uris: ["https://host.example/cb"] }) : new Response("no", { status: 404 }),
    });
    const p = await makePerson("nosecret");
    const s = await createSession(env.DB, p.id);
    const u = new URL(`${origin}/oauth/authorize`);
    const params = { client_id: CLIENT_ID, redirect_uri: "https://host.example/cb", response_type: "code", scope: "read", state: "s", code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", code_challenge_method: "S256", resource: `${origin}/mcp` };
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    const noSecret = { ...env, SESSION_SECRET: undefined, PUBLIC_ORIGIN: origin } as unknown as typeof env;
    const page = await oauth.request(u.toString(), { headers: { cookie: `session=${s.cookieValue}` } }, noSecret, ctx);
    expect(page.status).toBe(500);
    expect(await page.text()).not.toContain("csrf");
    // With the secret, the same request shows the form.
    const ok = await oauth.request(u.toString(), { headers: { cookie: `session=${s.cookieValue}` } }, withSecret, ctx);
    expect(ok.status).toBe(200);
    expect(await ok.text()).toContain('name="csrf"');
  });
});

describe("a 500", () => {
  it("carries an id, not the thrown message", async () => {
    const broken = { ...env, DB: { prepare() { throw new Error("D1 exploded at secret-table-name"); } } as unknown as D1Database } as typeof env;
    const res = await call("GET", "/health", { env: broken });
    expect(res.status).toBe(500);
    expect(res.text).not.toContain("secret-table-name");
    expect(res.json).toMatchObject({ error: "internal" });
    expect(String(res.json.id)).toMatch(/^[0-9A-Z]{26}$/);
  });
});

describe("link keys", () => {
  it("are stored hashed: the clear key is not in link_token, and the link still opens", async () => {
    const owner = await makePerson("linkowner");
    const created = await call("POST", "/collections", { headers: owner.headers, body: { title: "Hashed", visibility: "private" } });
    const id = created.json.id as string;
    const made = await call("POST", `/collections/${id}/link`, { headers: owner.headers, body: { role: "view" }, env: withSecret });
    expect(made.status).toBe(200);
    const key = new URL(made.json.url as string).searchParams.get("key") ?? new URL(made.json.url as string).searchParams.get("token");
    expect(key).toBeTruthy();
    const clear = await env.DB.prepare("SELECT count(*) AS n FROM link_token WHERE token = ? OR token_hash = ? OR sealed = ?").bind(key, key, key).first<{ n: number }>();
    expect(clear?.n).toBe(0);
    // The owner's share sheet still shows the same link.
    const acl = await call("GET", `/collections/${id}/acl`, { headers: owner.headers, env: withSecret });
    expect(acl.json.link).toBe(made.json.url);
    // A reader with the key opens it; a wrong key does not.
    expect((await call("GET", `/collections/${id}?token=${key}`, { env: withSecret })).status).toBe(200);
    expect((await call("GET", `/collections/${id}?token=${key}x`, { env: withSecret })).status).not.toBe(200);
  });

  it("migration 0024 keeps keys stored before it working, and the Worker hashes them", async () => {
    // Rebuild link_token in its 0001 shape with seeded rows, then run 0024 over it.
    await env.DB.batch([
      env.DB.prepare("DROP TABLE link_token"),
      env.DB.prepare("CREATE TABLE link_token (resource_kind TEXT NOT NULL, resource_id TEXT NOT NULL, token TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, PRIMARY KEY (resource_kind, resource_id))"),
      env.DB.prepare("INSERT INTO link_token VALUES ('entity', 'A0', 'legacy-key-aaaaaaaaaaaa', '2026-10-01T00:00:00.000Z')"),
      env.DB.prepare("INSERT INTO link_token VALUES ('entity', 'B0', 'legacy-key-bbbbbbbbbbbb', '2026-10-02T00:00:00.000Z')"),
      env.DB.prepare("INSERT INTO link_token VALUES ('entity', 'C0', 'legacy-key-cccccccccccc', '2026-10-03T00:00:00.000Z')"),
    ]);
    const stmts = migration.replace(/--.*$/gm, "").split(";").map((x) => x.trim()).filter(Boolean);
    await env.DB.batch(stmts.map((s) => env.DB.prepare(s)));
    const after = await env.DB.prepare("SELECT resource_id, token, token_hash, created_at FROM link_token ORDER BY resource_id").all();
    expect(after.results).toEqual([
      { resource_id: "A0", token: "legacy-key-aaaaaaaaaaaa", token_hash: null, created_at: "2026-10-01T00:00:00.000Z" },
      { resource_id: "B0", token: "legacy-key-bbbbbbbbbbbb", token_hash: null, created_at: "2026-10-02T00:00:00.000Z" },
      { resource_id: "C0", token: "legacy-key-cccccccccccc", token_hash: null, created_at: "2026-10-03T00:00:00.000Z" },
    ]);
    // A reader's check: the old key opens, and the row is rewritten.
    expect(await linkTokenMatches(workerEnv, "entity", "A0", "legacy-key-aaaaaaaaaaaa")).toBe(true);
    expect(await linkTokenMatches(workerEnv, "entity", "A0", "wrong")).toBe(false);
    // The owner's share sheet: the same key comes back, and the row is rewritten.
    expect(await readLinkToken(workerEnv, "entity", "B0")).toBe("legacy-key-bbbbbbbbbbbb");
    // The backfill does the rest.
    expect(await backfillLinkTokens(workerEnv)).toEqual({ processed: 1, remaining: 0 });
    const clear = await env.DB.prepare("SELECT count(*) AS n FROM link_token WHERE token IS NOT NULL").first<{ n: number }>();
    expect(clear?.n).toBe(0);
    for (const [id, key] of [["A0", "legacy-key-aaaaaaaaaaaa"], ["B0", "legacy-key-bbbbbbbbbbbb"], ["C0", "legacy-key-cccccccccccc"]] as const) {
      expect(await linkTokenMatches(workerEnv, "entity", id, key)).toBe(true);
      expect(await readLinkToken(workerEnv, "entity", id)).toBe(key);
    }
  });
});

describe("the daily cron and link keys", () => {
  it("hashes keys still in clear, and without the secret leaves them working", async () => {
    await env.DB.prepare("INSERT INTO link_token (resource_kind, resource_id, token, created_at) VALUES ('entity', 'CRON0', 'legacy-key-cron00000000', '2026-10-01T00:00:00.000Z')").run();
    const clear = async () => (await env.DB.prepare("SELECT token FROM link_token WHERE resource_id = 'CRON0'").first<{ token: string | null }>())!.token;
    expect((await daily({ ...workerEnv, SESSION_SECRET: undefined } as unknown as Env)).linkKeys).toBeNull();
    expect(await clear()).toBe("legacy-key-cron00000000");
    expect((await daily(workerEnv)).linkKeys).toEqual({ processed: 1, remaining: 0 });
    expect(await clear()).toBeNull();
    expect(await linkTokenMatches(workerEnv, "entity", "CRON0", "legacy-key-cron00000000")).toBe(true);
  });
});

describe("magic link", () => {
  function app(sent: { to: string; text: string }[]) {
    const a = new Hono<ApiEnv>().basePath("/api");
    a.use("*", authenticate);
    a.route("/auth", authRoutes({ mailer: () => ({ async send(m) { sent.push(m); } }) }));
    return a;
  }

  it("a GET of the link uses nothing up; the page's post signs in", async () => {
    const sent: { to: string; text: string }[] = [];
    const a = app(sent);
    const email = `scan-${ulid().slice(-6).toLowerCase()}@example.com`;
    await a.request("http://x/api/auth/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, next: "/c/abc" }) }, withSecret, ctx);
    const token = new URL(/https:\/\/\S+/.exec(sent[0]!.text)![0]).pathname.split("/")[2]!;
    // A scanner opens it twice.
    for (let i = 0; i < 2; i++) {
      const page = await a.request(`http://x/api/auth/email/verify?token=${token}`, {}, withSecret, ctx);
      expect(page.status).toBe(200);
      expect(page.headers.getSetCookie()).toEqual([]);
      expect(await page.text()).toContain('method="post"');
    }
    const row = await env.DB.prepare("SELECT used_at FROM login_token WHERE email = ?").bind(email).first<{ used_at: string | null }>();
    expect(row?.used_at).toBeNull();
    // A post from another site is refused and spends nothing.
    const forged = await a.request("http://x/api/auth/email/verify", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: "https://evil.example" }, body: `token=${token}` }, withSecret, ctx);
    expect(forged.status).toBe(403);
    const signIn = await a.request("http://x/api/auth/email/verify", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin }, body: `token=${token}` }, withSecret, ctx);
    expect(signIn.status).toBe(302);
    expect(signIn.headers.getSetCookie().join(";")).toMatch(/session=/);
    // Used once, the page says so.
    expect((await a.request(`http://x/api/auth/email/verify?token=${token}`, {}, withSecret, ctx)).status).toBe(400);
  });
});
