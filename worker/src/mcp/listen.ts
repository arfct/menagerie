import type { Env } from "../../workers/env";
import type { Viewer } from "../auth/viewer";
import { collectionRole, getCollection } from "../collections/store";
import { collectionIdOf } from "./resources";
import type { JsonRpcResponse } from "./protocol";

// subscriptions/listen (2026-07-28): the response stream stays open and
// carries notifications/resources/updated when a subscribed collection's
// activity table gains a row. The handler polls D1 for the life of the
// stream and closes after maxMs so the host reconnects (plans/02).

export interface ListenOptions {
  pollMs?: number;
  maxMs?: number;
}

export async function resolveSubscriptions(env: Env, viewer: Viewer, uris: string[]): Promise<{ uri: string; collectionId: string }[]> {
  const out: { uri: string; collectionId: string }[] = [];
  for (const uri of uris) {
    const id = collectionIdOf(uri);
    if (!id) continue;
    const row = await getCollection(env, id);
    if (!row || !(await collectionRole(env, viewer, row))) continue;
    out.push({ uri, collectionId: id });
  }
  return out;
}

async function latestSeq(env: Env, ids: string[]): Promise<Map<string, number>> {
  const rows = await env.DB.prepare(`SELECT resource_id, max(seq) AS seq FROM activity WHERE resource_kind = 'entity' AND resource_id IN (${ids.map(() => "?").join(", ")}) GROUP BY resource_id`)
    .bind(...ids)
    .all<{ resource_id: string; seq: number }>();
  return new Map(rows.results.map((r) => [r.resource_id, r.seq]));
}

function sse(obj: unknown): string {
  return `event: message\ndata: ${JSON.stringify(obj)}\n\n`;
}

export function listenStream(env: Env, id: JsonRpcResponse["id"], subs: { uri: string; collectionId: string }[], opts: ListenOptions = {}): Response {
  const pollMs = opts.pollMs ?? 5000;
  const maxMs = opts.maxMs ?? 15 * 60_000;
  const enc = new TextEncoder();
  const ids = subs.map((s) => s.collectionId);
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const started = Date.now();
      let last = ids.length ? await latestSeq(env, ids) : new Map<string, number>();
      controller.enqueue(enc.encode(sse({ jsonrpc: "2.0", id, result: { subscriptions: subs.map((s) => ({ uri: s.uri })) } })));
      try {
        while (Date.now() - started < maxMs) {
          await new Promise((r) => setTimeout(r, pollMs));
          if (ids.length === 0) continue;
          const now = await latestSeq(env, ids);
          for (const s of subs) {
            const cur = now.get(s.collectionId) ?? 0;
            if (cur > (last.get(s.collectionId) ?? 0)) {
              controller.enqueue(enc.encode(sse({ jsonrpc: "2.0", method: "notifications/resources/updated", params: { uri: s.uri, seq: cur } })));
            }
          }
          last = now;
        }
      } catch {
        // The client went away; nothing to deliver to.
      }
      try {
        controller.close();
      } catch {
        /* already closed */
      }
    },
  });
  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" },
  });
}
