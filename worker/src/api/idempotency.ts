import type { Context, Next } from "hono";
import { nowIso, sha256Hex } from "../db/ids";
import type { ApiEnv } from "./index";
import type { Operation } from "./spec";

// Idempotency-Key on creates (plans/02, plans/62 decision 8). An operation
// opts in by declaring the header in spec/openapi.yaml. The first request
// with a key reserves it for its person; a success is stored, a failure
// frees the key so the retry runs. A retry within 24 hours with the same key
// and the same request gets the stored answer and writes nothing; the same
// key on a different request is refused, and a retry that arrives while the
// first is still running is told so.

export const IDEMPOTENCY_HEADER = "Idempotency-Key";
const WINDOW_MS = 24 * 60 * 60 * 1000;
const KEY_PATTERN = /^[\x21-\x7e]{1,255}$/;

interface Row {
  operation_id: string;
  request_hash: string;
  status: number | null;
  content_type: string | null;
  response: string | null;
}

export function takesIdempotencyKey(op: Operation): boolean {
  return op.params.some((p) => p.in === "header" && p.name.toLowerCase() === IDEMPOTENCY_HEADER.toLowerCase());
}

export async function idempotent(c: Context<ApiEnv>, op: Operation, request: { params: Record<string, string>; query: Record<string, unknown>; body: unknown }, next: Next): Promise<Response | void> {
  const key = c.req.header(IDEMPOTENCY_HEADER);
  const viewer = c.var.viewer;
  if (key === undefined || !viewer) return next();
  if (!KEY_PATTERN.test(key)) return c.json({ error: "invalid", message: `${IDEMPOTENCY_HEADER} is 1 to 255 visible ASCII characters.` }, 400);
  // A token without the operation's scope gets the scope error, not a stored answer.
  if (op.scope && viewer.clientId !== "session" && !viewer.scopes.includes(op.scope)) return next();

  const db = c.env.DB;
  const now = nowIso();
  const cutoff = new Date(Date.now() - WINDOW_MS).toISOString();
  const hash = await sha256Hex(JSON.stringify([op.operationId, request.params, request.query, request.body ?? null]));
  const [, reserved] = await db.batch([
    db.prepare("DELETE FROM idempotency_key WHERE created_at < ?").bind(cutoff),
    db.prepare("INSERT OR IGNORE INTO idempotency_key (person_id, key, operation_id, request_hash, created_at) VALUES (?, ?, ?, ?, ?)").bind(viewer.personId, key, op.operationId, hash, now),
  ]);

  if (!reserved!.meta.changes) {
    const row = await db.prepare("SELECT operation_id, request_hash, status, content_type, response FROM idempotency_key WHERE person_id = ? AND key = ?").bind(viewer.personId, key).first<Row>();
    if (!row) return next(); // freed between the insert and the read: run it.
    if (row.operation_id !== op.operationId || row.request_hash !== hash) {
      return c.json({ error: "idempotency_key_reused", message: `This ${IDEMPOTENCY_HEADER} was used for a different request in the last 24 hours; send a new key.` }, 422);
    }
    if (row.status === null) return c.json({ error: "in_progress", message: `A request with this ${IDEMPOTENCY_HEADER} is still running; retry in a moment.` }, 409);
    return new Response(row.response, {
      status: row.status,
      headers: { "content-type": row.content_type ?? "application/json", "idempotent-replayed": "true" },
    });
  }

  const free = () => db.prepare("DELETE FROM idempotency_key WHERE person_id = ? AND key = ?").bind(viewer.personId, key).run();
  try {
    await next();
  } catch (err) {
    await free();
    throw err;
  }
  const res = c.res;
  if (res.status >= 200 && res.status < 300) {
    const text = await res.clone().text();
    await db
      .prepare("UPDATE idempotency_key SET status = ?, content_type = ?, response = ? WHERE person_id = ? AND key = ?")
      .bind(res.status, res.headers.get("content-type"), text, viewer.personId, key)
      .run();
  } else {
    await free();
  }
}
