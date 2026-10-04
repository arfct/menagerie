import { env } from "cloudflare:test";
import { api } from "../src/api";
import { nowIso, secret, sha256Hex, ulid } from "../src/db/ids";

// Seeds a person and a personal access token; returns what a client needs.
let seq = 0;
export async function makePerson(base: string, scopes = "read write:collections write:social share") {
  // Storage persists across tests in one file, so handles carry a suffix.
  const handle = `${base}-${(++seq).toString(36)}${ulid().slice(-4).toLowerCase()}`;
  const id = ulid();
  const now = nowIso();
  await env.DB.prepare("INSERT INTO person (id, handle, display_name, created_at) VALUES (?, ?, ?, ?)").bind(id, handle, handle, now).run();
  const token = secret();
  await env.DB.prepare(
    "INSERT INTO oauth_token (id, client_id, person_id, scopes, name, created_at) VALUES (?, 'personal', ?, ?, 'test', ?)",
  )
    .bind(await sha256Hex(token), id, scopes, now)
    .run();
  return { id, handle, token, headers: { authorization: `Bearer ${token}` } };
}

/** Registers a non-personal OAuth client and a token for it, so "via" is set. */
export async function makeAgentToken(personId: string, clientName: string, scopes = "read write:collections") {
  const clientId = `https://${clientName.toLowerCase()}.example/client.json`;
  const now = nowIso();
  await env.DB.prepare("INSERT OR IGNORE INTO oauth_client (id, name, redirect_uris, created_at) VALUES (?, ?, '[]', ?)").bind(clientId, clientName, now).run();
  const token = secret();
  await env.DB.prepare("INSERT INTO oauth_token (id, client_id, person_id, scopes, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(await sha256Hex(token), clientId, personId, scopes, now)
    .run();
  return { token, headers: { authorization: `Bearer ${token}` } };
}

export type Json = Record<string, unknown>;

export async function call(method: string, path: string, opts: { headers?: Record<string, string>; body?: unknown; env?: typeof env } = {}) {
  const init: RequestInit = { method, headers: { ...(opts.headers ?? {}) } };
  if (opts.body !== undefined) {
    (init.headers as Record<string, string>)["content-type"] = "application/json";
    init.body = JSON.stringify(opts.body);
  }
  // Background work (R2 cache writes, webhook deliveries) is awaited so tests see it.
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil(p: Promise<unknown>) { pending.push(p.catch(() => undefined)); }, passThroughOnException() {} } as unknown as ExecutionContext;
  const res = await api.request(`http://localhost/api${path}`, init, opts.env ?? env, ctx);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const text = new TextDecoder().decode(bytes);
  await Promise.all(pending);
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, bytes, json: json as Json };
}
