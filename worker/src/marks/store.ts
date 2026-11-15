import type { Env } from "../../workers/env";
import type { Viewer } from "../auth/viewer";
import { openableBy } from "../access/openable";
import { chunked } from "../db/d1";
import { nowIso, sha256Hex, ulid } from "../db/ids";
import { LD_JSON } from "../entities/types";

// Marks (plans/25): what a person has with a thing, as edges in the graph.
// A mark is a relation row from the person (whose profile entity has the
// person's id) to the thing, kind want, done, or own, at most one of each per
// person and thing (relation_mark_unique, on the mark_key column that
// migration 0028 generates from the row). `visibility` is inherit (the
// person's setting decides) or me (only them). done keeps how often and when.
// The fourth, like, is the heart (plans/61, plans/62 decision 6): a row from
// the person to the item it was given on, so the same thing in two
// collections has two hearts. A thing's like is read through those items, and
// only through collections the viewer can open.

export const MARK_KINDS = ["want", "done", "own", "like"] as const;
export type MarkKind = (typeof MARK_KINDS)[number];

export interface Marks {
  want: boolean;
  done: { times: number; last_at: string } | null;
  own: boolean;
  /** The heart (plans/61): the item it was given on, and its emoji when it isn't the heart. */
  like: { item_id: string | null; emoji?: string } | null;
  private: boolean;
}

export const NO_MARKS: Marks = { want: false, done: null, own: false, like: null, private: false };

interface MarkRow { to_id: string; kind: MarkKind; attrs: string | null; visibility: string }

/** Folds marksQuery's rows into marks by thing. */
export function foldMarks(rows: MarkRow[]): Map<string, Marks> {
  const out = new Map<string, Marks>();
  for (const r of rows) {
    const m = out.get(r.to_id) ?? { ...NO_MARKS };
    const a = r.attrs ? (JSON.parse(r.attrs) as { times?: number; last_at?: string; item_id?: string; emoji?: string }) : {};
    if (r.kind === "want") m.want = true;
    if (r.kind === "own") m.own = true;
    if (r.kind === "done") m.done = { times: a.times ?? 1, last_at: a.last_at ?? "" };
    // The newest heart on the thing stands for its like; the query gives them newest first.
    if (r.kind === "like" && !m.like) m.like = { item_id: a.item_id ?? null, ...(a.emoji ? { emoji: a.emoji } : {}) };
    if (r.visibility === "me") m.private = true;
    out.set(r.to_id, m);
  }
  return out;
}

/**
 * The three marks on a thing itself: rows with a mark key (migration 0028),
 * so reads find them through relation_mark_unique, less like. A heart is on
 * the item, not the thing (0026); a like row still pointing at a thing is one
 * 0026 left in place for want of an item, and counts nowhere.
 */
const ENTITY_KINDS_SQL = "mark_key IS NOT NULL AND kind IN ('want', 'done', 'own')";

/**
 * A heart on a thing on an item, joined to its item `m` (whose to_id is the
 * thing and from_id the collection): a like row to a member row with no part.
 * Hearts on parts carry a part; hearts on comments point at no member row.
 */
const THING_HEART = "h.kind = 'like' AND h.to_kind = 'relation' AND json_extract(h.attrs, '$.part') IS NULL";

/** Things per statement: the collection check binds six more, under D1's 100. */
const PER = 80;

/** The statements for one person's marks on up to a list of things, hearts included; callers batch them with their other reads. */
export function marksQuery(env: Env, personId: string, entityIds: string[]): D1PreparedStatement[] {
  const out: D1PreparedStatement[] = [];
  for (let i = 0; i < entityIds.length; i += PER) {
    const c = entityIds.slice(i, i + PER);
    const list = c.map(() => "?").join(", ");
    out.push(env.DB.prepare(`SELECT to_id, kind, attrs, visibility FROM relation WHERE from_id = ? AND ${ENTITY_KINDS_SQL} AND to_id IN (${list})`).bind(personId, ...c));
    // Their hearts on the things, through items in collections they can still open.
    const open = openableBy("m.from_id", personId);
    out.push(
      env.DB.prepare(
        `SELECT m.to_id AS to_id, 'like' AS kind, h.attrs AS attrs, h.visibility AS visibility
           FROM relation h JOIN relation m ON m.id = h.to_id AND m.kind = 'member'
          WHERE h.from_id = ? AND ${THING_HEART} AND m.to_id IN (${list}) AND ${open.sql}
          ORDER BY h.updated_at DESC`,
      ).bind(personId, ...c, ...open.binds),
    );
  }
  return out;
}

/** One person's marks on a set of things, in one batch however many (plans/17). */
export async function marksFor(env: Env, viewer: Viewer | null, entityIds: string[]): Promise<Map<string, Marks>> {
  if (!viewer || entityIds.length === 0) return new Map();
  const res = await env.DB.batch<MarkRow>(marksQuery(env, viewer.personId, [...new Set(entityIds)]));
  return foldMarks(res.flatMap((r) => r.results));
}

/** The old one-of-four status the marks stand for, for the release that keeps it (plans/25). */
export function statusOf(m: Marks | undefined | null): "been" | "want" | "own" | "recommend" | null {
  if (!m) return null;
  return m.done ? "been" : m.want ? "want" : m.own ? "own" : m.like ? "recommend" : null;
}

/** The person's profile: their node in the graph, a Person entity with their id (plans/25), made when first needed. */
export async function ensureProfile(env: Env, person: { id: string; display_name: string }): Promise<void> {
  const body = JSON.stringify({ "@context": "https://schema.org", "@type": "Person", name: person.display_name });
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO entity (id, media_type, subtype, content_hash, scope, body, r2_key, size, title, preview_key, owner_id, shard, created_at, updated_at)
       VALUES (?, ?, 'Person', ?, ?, ?, NULL, ?, ?, NULL, ?, 'main', ?, ?)`,
    ).bind(person.id, LD_JSON, await sha256Hex(body), person.id, body, new TextEncoder().encode(body).length, person.display_name, person.id, now, now),
    // Friends see it, as they see a collection shared with friends; publishing it is the person's own step.
    env.DB.prepare("INSERT OR IGNORE INTO access_grant (resource_kind, resource_id, principal_kind, principal_id, role, granted_by, created_at) VALUES ('entity', ?, 'friends', '', 'view', ?, ?)").bind(person.id, person.id, now),
  ]);
}

export interface MarkChange {
  want?: boolean;
  done?: boolean;
  own?: boolean;
  /** Only from the status alias and Saved's add: the heart on the thing's item in Saved (plans/62 decision 6). */
  like?: boolean;
  private?: boolean;
}

/** What changed, for the activity log: the marks turned on. */
export type MarkResult = { marks: Marks; turnedOn: MarkKind[] };

/**
 * Sets and clears one person's want, done, and own on one thing. Done set
 * again counts another time; done clears want unless want is set in the same
 * change, and want can be set again after. `private` sets every mark on the
 * thing, and their hearts on it in any collection, to only-me, or back. A
 * like is not set here: it is a heart on an item (hearts/store).
 */
export async function setMarks(env: Env, viewer: Viewer, entityId: string, change: MarkChange): Promise<MarkResult> {
  const before = (await marksFor(env, viewer, [entityId])).get(entityId) ?? { ...NO_MARKS };
  const now = nowIso();
  const via = viewer.clientId === "session" || viewer.clientId === "personal" ? null : viewer.clientId;
  const visibility = (change.private ?? before.private) ? "me" : "inherit";
  const stmts: D1PreparedStatement[] = [];
  const put = (kind: MarkKind, attrs: Record<string, unknown>) =>
    stmts.push(
      env.DB.prepare(
        `INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, via_client_id, attrs, visibility, created_at, updated_at) VALUES (?, ?, ?, ?, 'entity', ?, ?, ?, ?, ?, ?)
         ON CONFLICT (from_id, to_id, kind, mark_key) WHERE mark_key IS NOT NULL DO UPDATE SET attrs = excluded.attrs, via_client_id = excluded.via_client_id, visibility = excluded.visibility, updated_at = excluded.updated_at`,
      ).bind(ulid(), kind, viewer.personId, entityId, viewer.personId, via, JSON.stringify(attrs), visibility, now, now),
    );
  const drop = (kind: MarkKind) => stmts.push(env.DB.prepare("DELETE FROM relation WHERE from_id = ? AND to_id = ? AND kind = ? AND to_kind = 'entity'").bind(viewer.personId, entityId, kind));
  const turnedOn: MarkKind[] = [];

  if (change.done === true) {
    put("done", { times: (before.done?.times ?? 0) + 1, last_at: now });
    turnedOn.push("done");
    if (change.want !== true && before.want) drop("want");
  } else if (change.done === false && before.done) drop("done");
  if (change.want === true && !before.want) {
    put("want", {});
    turnedOn.push("want");
  } else if (change.want === false && before.want) drop("want");
  if (change.own === true && !before.own) {
    put("own", {});
    turnedOn.push("own");
  } else if (change.own === false && before.own) drop("own");
  // Privacy alone: every mark on the thing follows, and the person's hearts on it wherever they were given.
  if (change.private !== undefined && change.private !== before.private) {
    stmts.push(env.DB.prepare(`UPDATE relation SET visibility = ? WHERE from_id = ? AND to_id = ? AND ${ENTITY_KINDS_SQL}`).bind(visibility, viewer.personId, entityId));
    stmts.push(
      env.DB.prepare(`UPDATE relation SET visibility = ? WHERE from_id = ? AND kind = 'like' AND to_kind = 'relation' AND json_extract(attrs, '$.part') IS NULL AND to_id IN (SELECT id FROM relation WHERE kind = 'member' AND to_id = ?)`).bind(
        visibility,
        viewer.personId,
        entityId,
      ),
    );
  }
  if (stmts.length) await env.DB.batch(stmts);
  const marks = (await marksFor(env, viewer, [entityId])).get(entityId) ?? { ...NO_MARKS };
  return { marks, turnedOn };
}

/**
 * The people whose marks the person may see (plans/25, plans/48): those who
 * added the person to their Friends and let friends see their marks. One
 * read of the social tables, before any mark is read.
 */
export async function friendsSharingMarks(env: Env, personId: string): Promise<string[]> {
  const rows = await env.DB.prepare("SELECT e.from_id FROM edge e JOIN person p ON p.id = e.from_id WHERE e.to_id = ? AND e.kind = 'friend' AND p.deleted_at IS NULL AND p.marks_visibility = 'friends'").bind(personId).all<{ from_id: string }>();
  return rows.results.map((r) => r.from_id);
}

/**
 * Which of these people marked the thing, and how, leaving out marks kept
 * private. A heart counts only where it was given in a collection the viewer
 * can open (plans/62, #223).
 */
export async function marksOnThing(env: Env, viewerId: string, entityId: string, people: string[]): Promise<Map<string, MarkKind[]>> {
  const out = new Map<string, MarkKind[]>();
  if (people.length === 0) return out;
  const open = openableBy("m.from_id", viewerId);
  const res = await env.DB.batch<{ from_id: string; kind: MarkKind }>(
    chunked(people, 2).flatMap((c) => {
      const list = c.map(() => "?").join(", ");
      return [
        env.DB.prepare(`SELECT from_id, kind FROM relation WHERE to_id = ? AND ${ENTITY_KINDS_SQL} AND visibility = 'inherit' AND from_id IN (${list})`).bind(entityId, ...c),
        env.DB.prepare(
          `SELECT DISTINCT h.from_id AS from_id, 'like' AS kind FROM relation h JOIN relation m ON m.id = h.to_id AND m.kind = 'member'
            WHERE m.to_id = ? AND ${THING_HEART} AND h.visibility = 'inherit' AND h.from_id IN (${list}) AND ${open.sql}`,
        ).bind(entityId, ...c, ...open.binds),
      ];
    }),
  );
  for (const r of res.flatMap((x) => x.results)) out.set(r.from_id, [...(out.get(r.from_id) ?? []), r.kind]);
  return out;
}

/**
 * The things a person hearted (plans/62 decision 6): through their hearts on
 * items, in collections the viewer can open, things only, never a comment, a
 * collection, or a part. Someone else's are those they share: not kept private
 * and not from a person who set their marks to Only me.
 */
export async function likedThings(env: Env, personId: string, viewerId: string): Promise<Set<string>> {
  const open = openableBy("m.from_id", viewerId);
  const others = personId === viewerId ? "" : "AND h.visibility = 'inherit' AND NOT EXISTS (SELECT 1 FROM person p WHERE p.id = h.from_id AND p.marks_visibility = 'me')";
  const rows = await env.DB.prepare(
    `SELECT DISTINCT m.to_id AS to_id FROM relation h JOIN relation m ON m.id = h.to_id AND m.kind = 'member'
      WHERE h.from_id = ? AND ${THING_HEART} AND m.to_id IS NOT NULL ${others} AND ${open.sql}`,
  )
    .bind(personId, ...open.binds)
    .all<{ to_id: string }>();
  return new Set(rows.results.map((r) => r.to_id));
}
