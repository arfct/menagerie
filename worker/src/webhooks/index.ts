import { Hono, type MiddlewareHandler } from "hono";
import type { Env } from "../../workers/env";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { requireScope } from "../auth/viewer";
import { collectionRole, getCollection } from "../collections/store";
import { base64url, nowIso, secret, ulid } from "../db/ids";
import { firstPartyClientFor } from "../oauth/firstparty";
import { fetchWithTimeout } from "../resolvers/types";

// Webhooks (plans/02, Consequences; plans/05, Promises): signed deliveries
// of activity rows to a URL the person registers, for one collection or for
// everything they can see. Signing follows Standard Webhooks: headers
// webhook-id, webhook-timestamp, and webhook-signature "v1,<base64 hmac>"
// over "<id>.<timestamp>.<body>". One attempt per row; the delivery table
// records the status. There is no retry sweep, which needs a schedule.

export const webhooks = new Hono<ApiEnv>();

interface WebhookRow { id: string; person_id: string; url: string; secret: string; resource_kind: string | null; resource_id: string | null; created_at: string; disabled_at: string | null }

const serialize = (w: WebhookRow) => ({ id: w.id, url: w.url, collection_id: w.resource_id, created_at: w.created_at, disabled_at: w.disabled_at });

webhooks.get("/", validated("listWebhooks"), requireScope("read"), async (c) => {
  const rows = await c.env.DB.prepare("SELECT * FROM webhook WHERE person_id = ? ORDER BY created_at DESC").bind(c.var.viewer!.personId).all<WebhookRow>();
  return c.json({ items: rows.results.map(serialize) });
});

// The apps hold `share` for their sharing screens (plans/76). No app screen
// uses webhooks, and one keeps sending after the app is signed out, so their
// tokens can't create or remove them.
const notFromAnApp: MiddlewareHandler<ApiEnv> = async (c, next) => {
  if (firstPartyClientFor(c.env, c.var.viewer!.clientId)) return c.json({ error: "forbidden", message: "Menagerie's own apps can't manage webhooks" }, 403);
  await next();
};

webhooks.post("/", validated("createWebhook"), requireScope("share"), notFromAnApp, async (c) => {
  const viewer = c.var.viewer!;
  const { url, collection_id } = c.var.validated.body as { url: string; collection_id?: string };
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return c.json({ error: "invalid", message: "url must be absolute" }, 400);
  }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1"))) return c.json({ error: "invalid", message: "url must be https" }, 400);
  if (collection_id) {
    const row = await getCollection(c.env, collection_id);
    if (!row || !(await collectionRole(c.env, viewer, row))) return c.json({ error: "not_found" }, 404);
  }
  const count = await c.env.DB.prepare("SELECT count(*) AS n FROM webhook WHERE person_id = ? AND disabled_at IS NULL").bind(viewer.personId).first<{ n: number }>();
  if ((count?.n ?? 0) >= 20) return c.json({ error: "rate_limited", message: "At most 20 webhooks" }, 429);
  const id = ulid();
  const s = `whsec_${secret(24)}`;
  const now = nowIso();
  await c.env.DB.prepare("INSERT INTO webhook (id, person_id, url, secret, resource_kind, resource_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, viewer.personId, url, s, collection_id ? "entity" : null, collection_id ?? null, now)
    .run();
  return c.json({ id, url, collection_id: collection_id ?? null, created_at: now, disabled_at: null, secret: s }, 201);
});

webhooks.delete("/:id", validated("deleteWebhook"), requireScope("share"), notFromAnApp, async (c) => {
  const r = await c.env.DB.prepare("DELETE FROM webhook WHERE id = ? AND person_id = ?").bind(c.var.validated.params.id!, c.var.viewer!.personId).run();
  return r.meta.changes ? c.body(null, 204) : c.json({ error: "not_found" }, 404);
});

export async function signPayload(secretValue: string, id: string, timestamp: number, body: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secretValue.replace(/^whsec_/, "")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`));
  return `v1,${base64url(new Uint8Array(sig)).replace(/-/g, "+").replace(/_/g, "/")}`;
}

/** Delivers one activity row to every webhook that covers its collection and whose owner may see it. */
export async function deliverActivity(env: Env, seq: number, fetcher?: typeof fetch): Promise<number> {
  // Tests set WEBHOOK_DRY_RUN so background deliveries never leave the pool; an explicit fetcher still runs.
  if (!fetcher && env.WEBHOOK_DRY_RUN === "1") return 0;
  fetcher ??= fetch;
  const a = await env.DB.prepare("SELECT * FROM activity WHERE seq = ?").bind(seq).first<{ seq: number; resource_id: string; actor_id: string; via_client_id: string | null; verb: string; target_kind: string | null; target_id: string | null; attrs: string | null; at: string }>();
  if (!a) return 0;
  const hooks = await env.DB.prepare("SELECT * FROM webhook WHERE disabled_at IS NULL AND (resource_id = ? OR resource_id IS NULL)").bind(a.resource_id).all<WebhookRow>();
  if (hooks.results.length === 0) return 0;
  const collection = await getCollection(env, a.resource_id);
  if (!collection) return 0;
  const payload = JSON.stringify({ type: "activity", seq: a.seq, collection_id: a.resource_id, actor_id: a.actor_id, via_client_id: a.via_client_id, verb: a.verb, target_kind: a.target_kind, target_id: a.target_id, attrs: a.attrs ? JSON.parse(a.attrs) : {}, at: a.at });
  let delivered = 0;
  for (const h of hooks.results) {
    // RFC 2606 reserved names never resolve; skip them rather than attempt the network.
    if (/\.(example|test|invalid|localhost)$/i.test(new URL(h.url).hostname)) continue;
    // Unscoped hooks see only what their owner may see.
    if (h.resource_id === null) {
      const viewer = { personId: h.person_id, clientId: "session" as const, via: null, scopes: ["read" as const], tokenId: null };
      if (!(await collectionRole(env, viewer, collection))) continue;
    }
    const id = ulid();
    const ts = Math.floor(Date.now() / 1000);
    let status: number | null = null;
    try {
      const res = await fetchWithTimeout(fetcher, h.url, {
        method: "POST",
        headers: { "content-type": "application/json", "webhook-id": id, "webhook-timestamp": String(ts), "webhook-signature": await signPayload(h.secret, id, ts, payload), "user-agent": "Collections-Webhooks/0.1" },
        body: payload,
      });
      status = res.status;
    } catch {
      status = 0;
    }
    await env.DB.prepare("INSERT INTO webhook_delivery (id, webhook_id, activity_seq, status, attempts, last_at) VALUES (?, ?, ?, ?, 1, ?)").bind(id, h.id, seq, status, nowIso()).run();
    if (status && status < 400) delivered++;
  }
  return delivered;
}
