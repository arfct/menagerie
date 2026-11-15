import type { Env } from "../../workers/env";
import type { Viewer } from "../auth/viewer";
import { nowIso, ulid } from "../db/ids";
import { HEART } from "./emoji";

// Hearts (plans/61): every heart and reaction is a `like` row from the
// person to its target, with attrs.emoji when it isn't the heart. A heart's
// anchor is what it is counted on: the item, for a heart on the thing on it
// (to_id the item, attrs.item_id the item too; plans/62 decision 6) or on a
// part of it (attrs.part), the comment, or the collection (to_kind entity,
// attrs.item_id the collection). One batched statement counts any number of
// anchors, by part and emoji, with the viewer's own (decision 8). Callers
// count only anchors in a collection the viewer can open; a heart from a
// person whose marks are Only me, or kept private, counts for no one but
// shows its giver their own (plans/25, #223).

export interface Reactions {
  counts: Record<string, number>;
  total: number;
  mine: string | null;
}

export const noReactions = (): Reactions => ({ counts: {}, total: 0, mine: null });

/** The key a target's reactions are kept under in heartCounts' map. */
export const heartKey = (anchor: string, part?: string | null) => (part ? `${anchor}#${part}` : anchor);

const ANCHOR = "CASE WHEN to_kind = 'relation' THEN to_id ELSE json_extract(attrs, '$.item_id') END";
/** The giver set their marks to Only me (plans/25): their hearts count for no one. */
const ONLY_ME = "EXISTS (SELECT 1 FROM person p WHERE p.id = relation.from_id AND p.marks_visibility = 'me')";
/** Anchors per statement: each is bound twice, with two more parameters, under D1's 100. */
const PER = 48;

interface CountRow { anchor: string; part: string | null; emoji: string | null; n: number; mine: number }

/** The statements counting hearts on these anchors; batch them with a page's other reads. */
export function heartCountsQuery(env: Env, viewerId: string | null, anchors: string[]): D1PreparedStatement[] {
  const out: D1PreparedStatement[] = [];
  const unique = [...new Set(anchors.filter(Boolean))];
  for (let i = 0; i < unique.length; i += PER) {
    const c = unique.slice(i, i + PER);
    const list = c.map(() => "?").join(", ");
    // A heart kept private counts for no one, and still shows its giver their own (plans/25, Privacy 3).
    out.push(
      env.DB.prepare(
        `SELECT ${ANCHOR} AS anchor, json_extract(attrs, '$.part') AS part, json_extract(attrs, '$.emoji') AS emoji,
                sum(visibility = 'inherit' AND NOT ${ONLY_ME}) AS n, max(from_id = ?) AS mine
           FROM relation
          WHERE kind = 'like' AND ((visibility = 'inherit' AND NOT ${ONLY_ME}) OR from_id = ?)
            AND (json_extract(attrs, '$.item_id') IN (${list}) OR (to_kind = 'relation' AND to_id IN (${list})))
          GROUP BY anchor, part, emoji`,
      ).bind(viewerId ?? "", viewerId ?? "", ...c, ...c),
    );
  }
  return out;
}

/** Folds heartCountsQuery's rows into reactions by heartKey. */
export function foldHearts(rows: CountRow[]): Map<string, Reactions> {
  const out = new Map<string, Reactions>();
  for (const r of rows) {
    if (!r.anchor) continue;
    const k = heartKey(r.anchor, r.part);
    const x = out.get(k) ?? noReactions();
    const emoji = r.emoji ?? HEART;
    if (r.n > 0) {
      x.counts[emoji] = (x.counts[emoji] ?? 0) + r.n;
      x.total += r.n;
    }
    if (r.mine) x.mine = emoji;
    out.set(k, x);
  }
  return out;
}

/** Reactions on any number of anchors in one trip. */
export async function heartCounts(env: Env, viewer: Viewer | null, anchors: string[]): Promise<Map<string, Reactions>> {
  const stmts = heartCountsQuery(env, viewer?.personId ?? null, anchors);
  if (stmts.length === 0) return new Map();
  const res = await env.DB.batch<CountRow>(stmts);
  return foldHearts(res.flatMap((r) => r.results));
}

export interface HeartTarget {
  toKind: "entity" | "relation";
  toId: string;
  /** What attrs carries besides the emoji: item_id, part. */
  attrs: { item_id?: string; part?: string };
}

/**
 * Sets one person's reaction on a target: a thing on an item, a part, a
 * comment, a collection. Switching emoji updates the row. Answers whether the
 * reaction is new. `visibility` is me when the person keeps their marks on
 * the thing private.
 */
export async function putHeart(env: Env, viewer: Viewer, t: HeartTarget, emoji: string | null, visibility: "inherit" | "me" = "inherit"): Promise<boolean> {
  const part = t.attrs.part ?? null;
  const existing = await env.DB.prepare("SELECT id FROM relation WHERE kind = 'like' AND from_id = ? AND to_id = ? AND coalesce(json_extract(attrs, '$.part'), '') = ?").bind(viewer.personId, t.toId, part ?? "").first<{ id: string }>();
  const now = nowIso();
  const attrs = JSON.stringify({ ...t.attrs, ...(emoji ? { emoji } : {}) });
  const via = viewer.clientId === "session" || viewer.clientId === "personal" ? null : viewer.clientId;
  if (existing) {
    await env.DB.prepare("UPDATE relation SET attrs = ?, via_client_id = ?, updated_at = ? WHERE id = ?").bind(attrs, via, now, existing.id).run();
    return false;
  }
  await env.DB.prepare(
    `INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, via_client_id, attrs, visibility, created_at, updated_at) VALUES (?, 'like', ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (from_id, to_id, kind, coalesce(json_extract(attrs, '$.part'), '')) WHERE kind IN ('want', 'done', 'own', 'like') DO UPDATE SET attrs = excluded.attrs, updated_at = excluded.updated_at`,
  )
    .bind(ulid(), viewer.personId, t.toId, t.toKind, viewer.personId, via, attrs, visibility, now, now)
    .run();
  return true;
}

/** Takes back one person's reaction on a target. */
export async function dropHeart(env: Env, viewer: Viewer, t: HeartTarget): Promise<void> {
  await env.DB.prepare("DELETE FROM relation WHERE kind = 'like' AND from_id = ? AND to_id = ? AND coalesce(json_extract(attrs, '$.part'), '') = ?").bind(viewer.personId, t.toId, t.attrs.part ?? "").run();
}
