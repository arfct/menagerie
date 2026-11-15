import type { Env } from "../../workers/env";
import { roleAtLeast } from "../access/roleFor";
import type { Viewer } from "../auth/viewer";
import { collectionRole, deleteCollectionStatements, getCollection, ITEMS_OF, parseBody, sectionsOf, touch, uniqueSlug, type CollectionRow } from "../collections/store";
import { nowIso } from "../db/ids";

// Recently deleted (plans/62, decision 4): deleting a collection or removing
// an item moves its rows into `trash` and `trash_row` (migration 0025) for
// RECENTLY_DELETED_DAYS. The rows leave their tables, so nothing reads them
// until a restore copies them back. A purge, in the web app or by the daily
// cron past the window, drops them for good; no agent tool purges.

export const RECENTLY_DELETED_DAYS = 30;
const DAY_MS = 86_400_000;

/** The tables a snapshot may hold rows of; trash_row.tbl is checked against the same list. */
type Table = "entity" | "relation" | "access_grant" | "link_token" | "pending_grant" | "access_request";

export interface TrashRow {
  id: string;
  kind: "collection" | "item";
  person_id: string;
  owner_id: string;
  collection_id: string;
  entity_id: string | null;
  title: string | null;
  deleted_at: string;
}

interface Column {
  name: string;
  notnull: number;
  dflt_value: string | null;
}

// Read from the schema once per isolate, so a column a later migration adds is carried without a change here.
const columnCache = new Map<Table, Column[]>();

async function columnsOf(env: Env, table: Table): Promise<Column[]> {
  const known = columnCache.get(table);
  if (known) return known;
  const res = await env.DB.prepare(`PRAGMA table_info(${table})`).all<Column>();
  const cols = res.results.map((c) => ({ name: c.name, notnull: c.notnull, dflt_value: c.dflt_value }));
  if (cols.length === 0) throw new Error(`no columns for ${table}`);
  columnCache.set(table, cols);
  return cols;
}

/** INSERT ... SELECT that copies the rows `where` picks into trash_row under the trash id `trashId` (an SQL expression over the row). */
async function snapshot(env: Env, table: Table, trashId: string, where: string, binds: unknown[]): Promise<D1PreparedStatement> {
  const cols = await columnsOf(env, table);
  const object = cols.map((c) => `'${c.name}', "${c.name}"`).join(", ");
  return env.DB.prepare(`INSERT INTO trash_row (trash_id, tbl, data) SELECT ${trashId}, '${table}', json_object(${object}) FROM ${table} WHERE ${where}`).bind(...binds);
}

/**
 * INSERT that puts a trash entry's rows of one table back; a column the
 * snapshot predates takes its default. A relation already back (the thing
 * was added again meanwhile) is skipped; the collection row itself must go
 * in, so a conflict there fails the restore.
 */
async function putBack(env: Env, table: Table, trashId: string): Promise<D1PreparedStatement> {
  const cols = await columnsOf(env, table);
  const values = cols.map((c) => (c.dflt_value !== null ? `CASE WHEN json_type(data, '$.${c.name}') IS NULL THEN ${c.dflt_value} ELSE json_extract(data, '$.${c.name}') END` : `json_extract(data, '$.${c.name}')`));
  return env.DB.prepare(
    `INSERT${table === "entity" ? "" : " OR IGNORE"} INTO ${table} (${cols.map((c) => `"${c.name}"`).join(", ")}) SELECT ${values.join(", ")} FROM trash_row WHERE trash_id = ? AND tbl = '${table}' ORDER BY seq`,
  ).bind(trashId);
}

function cutoff(now = Date.now()): string {
  return new Date(now - RECENTLY_DELETED_DAYS * DAY_MS).toISOString();
}

/** When an entry deleted at `deletedAt` is purged. */
export function purgeAt(deletedAt: string): string {
  return new Date(Date.parse(deletedAt) + RECENTLY_DELETED_DAYS * DAY_MS).toISOString();
}

/** Moves a collection, its items, its sharing, and its link to Recently deleted. */
export async function trashCollection(env: Env, viewer: Viewer, row: CollectionRow): Promise<void> {
  const id = row.id;
  const resource = "resource_kind = 'entity' AND resource_id = ?";
  await env.DB.batch([
    env.DB.prepare("INSERT INTO trash (id, kind, person_id, owner_id, collection_id, entity_id, title, deleted_at) VALUES (?, 'collection', ?, ?, ?, NULL, ?, ?)").bind(
      id,
      viewer.personId,
      row.owner_id,
      id,
      parseBody(row).title ?? row.title,
      nowIso(),
    ),
    await snapshot(env, "entity", "?", "id = ?", [id, id]),
    await snapshot(env, "relation", "?", "from_id = ? OR (to_id = ? AND to_kind = 'entity')", [id, id, id]),
    // Hearts on its items (0026) and comments on them, which deleteCollectionStatements drops.
    await snapshot(env, "relation", "?", `to_kind = 'relation' AND to_id IN (SELECT id FROM relation WHERE ${ITEMS_OF})`, [id, id]),
    await snapshot(env, "access_grant", "?", resource, [id, id]),
    await snapshot(env, "link_token", "?", resource, [id, id]),
    await snapshot(env, "pending_grant", "?", resource, [id, id]),
    await snapshot(env, "access_request", "?", resource, [id, id]),
    ...deleteCollectionStatements(env, id),
  ]);
}

/** Moves items of one collection, with the comments and hearts on them, to Recently deleted; returns how many went. */
export async function trashItems(env: Env, viewer: Viewer, collection: CollectionRow, itemIds: string[]): Promise<number> {
  const unique = [...new Set(itemIds)];
  let removed = 0;
  const now = nowIso();
  // Each statement binds the collection, the person, and the ids; 90 ids keeps it under D1's 100.
  for (let i = 0; i < unique.length; i += 90) {
    const batch = unique.slice(i, i + 90);
    const marks = batch.map(() => "?").join(", ");
    const members = `kind = 'member' AND from_id = ? AND id IN (${marks})`;
    const res = await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO trash (id, kind, person_id, owner_id, collection_id, entity_id, title, deleted_at)
         SELECT r.id, 'item', ?, ?, r.from_id, r.to_id, e.title, ? FROM relation r LEFT JOIN entity e ON e.id = r.to_id
          WHERE r.kind = 'member' AND r.from_id = ? AND r.id IN (${marks})`,
      ).bind(viewer.personId, collection.owner_id, now, collection.id, ...batch),
      await snapshot(env, "relation", "id", members, [collection.id, ...batch]),
      await snapshot(env, "relation", "to_id", `to_kind = 'relation' AND to_id IN (SELECT id FROM relation WHERE ${members})`, [collection.id, ...batch]),
      env.DB.prepare(`DELETE FROM relation WHERE to_kind = 'relation' AND to_id IN (SELECT id FROM relation WHERE ${members})`).bind(collection.id, ...batch),
      env.DB.prepare(`DELETE FROM relation WHERE ${members} RETURNING id`).bind(collection.id, ...batch),
    ]);
    // Counted from RETURNING: D1's meta.changes includes the search index's trigger writes (migration 0030).
    removed += res[4]?.results.length ?? 0;
  }
  if (removed) await touch(env, collection.id);
  return removed;
}

/** One entry the viewer may see: one they deleted, or one from a collection they own, inside the window. */
export async function trashEntry(env: Env, viewer: Viewer, id: string): Promise<TrashRow | null> {
  const t = await env.DB.prepare("SELECT * FROM trash WHERE id = ? AND deleted_at >= ?").bind(id, cutoff()).first<TrashRow>();
  if (!t || (t.person_id !== viewer.personId && t.owner_id !== viewer.personId)) return null;
  return t;
}

export interface Deleted {
  id: string;
  kind: "collection" | "item";
  title: string | null;
  entity_id: string | null;
  collection: { id: string; title: string | null; deleted: boolean };
  count: number | null;
  deleted_at: string;
  purge_at: string;
}

/** Recently deleted, newest first. */
export async function listTrash(env: Env, viewer: Viewer): Promise<Deleted[]> {
  const rows = await env.DB.prepare(
    `SELECT t.*, coalesce(c.title, ct.title) AS collection_title, c.id IS NULL AS collection_deleted,
            CASE WHEN t.kind = 'collection' THEN (SELECT count(*) FROM trash_row r WHERE r.trash_id = t.id AND r.tbl = 'relation' AND json_extract(r.data, '$.kind') = 'member' AND json_extract(r.data, '$.from_id') = t.id) END AS item_count
       FROM trash t
       LEFT JOIN entity c ON c.id = t.collection_id
       LEFT JOIN trash ct ON ct.id = t.collection_id AND ct.kind = 'collection'
      WHERE (t.person_id = ? OR t.owner_id = ?) AND t.deleted_at >= ?
      ORDER BY t.deleted_at DESC, t.id DESC LIMIT 500`,
  )
    .bind(viewer.personId, viewer.personId, cutoff())
    .all<TrashRow & { collection_title: string | null; collection_deleted: number; item_count: number | null }>();
  return rows.results.map((r) => ({
    id: r.id,
    kind: r.kind,
    title: r.title,
    entity_id: r.entity_id,
    collection: { id: r.collection_id, title: r.kind === "collection" ? r.title : r.collection_title, deleted: Boolean(r.collection_deleted) },
    count: r.item_count ?? null,
    deleted_at: r.deleted_at,
    purge_at: purgeAt(r.deleted_at),
  }));
}

export type RestoreResult = { ok: true; kind: "collection" | "item"; collection_id: string; entity_id: string | null } | { ok: false; status: 403 | 404 | 409; message: string };

/** Puts an entry back where it was; a collection whose address was taken meanwhile gets a new one. */
export async function restoreTrash(env: Env, viewer: Viewer, id: string): Promise<RestoreResult> {
  const t = await trashEntry(env, viewer, id);
  if (!t) return { ok: false, status: 404, message: "Nothing in Recently deleted by that id" };
  const tables = await env.DB.prepare("SELECT DISTINCT tbl FROM trash_row WHERE trash_id = ?").bind(id).all<{ tbl: Table }>();
  const stmts: D1PreparedStatement[] = [];
  // Entity rows first, so the collection exists before what hangs off it.
  for (const tbl of tables.results.map((r) => r.tbl).sort((a, b) => Number(b === "entity") - Number(a === "entity"))) stmts.push(await putBack(env, tbl, id));
  let collection: CollectionRow | null = null;
  if (t.kind === "item") {
    collection = await getCollection(env, t.collection_id);
    if (!collection) return { ok: false, status: 409, message: "Its collection is deleted; restore the collection first" };
    if (!roleAtLeast(await collectionRole(env, viewer, collection), "edit")) return { ok: false, status: 403, message: "Needs edit on the collection" };
  } else {
    const entity = await env.DB.prepare("SELECT json_extract(data, '$.owner_id') AS owner_id, json_extract(json_extract(data, '$.body'), '$.slug') AS slug FROM trash_row WHERE trash_id = ? AND tbl = 'entity'")
      .bind(id)
      .first<{ owner_id: string; slug: string | null }>();
    if (!entity) return { ok: false, status: 404, message: "Nothing in Recently deleted by that id" };
    if (entity.slug) {
      const slug = await uniqueSlug(env, entity.owner_id, entity.slug, id);
      // The body is JSON text inside the snapshot; `|| ''` keeps it text rather than a nested object.
      if (slug !== entity.slug) {
        stmts.unshift(env.DB.prepare("UPDATE trash_row SET data = json_set(data, '$.body', json_set(json_extract(data, '$.body'), '$.slug', ?) || '') WHERE trash_id = ? AND tbl = 'entity'").bind(slug, id));
      }
    }
  }
  stmts.push(env.DB.prepare("DELETE FROM trash_row WHERE trash_id = ?").bind(id), env.DB.prepare("DELETE FROM trash WHERE id = ?").bind(id));
  await env.DB.batch(stmts);
  if (collection) {
    // A section removed since the item went: the item comes back in the first one.
    const live = new Set(sectionsOf(parseBody(collection)).map((s) => s.id));
    const back = await env.DB.prepare("SELECT section FROM relation WHERE id = ?").bind(id).first<{ section: string | null }>();
    if (back?.section && !live.has(back.section)) await env.DB.prepare("UPDATE relation SET section = NULL WHERE id = ?").bind(id).run();
    await touch(env, collection.id);
  }
  return { ok: true, kind: t.kind, collection_id: t.collection_id, entity_id: t.entity_id };
}

/** Drops entries and what they hold, for good. */
function purgeStatements(env: Env, where: string, binds: unknown[]): D1PreparedStatement[] {
  return [
    env.DB.prepare(`DELETE FROM trash_row WHERE trash_id IN (SELECT id FROM trash WHERE ${where})`).bind(...binds),
    env.DB.prepare(`DELETE FROM trash WHERE ${where}`).bind(...binds),
  ];
}

/** Purges one entry; a collection's removed items go with it, since they can no longer come back. */
export async function purgeTrash(env: Env, viewer: Viewer, id: string): Promise<boolean> {
  const t = await trashEntry(env, viewer, id);
  if (!t) return false;
  const where = t.kind === "collection" ? "id = ? OR (kind = 'item' AND collection_id = ?)" : "id = ?";
  await env.DB.batch(purgeStatements(env, where, t.kind === "collection" ? [id, id] : [id]));
  return true;
}

/** Empties the viewer's Recently deleted: what they deleted and what was removed from collections they own. */
export async function emptyTrash(env: Env, viewer: Viewer): Promise<void> {
  await env.DB.batch([
    // Items whose collection goes now, whoever removed them.
    ...purgeStatements(env, "kind = 'item' AND collection_id IN (SELECT id FROM trash WHERE kind = 'collection' AND (person_id = ? OR owner_id = ?))", [viewer.personId, viewer.personId]),
    ...purgeStatements(env, "person_id = ? OR owner_id = ?", [viewer.personId, viewer.personId]),
  ]);
}

/**
 * Every entry naming the person, and every removed item holding one of their
 * personal-scope things, which goes with the account (plans/62, 1.7) and so
 * could not come back; for account deletion, before the things go.
 */
export function purgePersonStatements(env: Env, personId: string): D1PreparedStatement[] {
  return [
    ...purgeStatements(env, "kind = 'item' AND entity_id IN (SELECT id FROM entity WHERE scope = ?)", [personId]),
    ...purgeStatements(env, "person_id = ? OR owner_id = ?", [personId, personId]),
  ];
}

/** The cron's part (plans/62, item 6.2): entries past the window, and items whose collection is gone for good. */
export async function purgeExpired(env: Env, now = Date.now()): Promise<number> {
  const before = cutoff(now);
  const res = await env.DB.batch([
    ...purgeStatements(env, "deleted_at < ?", [before]),
    ...purgeStatements(env, "kind = 'item' AND collection_id NOT IN (SELECT id FROM entity) AND collection_id NOT IN (SELECT id FROM trash WHERE kind = 'collection')", []),
  ]);
  return (res[1]?.meta.changes ?? 0) + (res[3]?.meta.changes ?? 0);
}
