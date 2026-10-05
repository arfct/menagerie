import type { Env } from "../../workers/env";
import { nowIso, ulid } from "../db/ids";
import { fetchWithTimeout } from "../resolvers/types";
import { firstPartyClientFor, firstPartyMetadata } from "./firstparty";

// OAuth clients (plans/06, Connecting). Primary registration is a Client
// ID Metadata Document: the client_id is an HTTPS URL that serves JSON
// describing the client. RFC 7591 dynamic registration stays for older
// hosts. Both land in oauth_client; the row is refreshed from the document
// when it is older than a day.

export interface ClientMetadata {
  client_id: string;
  client_name?: string;
  client_uri?: string;
  logo_uri?: string;
  redirect_uris: string[];
  grant_types?: string[];
  response_types?: string[];
  token_endpoint_auth_method?: string;
  scope?: string;
  software_id?: string;
  software_version?: string;
}

export interface ClientRow {
  id: string;
  name: string;
  origin: string | null;
  redirect_uris: string;
  metadata: string | null;
  created_at: string;
}

export function isMetadataUrl(clientId: string): boolean {
  try {
    const u = new URL(clientId);
    return u.protocol === "https:" && u.pathname !== "/" && !u.hash && u.username === "" && u.password === "";
  } catch {
    return false;
  }
}

export function validateRedirectUris(uris: unknown): string[] {
  if (!Array.isArray(uris) || uris.length === 0) throw new Error("redirect_uris is required");
  const out: string[] = [];
  for (const u of uris) {
    if (typeof u !== "string") throw new Error("redirect_uris must be strings");
    let parsed: URL;
    try {
      parsed = new URL(u);
    } catch {
      throw new Error(`invalid redirect_uri ${u}`);
    }
    // Loopback over http is allowed for native hosts (RFC 8252); everything else needs https or a custom scheme.
    const loopback = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" || parsed.hostname === "[::1]";
    if (parsed.protocol === "http:" && !loopback) throw new Error(`redirect_uri must be https unless loopback: ${u}`);
    if (parsed.hash) throw new Error("redirect_uri must not carry a fragment");
    out.push(u);
  }
  return out;
}

/** Loopback redirect URIs match on any port (RFC 8252 §7.3); others match exactly. */
export function redirectAllowed(registered: string[], candidate: string): boolean {
  if (registered.includes(candidate)) return true;
  try {
    const c = new URL(candidate);
    const loopback = c.hostname === "127.0.0.1" || c.hostname === "localhost" || c.hostname === "[::1]";
    if (!loopback) return false;
    return registered.some((r) => {
      try {
        const u = new URL(r);
        return u.protocol === c.protocol && u.hostname === c.hostname && u.pathname === c.pathname;
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

export async function fetchClientMetadata(fetcher: typeof fetch, clientId: string): Promise<ClientMetadata> {
  const res = await fetchWithTimeout(fetcher, clientId, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`client metadata fetch failed: ${res.status}`);
  const doc = (await res.json()) as Partial<ClientMetadata>;
  if (doc.client_id !== clientId) throw new Error("client metadata client_id does not match its URL");
  return { ...doc, client_id: clientId, redirect_uris: validateRedirectUris(doc.redirect_uris) };
}

const REFRESH_MS = 24 * 3600_000;

/** The client row for an id, fetching or refreshing a metadata document as needed. */
export async function loadClient(env: Env, clientId: string, fetcher: typeof fetch = fetch): Promise<ClientRow | null> {
  const firstParty = firstPartyClientFor(env, clientId);
  if (firstParty) {
    // Served by this Worker (plans/14): no fetch, and the row follows the code.
    const meta = firstPartyMetadata(env, firstParty);
    await env.DB.prepare(
      `INSERT INTO oauth_client (id, name, origin, redirect_uris, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET name = excluded.name, origin = excluded.origin, redirect_uris = excluded.redirect_uris, metadata = excluded.metadata`,
    )
      .bind(clientId, meta.client_name, env.PUBLIC_ORIGIN, JSON.stringify(meta.redirect_uris), JSON.stringify(meta), nowIso())
      .run();
    return env.DB.prepare("SELECT * FROM oauth_client WHERE id = ?").bind(clientId).first<ClientRow>();
  }
  const row = await env.DB.prepare("SELECT * FROM oauth_client WHERE id = ?").bind(clientId).first<ClientRow>();
  if (!isMetadataUrl(clientId)) return row;
  const fresh = row && Date.now() - new Date(JSON.parse(row.metadata ?? "{}").fetched_at ?? row.created_at).getTime() < REFRESH_MS;
  if (fresh) return row;
  try {
    const meta = await fetchClientMetadata(fetcher, clientId);
    const stored = { ...meta, fetched_at: nowIso() };
    await env.DB.prepare(
      `INSERT INTO oauth_client (id, name, origin, redirect_uris, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET name = excluded.name, origin = excluded.origin, redirect_uris = excluded.redirect_uris, metadata = excluded.metadata`,
    )
      .bind(clientId, meta.client_name ?? new URL(clientId).hostname, new URL(clientId).origin, JSON.stringify(meta.redirect_uris), JSON.stringify(stored), nowIso())
      .run();
    return env.DB.prepare("SELECT * FROM oauth_client WHERE id = ?").bind(clientId).first<ClientRow>();
  } catch (err) {
    if (row) return row; // stale is better than none when the document is briefly unreachable
    throw err;
  }
}

/** RFC 7591 registration: a generated id, public client, no secret. */
export async function registerClient(env: Env, body: Partial<ClientMetadata>): Promise<ClientMetadata & { client_id_issued_at: number }> {
  const redirect_uris = validateRedirectUris(body.redirect_uris);
  const id = `dyn_${ulid()}`;
  const name = typeof body.client_name === "string" && body.client_name.trim() ? body.client_name.trim().slice(0, 80) : "Unnamed client";
  const meta: ClientMetadata = {
    client_id: id,
    client_name: name,
    client_uri: typeof body.client_uri === "string" ? body.client_uri : undefined,
    logo_uri: typeof body.logo_uri === "string" ? body.logo_uri : undefined,
    redirect_uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    scope: typeof body.scope === "string" ? body.scope : undefined,
    software_id: typeof body.software_id === "string" ? body.software_id : undefined,
    software_version: typeof body.software_version === "string" ? body.software_version : undefined,
  };
  let origin: string | null = null;
  try {
    origin = meta.client_uri ? new URL(meta.client_uri).origin : new URL(redirect_uris[0]!).origin;
  } catch {
    origin = null;
  }
  await env.DB.prepare("INSERT INTO oauth_client (id, name, origin, redirect_uris, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, name, origin, JSON.stringify(redirect_uris), JSON.stringify(meta), nowIso())
    .run();
  return { ...meta, client_id_issued_at: Math.floor(Date.now() / 1000) };
}
