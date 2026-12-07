import type { Env } from "../../workers/env";
import type { Viewer } from "../auth/viewer";
import { nowIso } from "../db/ids";
import { deliverActivity } from "../webhooks";
import { currentContext } from "../api/context";

// One row per change (plans/03, Sharing, activity, notifications). seq is
// the cursor for feeds, webhooks, and MCP subscriptions/listen. Every write
// through the API calls record(); the viewer's client becomes "via".

export type Verb =
  | "created" | "renamed" | "changed_cover" | "deleted" | "restored" | "duplicated"
  | "added" | "removed" | "reordered" | "noted" | "tagged" | "described" | "changed"
  | "status" | "marked" | "compared" | "commented" | "edited_comment" | "liked" | "reacted"
  | "granted" | "revoked" | "transferred" | "linked" | "unlinked" | "invited"
  | "followed" | "unfollowed" | "friend_added" | "befriended" | "requested_access" | "reported";

export interface RecordInput {
  resourceKind: "entity";
  resourceId: string;
  viewer: Viewer;
  verb: Verb;
  targetKind?: "entity" | "relation" | "person" | "group";
  targetId?: string;
  attrs?: Record<string, unknown>;
}

export async function record(env: Env, input: RecordInput, ctx?: ExecutionContext): Promise<number> {
  const r = await env.DB.prepare(
    `INSERT INTO activity (resource_kind, resource_id, actor_id, via_client_id, verb, target_kind, target_id, attrs, at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING seq`,
  )
    .bind(
      input.resourceKind,
      input.resourceId,
      input.viewer.personId,
      input.viewer.clientId === "session" || input.viewer.clientId === "personal" ? null : input.viewer.clientId,
      input.verb,
      input.targetKind ?? null,
      input.targetId ?? null,
      input.attrs ? JSON.stringify(input.attrs) : null,
      nowIso(),
    )
    .first<{ seq: number }>();
  const seq = r?.seq ?? 0;
  if (seq) {
    const exec = ctx ?? currentContext();
    const delivery = deliverActivity(env, seq).catch((err) => console.error("webhook delivery", err));
    if (exec) exec.waitUntil(delivery);
  }
  return seq;
}

/**
 * Activity no reader tells: one answer to a ranking question (plans/54,
 * decisions 9 and 10). Still written, so webhooks deliver it; a SQL
 * condition over the activity row.
 */
export const TOLD = "verb != 'compared'";

export interface ActivityRow {
  seq: number;
  resource_kind: string;
  resource_id: string;
  actor_id: string;
  via_client_id: string | null;
  verb: string;
  target_kind: string | null;
  target_id: string | null;
  attrs: string | null;
  at: string;
}

export async function activityFor(env: Env, resourceId: string, opts: { before?: number; limit: number }): Promise<ActivityRow[]> {
  const rows = await env.DB.prepare(
    `SELECT * FROM activity WHERE resource_kind = 'entity' AND resource_id = ? AND ${TOLD} AND seq < ? ORDER BY seq DESC LIMIT ?`,
  )
    .bind(resourceId, opts.before ?? Number.MAX_SAFE_INTEGER, opts.limit)
    .all<ActivityRow>();
  return rows.results;
}
