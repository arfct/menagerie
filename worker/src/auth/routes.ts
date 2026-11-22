import { Hono, type Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { firstPartyClientFor } from "../oauth/firstparty";
import { secret } from "../db/ids";
import { parseBody } from "../collections/store";
import { collectionIdPath } from "../slug";
import { sign, verify } from "./crypto";
import { consumeLoginToken, createLoginToken, LOGIN_RATE_PER_HOUR, loginTokenUsable, loginEmail, recentLoginRequests, resendMailer, type Mailer } from "./email";
import { changeHandle, findOrCreatePerson } from "./people";
import { authorizeUrl, exchangeCode, providerConfig, type Provider } from "./providers";
import { clearSessionCookie, createSession, deleteSession, readSessionCookie, viewerFromSession, writeSessionCookie } from "./session";

// /api/auth: start and finish sign-in, magic links, logout. These are the
// operations the spec tags `auth`; they redirect rather than return JSON
// because a browser drives them.

export interface AuthDeps {
  fetcher?: typeof fetch;
  mailer?: (env: ApiEnv["Bindings"]) => Mailer | null;
}

const STATE_COOKIE = "auth_state";

/** Only same-origin paths are safe return targets. */
export function safeNext(next: string | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || /[\\\r\n]/.test(next)) return "/";
  return next;
}

/**
 * Where a new account's first sign-in goes: the welcome page, then on to
 * where it was headed (plans/45). Mid-flow, an agent's or an app's consent,
 * the share sheet, the extension's panel, a quick add, or an invite page, the
 * person came to finish something else, and goes straight there.
 */
export function firstLanding(next: string): string {
  if (/^\/(oauth\/|i\/|(share|panel|add|welcome)(\/|\?|$))/.test(next)) return next;
  return `/welcome?next=${encodeURIComponent(next)}`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

/** The magic link's own small page, outside the app: one heading, one line, one button. */
function signInPage(title: string, body: string): string {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title>
<style>:root{--bg:#fafaf9;--fg:#1c1917;--muted:#78716c;--line:#e7e5e4;--card:#fff;--accent:#0f766e;--accent-fg:#fff}@media(prefers-color-scheme:dark){:root{--bg:#0c0a09;--fg:#f5f5f4;--muted:#a8a29e;--line:#292524;--card:#1c1917;--accent:#2dd4bf;--accent-fg:#042f2e}}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}main{max-width:420px;margin:0 auto;padding:48px 16px}.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px}h1{font-size:20px;margin:0 0 8px}.muted{color:var(--muted)}button,a.btn{display:inline-block;padding:9px 14px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--fg);font:inherit;cursor:pointer;text-decoration:none}button.primary{background:var(--accent);color:var(--accent-fg);border-color:transparent}</style>
<body><main><div class="card"><h1>${escapeHtml(title)}</h1>${body}</div></main></body></html>`;
}

export function authRoutes(deps: AuthDeps = {}) {
  const fetcher = deps.fetcher ?? fetch;
  const mailer = deps.mailer ?? ((env: ApiEnv["Bindings"]) => resendMailer(env, fetcher));
  const auth = new Hono<ApiEnv>();

  // No fallback (#226): a missing secret refuses sign-in rather than signing with a known value.
  const secretOf = (env: ApiEnv["Bindings"]) => env.SESSION_SECRET ?? "";

  auth.get("/:provider", validated("authStart"), async (c) => {
    if (!secretOf(c.env)) return c.json({ error: "misconfigured", message: "SESSION_SECRET is not set" }, 503);
    const provider = c.var.validated.params.provider as Provider;
    const cfg = providerConfig(c.env, provider);
    if (!cfg) return c.json({ error: "unavailable", message: `${provider} sign-in is not configured` }, 503);
    const state = secret(16);
    const nonce = secret(16);
    const next = safeNext((c.var.validated.query as { next?: string }).next);
    const payload = JSON.stringify({ state, nonce, next, provider, exp: Date.now() + 10 * 60_000 });
    setCookie(c, STATE_COOKIE, await sign(secretOf(c.env), payload), {
      path: "/api/auth",
      httpOnly: true,
      secure: true,
      // Apple posts the callback cross-site; None is what lets the cookie travel.
      sameSite: "None",
      maxAge: 600,
    });
    return c.redirect(authorizeUrl(c.env, cfg, state, nonce), 302);
  });

  const finish = async (c: Context<ApiEnv>, provider: Provider, code: string | undefined, state: string | undefined) => {
    if (!secretOf(c.env)) return c.json({ error: "misconfigured", message: "SESSION_SECRET is not set" }, 503);
    const raw = getCookie(c, STATE_COOKIE);
    deleteCookie(c, STATE_COOKIE, { path: "/api/auth" });
    const payload = raw ? await verify(secretOf(c.env), raw) : null;
    if (!payload) return c.json({ error: "invalid_state", message: "Sign-in state missing or tampered" }, 400);
    const saved = JSON.parse(payload) as { state: string; nonce: string; next: string; provider: Provider; exp: number };
    if (saved.provider !== provider || saved.state !== state || saved.exp < Date.now() || !code) {
      return c.json({ error: "invalid_state", message: "Sign-in state did not match" }, 400);
    }
    const cfg = providerConfig(c.env, provider);
    if (!cfg) return c.json({ error: "unavailable" }, 503);
    let identity;
    try {
      identity = await exchangeCode(c.env, cfg, code, saved.nonce, fetcher);
    } catch (err) {
      return c.json({ error: "sign_in_failed", message: (err as Error).message }, 400);
    }
    const { person, created } = await findOrCreatePerson(c.env, {
      provider,
      subject: identity.subject,
      email: identity.emailVerified ? identity.email : null,
      name: identity.name,
      avatar: identity.avatar,
    });
    const session = await createSession(c.env.DB, person.id);
    writeSessionCookie(c, session.cookieValue, session.expiresAt);
    return c.redirect(created ? firstLanding(saved.next) : saved.next, 302);
  };

  auth.get("/:provider/callback", validated("authCallback"), async (c) => {
    const { code, state } = c.req.query();
    return finish(c, c.var.validated.params.provider as Provider, code, state);
  });

  auth.post("/:provider/callback", validated("authCallbackPost"), async (c) => {
    const form = await c.req.parseBody();
    return finish(c, c.var.validated.params.provider as Provider, form.code as string | undefined, form.state as string | undefined);
  });

  auth.post("/email", validated("authEmailStart"), async (c) => {
    const { email, next } = c.var.validated.body as { email: string; next?: string };
    const m = mailer(c.env);
    if (!m) return c.json({ error: "unavailable", message: "Email sign-in is not configured" }, 503);
    const addr = email.trim().toLowerCase();
    if ((await recentLoginRequests(c.env, addr)) >= LOGIN_RATE_PER_HOUR) return c.json({ error: "rate_limited" }, 429);
    const token = await createLoginToken(c.env, addr, safeNext(next));
    // The short form, /l/<token>, is served as /api/auth/email/verify (workers/app.ts).
    const link = `${c.env.PUBLIC_ORIGIN}/l/${token}`;
    c.executionCtx.waitUntil(m.send({ to: addr, ...loginEmail(c.env.PUBLIC_ORIGIN, link) }).catch((err) => console.error("magic link send failed", err)));
    return c.body(null, 202);
  });

  // Opening the link shows a page whose button posts; only the post uses
  // the link up, so a mail scanner that follows links spends nothing (#226).
  auth.get("/email/verify", validated("authEmailVerify"), async (c) => {
    const { token } = c.var.validated.query as { token: string };
    c.header("cache-control", "no-store");
    c.header("referrer-policy", "no-referrer");
    c.header("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    if (!(await loginTokenUsable(c.env, token))) return c.html(signInPage("This link has expired or was already used", `<p class="muted">Ask for a new one from the sign-in page.</p><p><a class="btn" href="/login">Sign in</a></p>`), 400);
    return c.html(
      signInPage(
        "Sign in to Menagerie",
        `<p class="muted">Continue to finish signing in. The link works once.</p><form method="post" action="/api/auth/email/verify"><input type="hidden" name="token" value="${escapeHtml(token)}"><button class="primary" type="submit">Continue</button></form>`,
      ),
    );
  });

  auth.post("/email/verify", validated("authEmailVerifyPost"), async (c) => {
    // A post from another site would sign this browser in as someone else's address.
    const origin = c.req.header("origin");
    if (origin && origin !== c.env.PUBLIC_ORIGIN && origin !== new URL(c.req.url).origin) return c.json({ error: "forbidden", message: "Cross-site sign-in" }, 403);
    const form = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
    const token = String((form as Record<string, unknown>).token ?? "");
    const found = token ? await consumeLoginToken(c.env, token) : null;
    if (!found) return c.json({ error: "invalid", message: "This link has expired or was already used" }, 400);
    const { person, created } = await findOrCreatePerson(c.env, { provider: "email", subject: found.email, email: found.email });
    const session = await createSession(c.env.DB, person.id);
    writeSessionCookie(c, session.cookieValue, session.expiresAt);
    return c.redirect(created ? firstLanding(found.next) : found.next, 302);
  });

  // An emailed invite's "continue as this address" (plans/44): the invite's
  // token reached that inbox, so it signs in as the address the way a magic
  // link does, then accepts. Opening the invite page never gets here; the
  // page's button posts.
  auth.post("/invite/:token", validated("authInvite"), async (c) => {
    const { acceptEmailInvite, findEmailInvite } = await import("../sharing/emailInvites");
    const invite = await findEmailInvite(c.env, c.req.param("token"));
    if (!invite) return c.json({ error: "invalid", message: "This invite is no longer valid" }, 404);
    const { person } = await findOrCreatePerson(c.env, { provider: "email", subject: invite.email, email: invite.email });
    await acceptEmailInvite(c.env, person.id, invite);
    const session = await createSession(c.env.DB, person.id);
    writeSessionCookie(c, session.cookieValue, session.expiresAt);
    // The welcome page (plans/45) says where things are, then goes on to what the invite opened.
    const next = invite.kind === "collection" ? collectionIdPath({ id: invite.collection.id, title: parseBody(invite.collection).title }) : "/friends";
    return c.redirect(`/welcome?next=${encodeURIComponent(next)}`, 302);
  });

  // Development only: sign in as a handle. Gated twice, by DEV_LOGIN=1 and a
  // localhost PUBLIC_ORIGIN, so a deployed Worker answers 404 here.
  auth.post("/dev", validated("authDev"), async (c) => {
    const origin = new URL(c.env.PUBLIC_ORIGIN).hostname;
    if (c.env.DEV_LOGIN !== "1" || (origin !== "localhost" && origin !== "127.0.0.1")) return c.json({ error: "not_found" }, 404);
    const { handle, next } = c.var.validated.body as { handle: string; next?: string };
    const { person } = await findOrCreatePerson(c.env, { provider: "email", subject: `dev:${handle}`, email: null, name: handle });
    if (person.handle !== handle) await changeHandle(c.env, person.id, handle);
    const session = await createSession(c.env.DB, person.id);
    writeSessionCookie(c, session.cookieValue, session.expiresAt);
    return c.redirect(safeNext(next), 302);
  });

  auth.post("/session", validated("authSession"), async (c) => {
    const viewer = c.var.viewer;
    if (!viewer || !viewer.tokenId) return c.json({ error: "unauthenticated", message: "A bearer token is required" }, 401);
    const client = firstPartyClientFor(c.env, viewer.clientId);
    if (!client) return c.json({ error: "forbidden", message: "Only the product's own apps may start a session from a token" }, 403);
    // The Safari share page asks for its own extension's token and no other (plans/41, #224).
    const want = (c.var.validated.body as { client?: string } | undefined)?.client;
    if (want && want !== client) return c.json({ error: "forbidden", message: `This token is not from Menagerie's ${want} client` }, 403);
    // A session already in the frame stays when it is the token's person; another person's is not replaced.
    const cookie = readSessionCookie(c);
    const current = cookie ? await viewerFromSession(c.env.DB, cookie) : null;
    if (current && current.personId !== viewer.personId) return c.json({ error: "conflict", message: "Signed in here as someone else" }, 409);
    if (current) return c.body(null, 204);
    const session = await createSession(c.env.DB, viewer.personId);
    writeSessionCookie(c, session.cookieValue, session.expiresAt);
    return c.body(null, 204);
  });

  auth.post("/logout", validated("logout"), async (c) => {
    const cookie = readSessionCookie(c);
    if (cookie) await deleteSession(c.env.DB, cookie);
    clearSessionCookie(c);
    return c.body(null, 204);
  });

  return auth;
}
