import { Hono, type Context } from "hono";
import type { Env } from "../../workers/env";
import { sign, verify, pkceChallenge } from "../auth/crypto";
import { getPerson } from "../auth/people";
import { sessionSecret } from "../auth/secret";
import { authenticate, type Scope } from "../auth/viewer";
import { nowIso, secret, sha256Hex } from "../db/ids";
import { loadClient, redirectAllowed, registerClient, type ClientRow } from "./clients";
import { APP_IDS, firstPartyMetadata, isFirstPartyClient } from "./firstparty";

// The OAuth 2.1 authorization server MCP hosts use (plans/06, Connecting;
// MCP 2026-07-28 authorization). Authorization code with PKCE S256 only,
// a resource indicator (RFC 8707) required, RFC 8414 and RFC 9728 metadata,
// RFC 7591 registration for hosts without a Client ID Metadata Document,
// RFC 7009 revocation. Access tokens are opaque and live in oauth_token,
// so roleFor and the activity log see an agent exactly as any client.

export const SCOPES: { name: Scope; line: string }[] = [
  { name: "read", line: "see what you can see" },
  { name: "write:collections", line: "create and change your lists, notes, statuses, rankings" },
  { name: "write:social", line: "follow, friend, group, comment, react" },
  { name: "share", line: "change who can see a list. Each such call asks again before it runs" },
];
const SCOPE_NAMES = SCOPES.map((s) => s.name);

/**
 * What a client gets asked for when it names no scope of ours: reading, and
 * changing the person's own lists. Following, friends, comments, and sharing
 * stay out unless the client asks; MCP clients read this from the 401's
 * challenge before falling back to every scope the metadata lists.
 */
export const DEFAULT_SCOPE = "read write:collections";

/** The 401 challenge for a missing bearer: where the metadata is, and the scope to ask for. */
export const bearerChallenge = (origin: string) => `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource", scope="${DEFAULT_SCOPE}"`;

export const ACCESS_TOKEN_HOURS = 24;
export const REFRESH_TOKEN_DAYS = 90;
export const CODE_MINUTES = 10;

export interface OAuthDeps {
  fetcher?: typeof fetch;
}

const html = (title: string, body: string) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escape(title)}</title>
<style>:root{--bg:#fafaf9;--fg:#1c1917;--muted:#78716c;--line:#e7e5e4;--card:#fff;--accent:#0f766e;--accent-fg:#fff}@media(prefers-color-scheme:dark){:root{--bg:#0c0a09;--fg:#f5f5f4;--muted:#a8a29e;--line:#292524;--card:#1c1917;--accent:#2dd4bf;--accent-fg:#042f2e}}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}main{max-width:480px;margin:0 auto;padding:32px 16px}.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px}h1{font-size:20px;margin:0 0 8px}.muted{color:var(--muted)}ul{padding-left:0;list-style:none;margin:16px 0}li{display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-top:1px solid var(--line)}code{font:13px ui-monospace,Menlo,monospace}.row{display:flex;gap:8px;margin-top:16px}button,a.btn{display:inline-block;padding:9px 14px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--fg);font:inherit;cursor:pointer;text-decoration:none}button.primary{background:var(--accent);color:var(--accent-fg);border-color:transparent}</style>
<body><main>${body}</main></body></html>`;

function escape(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function oauthError(c: Context<{ Bindings: Env }>, status: number, error: string, description: string) {
  return c.json({ error, error_description: description }, status as 400);
}

function redirectWithError(redirectUri: string, error: string, description: string, state?: string): Response {
  const u = new URL(redirectUri);
  u.searchParams.set("error", error);
  u.searchParams.set("error_description", description);
  if (state) u.searchParams.set("state", state);
  return Response.redirect(u.toString(), 302);
}

/** A token or revoke request's fields: a form, as OAuth sends them, or JSON, which some clients send instead. */
async function readForm(c: Context<{ Bindings: Env }>): Promise<Record<string, unknown>> {
  if ((c.req.header("content-type") ?? "").includes("application/json")) {
    const body = await c.req.json().catch(() => null);
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  }
  return c.req.parseBody();
}

/**
 * The client a token request names: in the body, or in an HTTP Basic header,
 * which RFC 6749 (2.3.1) says a token endpoint must accept. Google's custom
 * apps send Basic. Clients here are public, so any secret is ignored; a body
 * and a header that disagree name no one.
 */
export function clientIdOf(form: Record<string, unknown>, authorization: string | undefined): string | null {
  const inBody = form.client_id ? String(form.client_id) : "";
  let inHeader = "";
  const m = /^Basic\s+(.+)$/i.exec(authorization ?? "");
  if (m) {
    try {
      const decoded = atob(m[1]!.trim());
      const colon = decoded.indexOf(":");
      inHeader = decodeURIComponent((colon < 0 ? decoded : decoded.slice(0, colon)).replace(/\+/g, " "));
    } catch {
      return null;
    }
  }
  if (inBody && inHeader && inBody !== inHeader) return null;
  return inBody || inHeader || null;
}

export function parseScopes(scope: string | undefined): Scope[] | null {
  const wanted = (scope ?? "read").split(/[\s+]+/).filter(Boolean);
  if (wanted.some((s) => !SCOPE_NAMES.includes(s as Scope))) return null;
  const set = new Set<Scope>(wanted as Scope[]);
  set.add("read");
  return SCOPE_NAMES.filter((s) => set.has(s));
}

/**
 * The scopes to ask consent for (plans/14, Muse): a generic OAuth client may
 * send none, or names from another vocabulary such as openid or email. Those
 * are dropped rather than refused; with nothing left, the client's registered
 * scope applies, and failing that, DEFAULT_SCOPE. The person still sees and
 * approves exactly what is granted.
 */
export function scopesForConsent(requested: string | undefined, registered: string | undefined): Scope[] {
  const known = (requested ?? "").split(/[\s+]+/).filter((s): s is Scope => SCOPE_NAMES.includes(s as Scope));
  const base = known.length ? known : (registered?.trim() || DEFAULT_SCOPE).split(/[\s+]+/).filter((s): s is Scope => SCOPE_NAMES.includes(s as Scope));
  const set = new Set<Scope>(base);
  set.add("read");
  return SCOPE_NAMES.filter((s) => set.has(s));
}

export function oauthApp(deps: OAuthDeps = {}) {
  const fetcher = deps.fetcher ?? fetch;
  const app = new Hono<{ Bindings: Env }>();
  app.use("*", authenticate);

  const issuer = (env: Env) => env.PUBLIC_ORIGIN;

  app.get("/.well-known/oauth-authorization-server", (c) => {
    const iss = issuer(c.env);
    c.header("access-control-allow-origin", "*");
    return c.json({
      issuer: iss,
      authorization_endpoint: `${iss}/oauth/authorize`,
      token_endpoint: `${iss}/oauth/token`,
      registration_endpoint: `${iss}/oauth/register`,
      revocation_endpoint: `${iss}/oauth/revoke`,
      scopes_supported: SCOPE_NAMES,
      response_types_supported: ["code"],
      response_modes_supported: ["query"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      token_endpoint_auth_methods_supported: ["none"],
      revocation_endpoint_auth_methods_supported: ["none"],
      code_challenge_methods_supported: ["S256"],
      client_id_metadata_document_supported: true,
      resource_indicators_supported: true,
      service_documentation: "https://github.com/arfct/menagerie",
    });
  });

  // RFC 9728 also puts a resource's metadata at the well-known path plus the
  // resource's own path; clients that skip the 401's pointer look there.
  app.get("/.well-known/oauth-protected-resource/mcp", (c) => protectedResource(c));
  app.get("/.well-known/oauth-protected-resource", (c) => protectedResource(c));
  function protectedResource(c: Context<{ Bindings: Env }>) {
    const iss = issuer(c.env);
    c.header("access-control-allow-origin", "*");
    return c.json({
      resource: `${iss}/mcp`,
      authorization_servers: [iss],
      // MCP clients ask for every scope listed here when the 401 names none,
      // so it lists the default; the server's own metadata lists them all.
      scopes_supported: DEFAULT_SCOPE.split(" "),
      bearer_methods_supported: ["header"],
      resource_name: "Menagerie",
      resource_documentation: "https://github.com/arfct/menagerie",
    });
  }

  interface AuthorizeParams {
    client_id: string;
    redirect_uri: string;
    response_type: string;
    scope?: string;
    state?: string;
    code_challenge: string;
    code_challenge_method: string;
    resource?: string;
  }

  async function validateAuthorize(c: Context<{ Bindings: Env }>, p: Partial<AuthorizeParams>): Promise<{ client: ClientRow; scopes: Scope[]; params: AuthorizeParams } | Response> {
    if (!p.client_id) return oauthError(c, 400, "invalid_request", "client_id is required");
    let client: ClientRow | null;
    try {
      client = await loadClient(c.env, p.client_id, fetcher);
    } catch (err) {
      return oauthError(c, 400, "invalid_client", `Could not load client metadata: ${(err as Error).message}`);
    }
    if (!client || client.id === "personal") return oauthError(c, 400, "invalid_client", "Unknown client");
    const uris = JSON.parse(client.redirect_uris) as string[];
    if (!p.redirect_uri || !redirectAllowed(uris, p.redirect_uri)) return oauthError(c, 400, "invalid_request", "redirect_uri is not registered for this client");
    // From here errors go back to the client.
    if (p.response_type !== "code") return redirectWithError(p.redirect_uri, "unsupported_response_type", "Only code is supported", p.state);
    if (!p.code_challenge || p.code_challenge_method !== "S256") return redirectWithError(p.redirect_uri, "invalid_request", "PKCE with S256 is required", p.state);
    // MCP hosts send the resource indicator (RFC 8707); a generic OAuth
    // client such as Muse's custom connector does not, and there is only one
    // resource, so an absent one means it.
    const resource = p.resource ?? `${issuer(c.env)}/mcp`;
    if (resource !== `${issuer(c.env)}/mcp` && resource !== `${issuer(c.env)}/mcp/`) return redirectWithError(p.redirect_uri, "invalid_target", `Unknown resource; use ${issuer(c.env)}/mcp`, p.state);
    let registered: string | undefined;
    try {
      registered = (JSON.parse(client.metadata ?? "{}") as { scope?: string }).scope;
    } catch {
      registered = undefined;
    }
    const scopes = scopesForConsent(p.scope, registered);
    return { client, scopes, params: { ...p, resource } as AuthorizeParams };
  }

  app.get("/oauth/authorize", async (c) => {
    const p = c.req.query() as Partial<AuthorizeParams>;
    const v = await validateAuthorize(c, p);
    if (v instanceof Response) return v;
    const viewer = c.var.viewer;
    if (!viewer || viewer.clientId !== "session") {
      const back = new URL(c.req.url);
      return c.redirect(`/login?next=${encodeURIComponent(back.pathname + back.search)}`, 302);
    }
    // Fail closed (#226): no consent form is signed without the secret.
    if (!c.env.SESSION_SECRET) return oauthError(c, 500, "server_error", "The server is not configured to sign in agents");
    const person = await getPerson(c.env, viewer.personId);
    const csrf = await sign(sessionSecret(c.env), JSON.stringify({ p: viewer.personId, c: v.client.id, r: v.params.redirect_uri, s: v.scopes, st: v.params.state ?? "", cc: v.params.code_challenge, res: v.params.resource, exp: Date.now() + 10 * 60_000 }));
    const clientLine = `${escape(v.client.name)}${v.client.origin ? ` <span class="muted">(${escape(v.client.origin)})</span>` : ""}`;
    return c.html(
      html(
        "Connect to Menagerie",
        `<div class="card"><h1>Connect ${clientLine}</h1>
<p class="muted">Signed in as <strong>${escape(person?.display_name ?? "")}</strong> (@${escape(person?.handle ?? "")}). This client will act as you, within these scopes. Everything it changes is labeled with its name, and you can revoke it in Settings.</p>
<ul>${v.scopes.map((s) => `<li><code>${s}</code><span>${escape(SCOPES.find((x) => x.name === s)!.line)}</span></li>`).join("")}</ul>
<form method="post" action="/oauth/authorize"><input type="hidden" name="csrf" value="${escape(csrf)}">
<div class="row"><button class="primary" name="decision" value="allow" type="submit">Allow</button><button name="decision" value="deny" type="submit">Cancel</button></div></form></div>`,
      ),
    );
  });

  app.post("/oauth/authorize", async (c) => {
    const form = await c.req.parseBody();
    const viewer = c.var.viewer;
    if (!viewer || viewer.clientId !== "session") return oauthError(c, 401, "access_denied", "Sign in first");
    if (!c.env.SESSION_SECRET) return oauthError(c, 500, "server_error", "The server is not configured to sign in agents");
    const payload = await verify(sessionSecret(c.env), String(form.csrf ?? ""));
    if (!payload) return oauthError(c, 400, "invalid_request", "The consent form expired; start again from the client");
    const saved = JSON.parse(payload) as { p: string; c: string; r: string; s: Scope[]; st: string; cc: string; res: string; exp: number };
    if (saved.p !== viewer.personId || saved.exp < Date.now()) return oauthError(c, 400, "invalid_request", "The consent form expired; start again from the client");
    if (form.decision !== "allow") return redirectWithError(saved.r, "access_denied", "The person declined", saved.st || undefined);
    const code = secret(32);
    const now = Date.now();
    await c.env.DB.prepare("INSERT INTO oauth_code (id, client_id, person_id, scopes, redirect_uri, code_challenge, resource, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(await sha256Hex(code), saved.c, saved.p, saved.s.join(" "), saved.r, saved.cc, saved.res, new Date(now).toISOString(), new Date(now + CODE_MINUTES * 60_000).toISOString())
      .run();
    const u = new URL(saved.r);
    u.searchParams.set("code", code);
    if (saved.st) u.searchParams.set("state", saved.st);
    return c.redirect(u.toString(), 302);
  });

  async function issueTokens(env: Env, clientId: string, personId: string, scopes: string) {
    const access = `mfyi_a_${secret(32)}`;
    const refresh = `mfyi_r_${secret(32)}`;
    const accessId = await sha256Hex(access);
    const now = Date.now();
    const accessExp = new Date(now + ACCESS_TOKEN_HOURS * 3600_000).toISOString();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO oauth_token (id, client_id, person_id, scopes, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)").bind(accessId, clientId, personId, scopes, new Date(now).toISOString(), accessExp),
      env.DB.prepare("INSERT INTO oauth_refresh_token (id, access_token_id, client_id, person_id, scopes, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(await sha256Hex(refresh), accessId, clientId, personId, scopes, new Date(now).toISOString(), new Date(now + REFRESH_TOKEN_DAYS * 86400_000).toISOString()),
    ]);
    return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TOKEN_HOURS * 3600, refresh_token: refresh, scope: scopes };
  }

  app.post("/oauth/token", async (c) => {
    c.header("cache-control", "no-store");
    const form = await readForm(c);
    const grant = String(form.grant_type ?? "");
    const clientId = clientIdOf(form, c.req.header("authorization"));
    if (!clientId) return oauthError(c, 400, "invalid_client", "client_id is required");
    if (grant === "authorization_code") {
      const code = String(form.code ?? "");
      const verifier = String(form.code_verifier ?? "");
      const redirectUri = String(form.redirect_uri ?? "");
      if (!code || !verifier) return oauthError(c, 400, "invalid_request", "code and code_verifier are required");
      const row = await c.env.DB.prepare("SELECT * FROM oauth_code WHERE id = ?").bind(await sha256Hex(code)).first<{ id: string; client_id: string; person_id: string; scopes: string; redirect_uri: string; code_challenge: string; resource: string | null; expires_at: string; used_at: string | null }>();
      if (!row || row.client_id !== clientId) return oauthError(c, 400, "invalid_grant", "Unknown code");
      if (row.used_at || row.expires_at <= nowIso()) return oauthError(c, 400, "invalid_grant", "Code expired or already used");
      if (redirectUri && redirectUri !== row.redirect_uri) return oauthError(c, 400, "invalid_grant", "redirect_uri does not match");
      if ((await pkceChallenge(verifier)) !== row.code_challenge) return oauthError(c, 400, "invalid_grant", "PKCE verification failed");
      const resource = form.resource ? String(form.resource) : null;
      if (resource && row.resource && resource !== row.resource) return oauthError(c, 400, "invalid_target", "resource does not match the authorization");
      await c.env.DB.prepare("UPDATE oauth_code SET used_at = ? WHERE id = ?").bind(nowIso(), row.id).run();
      return c.json(await issueTokens(c.env, row.client_id, row.person_id, row.scopes));
    }
    if (grant === "refresh_token") {
      const refresh = String(form.refresh_token ?? "");
      if (!refresh) return oauthError(c, 400, "invalid_request", "refresh_token is required");
      const row = await c.env.DB.prepare("SELECT * FROM oauth_refresh_token WHERE id = ?").bind(await sha256Hex(refresh)).first<{ id: string; access_token_id: string; client_id: string; person_id: string; scopes: string; expires_at: string; revoked_at: string | null }>();
      if (!row || row.client_id !== clientId) return oauthError(c, 400, "invalid_grant", "Unknown refresh token");
      if (row.revoked_at || row.expires_at <= nowIso()) return oauthError(c, 400, "invalid_grant", "Refresh token expired or revoked");
      const person = await getPerson(c.env, row.person_id);
      if (!person) return oauthError(c, 400, "invalid_grant", "The account no longer exists");
      const requested = form.scope ? parseScopes(String(form.scope)) : null;
      const granted = row.scopes.split(" ") as Scope[];
      const scopes = requested ? requested.filter((s) => granted.includes(s)) : granted;
      // Rotation: the old refresh token and its access token are revoked.
      const now = nowIso();
      await c.env.DB.batch([
        c.env.DB.prepare("UPDATE oauth_refresh_token SET revoked_at = ? WHERE id = ?").bind(now, row.id),
        c.env.DB.prepare("UPDATE oauth_token SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").bind(now, row.access_token_id),
      ]);
      return c.json(await issueTokens(c.env, row.client_id, row.person_id, scopes.join(" ")));
    }
    return oauthError(c, 400, "unsupported_grant_type", "Use authorization_code or refresh_token");
  });

  app.post("/oauth/register", async (c) => {
    let body: Record<string, unknown>;
    try {
      body = (await c.req.json()) as Record<string, unknown>;
    } catch {
      return oauthError(c, 400, "invalid_client_metadata", "Body must be JSON");
    }
    try {
      const meta = await registerClient(c.env, body);
      return c.json(meta, 201);
    } catch (err) {
      return oauthError(c, 400, "invalid_redirect_uri", (err as Error).message);
    }
  });

  app.post("/oauth/revoke", async (c) => {
    const form = await readForm(c);
    const token = String(form.token ?? "");
    if (!token) return oauthError(c, 400, "invalid_request", "token is required");
    const id = await sha256Hex(token);
    const now = nowIso();
    const clientId = form.client_id ? String(form.client_id) : null;
    // RFC 7009: revoke the token and anything issued with it; unknown tokens still answer 200.
    const refresh = await c.env.DB.prepare("SELECT access_token_id, client_id FROM oauth_refresh_token WHERE id = ?").bind(id).first<{ access_token_id: string; client_id: string }>();
    if (refresh && (!clientId || refresh.client_id === clientId)) {
      await c.env.DB.batch([
        c.env.DB.prepare("UPDATE oauth_refresh_token SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").bind(now, id),
        c.env.DB.prepare("UPDATE oauth_token SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").bind(now, refresh.access_token_id),
      ]);
    } else {
      const access = await c.env.DB.prepare("SELECT client_id FROM oauth_token WHERE id = ?").bind(id).first<{ client_id: string }>();
      if (access && (!clientId || access.client_id === clientId)) {
        await c.env.DB.batch([
          c.env.DB.prepare("UPDATE oauth_token SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").bind(now, id),
          c.env.DB.prepare("UPDATE oauth_refresh_token SET revoked_at = ? WHERE access_token_id = ? AND revoked_at IS NULL").bind(now, id),
        ]);
      }
    }
    return c.body(null, 200);
  });

  // OpenID Connect discovery and userinfo, for hosts whose review wants a
  // subject and an email (ChatGPT; plans/14). No ID tokens are issued: the
  // bearer that reaches /mcp also reaches /oauth/userinfo.
  app.get("/.well-known/openid-configuration", (c) => {
    const iss = issuer(c.env);
    c.header("access-control-allow-origin", "*");
    return c.json({
      issuer: iss,
      authorization_endpoint: `${iss}/oauth/authorize`,
      token_endpoint: `${iss}/oauth/token`,
      userinfo_endpoint: `${iss}/oauth/userinfo`,
      registration_endpoint: `${iss}/oauth/register`,
      revocation_endpoint: `${iss}/oauth/revoke`,
      scopes_supported: SCOPE_NAMES,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      subject_types_supported: ["public"],
      token_endpoint_auth_methods_supported: ["none"],
      code_challenge_methods_supported: ["S256"],
      claims_supported: ["sub", "name", "preferred_username", "email", "picture"],
    });
  });

  app.get("/oauth/userinfo", async (c) => {
    c.header("access-control-allow-origin", "*");
    const viewer = c.var.viewer;
    if (!viewer) {
      c.header("WWW-Authenticate", bearerChallenge(issuer(c.env)));
      return oauthError(c, 401, "invalid_token", "A bearer token is required");
    }
    const person = await getPerson(c.env, viewer.personId);
    if (!person) return oauthError(c, 401, "invalid_token", "The account no longer exists");
    const identity = await c.env.DB.prepare("SELECT email FROM auth_identity WHERE person_id = ? AND email IS NOT NULL ORDER BY created_at LIMIT 1").bind(person.id).first<{ email: string }>();
    return c.json({ sub: person.id, name: person.display_name, preferred_username: person.handle, profile: `${issuer(c.env)}/@${person.handle}`, ...(identity ? { email: identity.email } : {}), ...(person.avatar ? { picture: person.avatar } : {}) });
  });

  // The first-party clients' metadata documents (plans/14). loadClient
  // resolves these in process; the route exists so the documents are
  // public and other authorization servers could read them.
  app.get("/clients/:file", (c) => {
    const name = c.req.param("file").replace(/\.json$/, "");
    if (!c.req.param("file").endsWith(".json") || !isFirstPartyClient(name)) return c.notFound();
    c.header("access-control-allow-origin", "*");
    c.header("cache-control", "public, max-age=3600");
    return c.json(firstPartyMetadata(c.env, name));
  });

  // Where the apps and the extension return from consent. The apps claim
  // this path as a Universal or App Link and never show the page; the
  // extension's content script reads the query here. The page itself only
  // says what happened and never echoes the code.
  app.get("/oauth/app", (c) => {
    const q = c.req.query();
    c.header("cache-control", "no-store");
    c.header("referrer-policy", "no-referrer");
    const failed = Boolean(q.error);
    const body = failed
      ? `<div class="card"><h1>Sign-in was cancelled</h1><p class="muted">${escape(q.error_description ?? q.error ?? "")}</p><p class="muted">Go back to the app and try again.</p></div>`
      : `<div class="card"><h1>Signed in</h1><p class="muted">You can return to the app. If it did not open on its own, open it from your home screen or the browser toolbar.</p></div>`;
    return c.html(html(failed ? "Sign-in cancelled" : "Signed in", body), failed ? 400 : 200);
  });

  // Platform association files, each only when its var is set, so a
  // deployment without the apps publishes nothing to claim.
  app.get("/.well-known/apple-app-site-association", (c) => {
    const team = c.env.APPLE_TEAM_ID;
    if (!team) return c.notFound();
    const appId = `${team}.${APP_IDS.ios}`;
    return c.json({
      applinks: { details: [{ appIDs: [appId], components: [{ "/": "/oauth/app", comment: "OAuth return" }, { "/": "/oauth/app?*", comment: "OAuth return with a code" }] }] },
      webcredentials: { apps: [appId] },
    });
  });

  app.get("/.well-known/assetlinks.json", (c) => {
    const certs = (c.env.ANDROID_CERT_SHA256 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (certs.length === 0) return c.notFound();
    return c.json([{ relation: ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"], target: { namespace: "android_app", package_name: APP_IDS.android, sha256_cert_fingerprints: certs } }]);
  });

  app.get("/.well-known/openai-apps-challenge", (c) => {
    const token = c.env.OPENAI_APPS_CHALLENGE;
    if (!token) return c.notFound();
    return c.text(token);
  });

  app.options("/oauth/*", (c) => {
    c.header("access-control-allow-origin", "*");
    c.header("access-control-allow-methods", "POST, GET, OPTIONS");
    c.header("access-control-allow-headers", "content-type, authorization");
    return c.body(null, 204);
  });

  return app;
}

