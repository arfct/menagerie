import { collectionIdPath, titleSlug } from "../slug";
import type { Env } from "../../workers/env";
import { readLinkToken, storeLinkToken } from "../access/linkToken";
import { roleFor, type Role } from "../access/roleFor";
import { getPerson } from "../auth/people";
import type { Viewer } from "../auth/viewer";
import { chunked, isUniqueViolation, placeholders } from "../db/d1";
import { nowIso, secret, sha256Hex, ulid } from "../db/ids";
import { isPersonalRow, isProfileRow } from "../entities/access";
import { getEntity, putEntity, readBytes, type EntityRow } from "../entities/store";
import { LIST_MEDIA_TYPE } from "../entities/types";

// Collections are entities of the list media type with the kind in subtype
// and {title, description, ...} in the body. Membership, statuses, notes,
// follows, and provenance are relation rows (plans/02, amended step 0).

export type CollectionKind = "list" | "ranked" | "saved" | "setup";
export type Status = "been" | "want" | "recommend" | "own";

/** How the collection's items show, over the type's defaults (plans/20). */
export interface DisplayOverride {
  view?: "list" | "grid" | "many" | "ranked";
  preview?: "image" | "text" | "icon" | "none";
  align?: "center" | "top-left";
  frame?: boolean;
  caption?: "start" | "center";
  ratio?: "1 / 1" | "4 / 5" | "3 / 2";
}

export interface CollectionBody {
  title: string;
  /** Readable address under the owner's handle (plans/10). Always present after ensureSlug. */
  slug?: string | null;
  default_view?: "list" | "grid" | "map" | "ranked" | null;
  /** The order items open in; null or absent is hand order. */
  default_sort?: ItemSort | null;
  description?: string | null;
  cover_entity_id?: string | null;
  region?: string | null;
  item_type?: string | null;
  /** The schema.org type for JSON-LD items when declared (plans/15). */
  item_subtype?: string | null;
  category?: string | null;
  /** The tier rankings here take without asking (plans/54). */
  rank_tier?: "liked" | "fine" | "disliked" | null;
  display?: DisplayOverride | null;
  /** The sections, in order (plans/30). Absent or empty: one default section whose header is `description` and whose view is `default_view`. */
  sections?: Section[] | null;
}

/** A section of a collection (plans/30): a markdown header, then its things, shown its own way. The first is the default section. */
export interface Section {
  /** Short, random, stable: the anchor on the page and the value in a member's `section`. */
  id: string;
  header?: string | null;
  view?: "list" | "grid" | "map" | "many" | "ranked" | "stack" | null;
  display?: DisplayOverride | null;
  item_type?: string | null;
  item_subtype?: string | null;
}

/** The sections as the reader sees them: always at least one. With no array, the one default section is made from the description and default view, with no id. */
export function sectionsOf(body: CollectionBody): Section[] {
  const list = (body.sections ?? []).filter((s) => s && typeof s.id === "string" && s.id);
  if (list.length > 0) return list;
  return [{ id: "", header: body.description ?? null, view: body.default_view ?? null }];
}

/** The first section's header as the collection's one-line description: its first paragraph, as plain text, cut at 280. */
export function descriptionOf(body: CollectionBody): string | null {
  const header = sectionsOf(body)[0]!.header ?? "";
  const para = header.split(/\n\s*\n/).map((p) => p.trim()).find(Boolean) ?? "";
  const plain = para.replace(/^#{1,6}\s+/gm, "").replace(/[*_`~]+/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/\s+/g, " ").trim();
  if (!plain) return null;
  return plain.length > 280 ? `${plain.slice(0, 279).trimEnd()}…` : plain;
}

/** A short section id: six characters of base32, as `s-k3f9mz`, for an anchor that reads. */
export function newSectionId(): string {
  return `s-${secret(4).replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 6).padEnd(6, "x")}`;
}

/**
 * Sections as written (plans/30): each gets an id when it lacks one, ids
 * stay unique, and a `description` given alongside becomes the first
 * header when that is empty. With sections present, `description` is not
 * stored apart from them.
 */
export function normalizeSections(input: Partial<CollectionBody>): Partial<CollectionBody> {
  if (!Array.isArray(input.sections) || input.sections.length === 0) return input;
  const seen = new Set<string>();
  const sections: Section[] = input.sections.map((sec) => {
    let id = typeof sec.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(sec.id) ? sec.id : "";
    while (!id || seen.has(id)) id = newSectionId();
    seen.add(id);
    return { ...sec, id };
  });
  const { description, ...rest } = input;
  if (description && !sections[0]!.header) sections[0] = { ...sections[0]!, header: description };
  return { ...rest, sections };
}

/** A section id for a member column: the default section is stored as null, whether addressed by "" or by the first section's id. */
export function sectionColumn(body: CollectionBody, section: string | null | undefined): string | null {
  if (!section) return null;
  const list = sectionsOf(body);
  return section === list[0]!.id ? null : section;
}

/** The section id a member reports: the first section's id (or "" with no array) for a null column. */
export function sectionIdOf(body: CollectionBody, column: string | null): string {
  const list = sectionsOf(body);
  return column === null || !list.some((s) => s.id === column) ? list[0]!.id : column;
}

/**
 * A SQL expression giving each member's section index in the collection's order, with the binds it needs. Unknown and null sections are the default.
 * The ids go in as one JSON array, one bind however many sections there are: D1 refuses a statement with more than 100 bound parameters, and hand
 * order's resume uses this three times.
 */
function sectionIndexSql(body: CollectionBody, prefix = ""): { sql: string; binds: (string | number)[] } {
  const ids = sectionsOf(body).map((s) => s.id).filter(Boolean);
  // Not a bare literal: SQLite reads `ORDER BY 0` as a column number. Of the id, never null, so the product is 0 and not null.
  if (ids.length === 0) return { sql: `0 * length(${prefix}id)`, binds: [] };
  return { sql: `coalesce((SELECT CAST(j.key AS INTEGER) FROM json_each(?) j WHERE j.value = ${prefix}section), 0)`, binds: [JSON.stringify(ids)] };
}

export interface CollectionRow extends EntityRow {
  subtype: CollectionKind;
}

export function parseBody(row: EntityRow): CollectionBody {
  try {
    return JSON.parse(row.body ?? "{}") as CollectionBody;
  } catch {
    return { title: row.title ?? "" };
  }
}

export interface RelationRow {
  id: string;
  kind: string;
  from_id: string;
  to_id: string | null;
  to_kind: "entity" | "relation";
  author_id: string;
  via_client_id: string | null;
  /** The section the member is in (plans/30); null is the default section. */
  section: string | null;
  position: number | null;
  attrs: string | null;
  visibility: "inherit" | "me";
  created_at: string;
  updated_at: string;
}

export function attrsOf<T = Record<string, unknown>>(r: RelationRow): T {
  try {
    return JSON.parse(r.attrs ?? "{}") as T;
  } catch {
    return {} as T;
  }
}

function viaOf(viewer: Viewer): string | null {
  return viewer.clientId === "session" || viewer.clientId === "personal" ? null : viewer.clientId;
}

// ---------------------------------------------------------------- slugs

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,78}[a-z0-9]$|^[a-z0-9]$/;

/** A slug from a title: lowercase ASCII words joined by hyphens, at most 80 characters. */
export function slugify(title: string): string {
  return titleSlug(title, 80) || "list";
}

export function isSlug(s: string): boolean {
  return SLUG_RE.test(s);
}

/** True when `slug` is free for this owner, ignoring `exceptId`'s own slug and its redirects. */
async function slugTaken(env: Env, ownerId: string, slug: string, exceptId?: string): Promise<boolean> {
  const row = await env.DB.prepare(
    "SELECT id FROM entity WHERE media_type = ? AND owner_id = ? AND json_extract(body, '$.slug') = ? AND deleted_at IS NULL",
  )
    .bind(LIST_MEDIA_TYPE, ownerId, slug)
    .first<{ id: string }>();
  if (row && row.id !== exceptId) return true;
  const redirect = await env.DB.prepare("SELECT entity_id FROM slug_redirect WHERE owner_id = ? AND old_slug = ?").bind(ownerId, slug).first<{ entity_id: string }>();
  return Boolean(redirect && redirect.entity_id !== exceptId);
}

/** `base`, or `base-2`, `base-3`, ... until one is free for the owner. */
export async function uniqueSlug(env: Env, ownerId: string, base: string, exceptId?: string): Promise<string> {
  const root = slugify(base);
  if (!(await slugTaken(env, ownerId, root, exceptId))) return root;
  for (let n = 2; n < 1000; n++) {
    const candidate = `${root.slice(0, 80 - String(n).length - 1)}-${n}`;
    if (!(await slugTaken(env, ownerId, candidate, exceptId))) return candidate;
  }
  return `${root.slice(0, 60)}-${ulid().slice(-6).toLowerCase()}`;
}

/** Collections made before slugs existed get one on first read. */
export async function ensureSlug(env: Env, row: CollectionRow): Promise<string> {
  const body = parseBody(row);
  if (body.slug) return body.slug;
  const slug = await uniqueSlug(env, row.owner_id, row.subtype === "saved" ? "saved" : body.title, row.id);
  const text = JSON.stringify({ ...body, slug });
  await env.DB.prepare("UPDATE entity SET body = ?, size = ? WHERE id = ?").bind(text, text.length, row.id).run();
  row.body = text;
  return slug;
}

/** Changes the slug and keeps the old one redirecting; returns the row. */
export async function setSlug(env: Env, row: CollectionRow, slug: string): Promise<CollectionRow> {
  const body = parseBody(row);
  if (body.slug === slug) return row;
  if (await slugTaken(env, row.owner_id, slug, row.id)) throw new Error("slug_taken");
  const text = JSON.stringify({ ...body, slug });
  const stmts = [env.DB.prepare("UPDATE entity SET body = ?, size = ?, updated_at = ? WHERE id = ?").bind(text, text.length, nowIso(), row.id)];
  // A slug this collection once held is freed; one it is reclaiming is dropped from redirects.
  stmts.push(env.DB.prepare("DELETE FROM slug_redirect WHERE owner_id = ? AND old_slug = ?").bind(row.owner_id, slug));
  if (body.slug) stmts.push(env.DB.prepare("INSERT OR REPLACE INTO slug_redirect (owner_id, old_slug, entity_id, created_at) VALUES (?, ?, ?, ?)").bind(row.owner_id, body.slug, row.id, nowIso()));
  await env.DB.batch(stmts);
  return (await getCollection(env, row.id))!;
}

/**
 * Hands a collection to another person. The slug moves with it (suffixed when
 * the new owner already uses it), the old address keeps redirecting, the new
 * owner's grant is dropped (the owner needs none), and the old owner stays on
 * as admin, which they can remove themselves.
 */
export async function transferOwnership(env: Env, viewer: Viewer, row: CollectionRow, newOwnerId: string): Promise<CollectionRow> {
  const oldOwnerId = row.owner_id;
  const body = parseBody(row);
  const oldSlug = body.slug ?? (await ensureSlug(env, row));
  const slug = (await slugTaken(env, newOwnerId, oldSlug, row.id)) ? await uniqueSlug(env, newOwnerId, oldSlug, row.id) : oldSlug;
  const text = JSON.stringify({ ...parseBody(row), slug });
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare("UPDATE entity SET owner_id = ?, body = ?, size = ?, updated_at = ? WHERE id = ?").bind(newOwnerId, text, text.length, now, row.id),
    env.DB.prepare("INSERT OR REPLACE INTO slug_redirect (owner_id, old_slug, entity_id, created_at) VALUES (?, ?, ?, ?)").bind(oldOwnerId, oldSlug, row.id, now),
    env.DB.prepare("DELETE FROM access_grant WHERE resource_kind = 'entity' AND resource_id = ? AND principal_kind = 'person' AND principal_id = ?").bind(row.id, newOwnerId),
    env.DB.prepare(
      `INSERT INTO access_grant (resource_kind, resource_id, principal_kind, principal_id, role, granted_by, created_at) VALUES ('entity', ?, 'person', ?, 'admin', ?, ?)
       ON CONFLICT (resource_kind, resource_id, principal_kind, principal_id) DO UPDATE SET role = excluded.role, granted_by = excluded.granted_by`,
    ).bind(row.id, oldOwnerId, viewer.personId, now),
  ]);
  return (await getCollection(env, row.id))!;
}

/** A collection by owner and slug, following slug redirects. */
export async function collectionBySlug(env: Env, ownerId: string, slug: string): Promise<CollectionRow | null> {
  const row = await env.DB.prepare(
    "SELECT * FROM entity WHERE media_type = ? AND owner_id = ? AND json_extract(body, '$.slug') = ? AND deleted_at IS NULL",
  )
    .bind(LIST_MEDIA_TYPE, ownerId, slug)
    .first<CollectionRow>();
  if (row) return row;
  const redirect = await env.DB.prepare("SELECT entity_id FROM slug_redirect WHERE owner_id = ? AND old_slug = ?").bind(ownerId, slug).first<{ entity_id: string }>();
  return redirect ? getCollection(env, redirect.entity_id) : null;
}

export async function createCollection(env: Env, viewer: Viewer, kind: CollectionKind, input: CollectionBody): Promise<CollectionRow> {
  const id = ulid();
  const now = nowIso();
  const slug = await uniqueSlug(env, viewer.personId, input.slug ?? (kind === "saved" ? "saved" : input.title));
  const body = { ...(normalizeSections(input) as CollectionBody), slug };
  const text = JSON.stringify(body);
  await env.DB.prepare(
    `INSERT INTO entity (id, media_type, subtype, content_hash, scope, body, size, title, owner_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, LIST_MEDIA_TYPE, kind, id, id, text, text.length, body.title, viewer.personId, now, now)
    .run();
  return (await getCollection(env, id))!;
}

export async function getCollection(env: Env, id: string): Promise<CollectionRow | null> {
  const row = await getEntity(env, id);
  return row && row.media_type === LIST_MEDIA_TYPE ? (row as CollectionRow) : null;
}

export async function updateCollectionBody(env: Env, row: CollectionRow, patch: Partial<CollectionBody>): Promise<CollectionRow> {
  const before = parseBody(row);
  let change = normalizeSections(patch);
  // A description written to a collection that has sections is its first header (plans/30).
  if ("description" in change && !("sections" in change) && (before.sections?.length ?? 0) > 0) {
    const { description, ...rest } = change;
    change = { ...rest, sections: before.sections!.map((sec, i) => (i === 0 ? { ...sec, header: description ?? null } : sec)) };
  }
  const body = { ...before, ...change };
  const text = JSON.stringify(body);
  await env.DB.prepare("UPDATE entity SET body = ?, size = ?, title = ?, updated_at = ? WHERE id = ?").bind(text, text.length, body.title, nowIso(), row.id).run();
  return (await getCollection(env, row.id))!;
}

export async function touch(env: Env, collectionId: string): Promise<void> {
  await env.DB.prepare("UPDATE entity SET updated_at = ? WHERE id = ?").bind(nowIso(), collectionId).run();
}

/** The person's implicit Saved collection, created on first use (plans/04). */
export async function savedFor(env: Env, viewer: Viewer): Promise<CollectionRow> {
  const find = () =>
    env.DB.prepare("SELECT * FROM entity WHERE media_type = ? AND subtype = 'saved' AND owner_id = ? AND deleted_at IS NULL")
      .bind(LIST_MEDIA_TYPE, viewer.personId)
      .first<CollectionRow>();
  const existing = await find();
  if (existing) return existing;
  try {
    return await createCollection(env, viewer, "saved", { title: "Saved" });
  } catch (err) {
    // Two first saves at once both find no Saved; the slug index lets one
    // create it, and the other uses that row.
    const raced = isUniqueViolation(err) ? await find() : null;
    if (raced) return raced;
    throw err;
  }
}

/** The rows a collection takes with it; Recently deleted snapshots the same rows first (src/trash/store.ts). */
/** A collection's item rows, for `relation` subqueries binding the collection id once. */
export const ITEMS_OF = "kind = 'member' AND from_id = ?";

export function deleteCollectionStatements(env: Env, id: string): D1PreparedStatement[] {
  return [
    // What hangs off its items (hearts since 0026, and comments) goes with them, before the items do.
    env.DB.prepare(`DELETE FROM relation WHERE to_kind = 'relation' AND to_id IN (SELECT id FROM relation WHERE ${ITEMS_OF})`).bind(id),
    env.DB.prepare("DELETE FROM relation WHERE from_id = ? OR (to_id = ? AND to_kind = 'entity')").bind(id, id),
    env.DB.prepare("DELETE FROM access_grant WHERE resource_kind = 'entity' AND resource_id = ?").bind(id),
    env.DB.prepare("DELETE FROM link_token WHERE resource_kind = 'entity' AND resource_id = ?").bind(id),
    env.DB.prepare("DELETE FROM pending_grant WHERE resource_kind = 'entity' AND resource_id = ?").bind(id),
    env.DB.prepare("DELETE FROM access_request WHERE resource_kind = 'entity' AND resource_id = ?").bind(id),
    env.DB.prepare("DELETE FROM entity WHERE id = ?").bind(id),
  ];
}

/** Deletes a collection for good, with no stop in Recently deleted; for account deletion. */
export async function deleteCollection(env: Env, id: string): Promise<void> {
  await env.DB.batch(deleteCollectionStatements(env, id));
}

// ---------------------------------------------------------------- members

export async function memberOf(env: Env, collectionId: string, entityId: string): Promise<RelationRow | null> {
  return env.DB.prepare("SELECT * FROM relation WHERE kind = 'member' AND from_id = ? AND to_id = ?").bind(collectionId, entityId).first<RelationRow>();
}

export async function memberById(env: Env, collectionId: string, itemId: string): Promise<RelationRow | null> {
  return env.DB.prepare("SELECT * FROM relation WHERE kind = 'member' AND from_id = ? AND id = ?").bind(collectionId, itemId).first<RelationRow>();
}

/** What a collection holds, by type, most first (plans/15). Its sum is the member count. */
export async function typeCounts(env: Env, collectionId: string): Promise<{ media_type: string; subtype: string | null; count: number }[]> {
  const r = await env.DB.prepare(
    `SELECT e.media_type, e.subtype, count(*) AS count
       FROM relation r JOIN entity e ON e.id = r.to_id
      WHERE r.kind = 'member' AND r.from_id = ?
      GROUP BY e.media_type, e.subtype
      ORDER BY count DESC, e.media_type, e.subtype`,
  )
    .bind(collectionId)
    .all<{ media_type: string; subtype: string | null; count: number }>();
  return r.results;
}

export async function memberCount(env: Env, collectionId: string, section?: string | null): Promise<number> {
  const scoped = section === undefined ? "" : ` AND ${sectionCond(section)}`;
  const r = await env.DB.prepare(`SELECT count(*) AS n FROM relation WHERE kind = 'member' AND from_id = ?${scoped}`).bind(collectionId, ...(section === undefined ? [] : sectionBinds(section))).first<{ n: number }>();
  return r?.n ?? 0;
}

/**
 * The order a collection's items come in: by hand (their positions, the
 * default), newest added first, most recently changed first, or by name.
 */
/** Rank orders (plans/54): the viewer's own, the owner's (plain rank too), or everyone's. */
export type RankSort = "rank" | "rank_mine" | "rank_owner" | "rank_everyone";
export type KeyedSort = "added" | "updated" | "name";
export type ItemSort = "position" | KeyedSort | RankSort;
export const isRankSort = (s: unknown): s is RankSort => s === "rank" || s === "rank_mine" || s === "rank_owner" || s === "rank_everyone";

/**
 * Where a page of members ends (plans/24, 29): for hand order, the last
 * row's section, position, and id, the triple the list is ordered by; for
 * the other orders, the last row's sort value and id.
 */
export type MemberCursor = { section: string | null; position: number | null; id: string } | { sort: Exclude<ItemSort, "position">; value: string; id: string };

/** A rank order's page cursor: the offset into the computed order, since rank isn't a column. */
export function rankCursor(sort: RankSort, offset: number): string {
  return `k.${sort}.${btoa(JSON.stringify([String(offset), ""])).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

/** A member as `members` reads it: the relation, with the thing's name when the list is ordered by name. */
export type MemberRow = RelationRow & { sort_title?: string };

/** `"{section}:{position}:{id}"` for hand order, the section empty for the default and the position empty when null; `"k.{sort}.{value and id, encoded}"` for the others. */
export function encodeCursor(row: MemberRow, sort: ItemSort = "position"): string {
  if (sort === "position") return `${row.section ?? ""}:${row.position ?? ""}:${row.id}`;
  const value = sort === "added" ? "" : sort === "updated" ? row.updated_at : (row.sort_title ?? "");
  const bytes = new TextEncoder().encode(JSON.stringify([value, row.id]));
  return `k.${sort}.${btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

/** The place back from a cursor. Two parts, as cursors were before plans/30, read as the default section; a bare number, as before plans/24, as that position with no id. */
export function decodeCursor(cursor: string | undefined): MemberCursor | undefined {
  if (cursor === undefined || cursor === "") return undefined;
  const keyed = /^k\.(added|updated|name|rank|rank_mine|rank_owner|rank_everyone)\.([A-Za-z0-9_-]+)$/.exec(cursor);
  if (keyed) {
    try {
      const bin = atob(keyed[2]!.replace(/-/g, "+").replace(/_/g, "/"));
      const [value, id] = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)))) as [unknown, unknown];
      if (typeof value === "string" && typeof id === "string") return { sort: keyed[1] as Exclude<ItemSort, "position">, value, id };
    } catch {
      // Falls through to undefined.
    }
    return undefined;
  }
  const parts = cursor.split(":");
  if (parts.length === 1) {
    const n = Number(cursor);
    // "~" sorts after every ULID, so the row at that position is passed, as `position > ?` passed it.
    return Number.isFinite(n) ? { section: null, position: n, id: "~" } : undefined;
  }
  const [section, head, id] = parts.length === 2 ? [null, parts[0]!, parts[1]!] : [parts[0]! || null, parts[1]!, parts.slice(2).join(":")];
  const n = head === "" ? null : Number(head);
  if (n !== null && !Number.isFinite(n)) return undefined;
  return { section, position: n, id };
}

/** Each order's SQL: what it sorts by, and the rows after a cursor's value and id. */
const ITEM_ORDERS: Record<KeyedSort, { order: string; after: string; binds: (value: string, id: string) => unknown[] }> = {
  added: { order: "r.id DESC", after: "r.id < ?", binds: (_v, id) => [id] },
  updated: { order: "r.updated_at DESC, r.id DESC", after: "(r.updated_at < ? OR (r.updated_at = ? AND r.id < ?))", binds: (v, id) => [v, v, id] },
  name: { order: "sort_title COLLATE NOCASE, r.id", after: "(coalesce(e.title, '') COLLATE NOCASE > ? OR (coalesce(e.title, '') COLLATE NOCASE = ? AND r.id > ?))", binds: (v, id) => [v, v, id] },
};

export async function members(env: Env, row: CollectionRow, opts: { after?: MemberCursor; limit: number; tag?: string | null; sort?: ItemSort; section?: string | null }): Promise<MemberRow[]> {
  // A rank order is computed by the caller (plans/54); asked of this, it's hand order.
  const sort: "position" | KeyedSort = opts.sort && !isRankSort(opts.sort) ? opts.sort : "position";
  const body = parseBody(row);
  const idx = sectionIndexSql(body, "r.");
  // Ranked collections hold unslotted items with a null position; they list last within their section.
  const conds = ["r.kind = 'member'", "r.from_id = ?", `NOT EXISTS (SELECT 1 FROM entity t WHERE t.id = r.to_id AND NOT ${referenceHolds("r", "t", "?")})`];
  // Someone else's personal thing that its owner did not place here is not listed (plans/62, 1.4).
  const binds: unknown[] = [row.id, row.owner_id];
  if (opts.section !== undefined) {
    const col = sectionColumn(body, opts.section);
    conds.push(col === null ? "r.section IS NULL" : "r.section = ?");
    if (col !== null) binds.push(col);
  }
  if (opts.after) {
    if ("sort" in opts.after) {
      // A cursor from one order doesn't resume another; such a page starts over.
      if (opts.after.sort === sort && !isRankSort(opts.after.sort)) {
        conds.push(ITEM_ORDERS[opts.after.sort].after);
        binds.push(...ITEM_ORDERS[opts.after.sort].binds(opts.after.value, opts.after.id));
      }
    } else if (sort === "position") {
      // The rows after the triple in (section index, position IS NULL, position, id) order; a null position is the tail of its section.
      const afterSection = opts.after.section;
      const afterIdx = Math.max(0, sectionsOf(body).findIndex((s) => s.id === (afterSection ?? "")));
      const sameSection = opts.after.position === null ? "(r.position IS NULL AND r.id > ?)" : "(r.position > ? OR (r.position = ? AND r.id > ?) OR r.position IS NULL)";
      conds.push(`((${idx.sql}) > ? OR ((${idx.sql}) = ? AND ${sameSection}))`);
      binds.push(...idx.binds, afterIdx, ...idx.binds, afterIdx);
      if (opts.after.position === null) binds.push(opts.after.id);
      else binds.push(opts.after.position, opts.after.position, opts.after.id);
    }
  }
  const tag = opts.tag ? normalizeTags([opts.tag])[0] : null;
  if (tag) {
    conds.push("EXISTS (SELECT 1 FROM json_each(r.attrs, '$.tags') WHERE json_each.value = ?)");
    binds.push(tag);
  }
  // Hand order walks the sections in turn (plans/30); the other orders run across the whole collection.
  const order = sort === "position" ? `(${idx.sql}), r.position IS NULL, r.position, r.id` : ITEM_ORDERS[sort].order;
  const orderBinds = sort === "position" ? idx.binds : [];
  // The thing's name joins in only for the order that needs it.
  const join = sort === "name" ? "LEFT JOIN entity e ON e.id = r.to_id" : "";
  const select = sort === "name" ? "r.*, coalesce(e.title, '') AS sort_title" : "r.*";
  const rows = await env.DB.prepare(`SELECT ${select} FROM relation r ${join} WHERE ${conds.join(" AND ")} ORDER BY ${order} LIMIT ?`).bind(...binds, ...orderBinds, opts.limit).all<MemberRow>();
  return rows.results;
}

const sectionCond = (section: string | null) => (section === null ? "section IS NULL" : "section = ?");
const sectionBinds = (section: string | null) => (section === null ? [] : [section]);

async function lastPosition(env: Env, collectionId: string, section: string | null): Promise<number> {
  const r = await env.DB.prepare(`SELECT max(position) AS p FROM relation WHERE kind = 'member' AND from_id = ? AND ${sectionCond(section)}`).bind(collectionId, ...sectionBinds(section)).first<{ p: number | null }>();
  return r?.p ?? 0;
}

/** Positions for `count` new items placed after `afterItemId` (null: at the start; undefined: at the end) within a section (null: the default). */
export async function positionsAfter(env: Env, collectionId: string, afterItemId: string | null | undefined, count: number, section: string | null = null): Promise<number[]> {
  if (afterItemId === undefined) {
    const last = await lastPosition(env, collectionId, section);
    return Array.from({ length: count }, (_, i) => last + i + 1);
  }
  let lo: number;
  if (afterItemId === null) {
    const first = await env.DB.prepare(`SELECT min(position) AS p FROM relation WHERE kind = 'member' AND from_id = ? AND ${sectionCond(section)}`).bind(collectionId, ...sectionBinds(section)).first<{ p: number | null }>();
    lo = (first?.p ?? 1) - count - 1;
    return Array.from({ length: count }, (_, i) => lo + i + 1);
  }
  const anchor = await memberById(env, collectionId, afterItemId);
  if (!anchor) throw new Error("anchor_not_found");
  lo = anchor.position ?? 0;
  // After an anchor, the new items join the anchor's section.
  const next = await env.DB.prepare(`SELECT min(position) AS p FROM relation WHERE kind = 'member' AND from_id = ? AND ${sectionCond(anchor.section)} AND position > ?`).bind(collectionId, ...sectionBinds(anchor.section), lo).first<{ p: number | null }>();
  const hi = next?.p ?? lo + count + 1;
  const step = (hi - lo) / (count + 1);
  return Array.from({ length: count }, (_, i) => lo + step * (i + 1));
}

export interface NewMember {
  entityId: string;
  note?: string | null;
  tags?: string[] | null;
  source?: ItemSource | null;
  /** The item's own picture (plans/38), in place of the thing's shared one. */
  image?: string | null;
  /** The url of the thing's link whose picture is the item's (plans/65). */
  link?: string | null;
  /** Custom attributes on the item in this collection (plans/72). */
  metadata?: Metadata | null;
}

/**
 * What a viewer may place in a collection owned by `targetOwnerId`, for each
 * entity id (plans/62, 1.4). Shared records, collections, and the viewer's
 * own things go in as they are, and so does a personal-scope thing placed in
 * a collection its owner owns. Anyone else's personal-scope thing (a note, a
 * contact, a marble) is copied into the viewer's scope, a new row
 * derived_from the original, so revoking the viewer's access to the original
 * leaves nothing of it in their collections. A profile is never copied:
 * its id maps to null and the caller drops it. Unknown ids map to themselves.
 */
export async function placeable(env: Env, viewer: Viewer, targetOwnerId: string, entityIds: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>(entityIds.map((id) => [id, id]));
  const ids = [...new Set(entityIds)];
  for (const batch of chunked(ids, 1)) {
    if (batch.length === 0) continue;
    const rows = await env.DB.prepare(`SELECT * FROM entity WHERE id IN (${placeholders(batch.length, 1)}) AND deleted_at IS NULL`).bind(...batch).all<EntityRow>();
    for (const row of rows.results) {
      if (!isPersonalRow(row) || row.owner_id === viewer.personId || row.owner_id === targetOwnerId) continue;
      out.set(row.id, isProfileRow(row) ? null : await copyForViewer(env, viewer, row));
    }
  }
  return out;
}

/** The viewer's own copy of someone's personal-scope thing: the same bytes in the viewer's scope, derived_from the original when new. */
async function copyForViewer(env: Env, viewer: Viewer, row: EntityRow): Promise<string | null> {
  const bytes = await readBytes(env, row);
  if (!bytes) return null;
  const { entity, created } = await putEntity(env, { mediaType: row.media_type, subtype: row.subtype, bytes, title: row.title, ownerId: viewer.personId });
  if (created) {
    const now = nowIso();
    await env.DB.prepare("INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, visibility, created_at, updated_at) VALUES (?, 'derived_from', ?, ?, 'entity', ?, 'inherit', ?, ?)")
      .bind(ulid(), entity.id, row.id, viewer.personId, now, now)
      .run();
  }
  return entity.id;
}

/** New members with each thing swapped for what the viewer may place (placeable); profiles drop out. */
export async function placeableMembers<T extends NewMember>(env: Env, viewer: Viewer, targetOwnerId: string, items: T[]): Promise<T[]> {
  const map = await placeable(env, viewer, targetOwnerId, items.map((i) => i.entityId));
  return items.flatMap((i) => {
    const id = map.get(i.entityId) ?? null;
    return id ? [{ ...i, entityId: id }] : [];
  });
}

/** Where an item's thing came from (plans/37): a name, a link, a Menagerie person, or any of them together. */
export interface ItemSource {
  name?: string;
  url?: string;
  person_id?: string;
}

/**
 * A source as stored: the name trimmed to 200 characters, the link an http
 * or https URL. Null when neither is left; "invalid" when a link was given
 * that is not one, so the caller can refuse it rather than drop it.
 */
export function normalizeSource(input: { name?: string | null; url?: string | null; person_id?: string | null } | null | undefined): ItemSource | null | "invalid" {
  if (!input) return null;
  const out: ItemSource = {};
  if (input.person_id) out.person_id = input.person_id;
  const name = input.name?.trim().replace(/\s+/g, " ").slice(0, 200);
  if (name) out.name = name;
  const raw = input.url?.trim();
  if (raw) {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return "invalid";
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return "invalid";
    out.url = url.toString();
  }
  return out.name || out.url || out.person_id ? out : null;
}

/**
 * Tags as stored (plans/20): trimmed, lowercased, without a leading #,
 * spaces as hyphens, at most 40 characters, no duplicates, at most 20.
 * Loose on purpose: two people's "sci fi" and "Sci-Fi" meet as "sci-fi".
 */
export function normalizeTags(tags: readonly string[] | null | undefined): string[] {
  const out: string[] = [];
  for (const raw of tags ?? []) {
    const t = raw.trim().replace(/^#+/, "").toLowerCase().replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
    if (t && !out.includes(t)) out.push(t);
    if (out.length === 20) break;
  }
  return out;
}

/** An item's custom attributes in its collection (plans/72): any JSON values by name. */
export type Metadata = Record<string, unknown>;

/** The most metadata an item carries, as JSON (plans/72). */
export const METADATA_BYTES = 8192;

/** The spec caps names and their count; the size of the whole is checked here, after a merge. */
export function metadataProblem(m: Metadata | null | undefined): string | null {
  if (!m) return null;
  if (new TextEncoder().encode(JSON.stringify(m)).length > METADATA_BYTES) return `metadata is over ${METADATA_BYTES} bytes as JSON`;
  if (Object.keys(m).length > 50) return "metadata has more than 50 names";
  return null;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** RFC 7396: a patch's names set or, as null, remove; objects merge down; anything else replaces. */
export function mergePatch(target: unknown, patch: unknown): unknown {
  if (!isObject(patch)) return patch;
  const out: Record<string, unknown> = isObject(target) ? { ...target } : {};
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete out[k];
    else out[k] = mergePatch(out[k], v);
  }
  return out;
}

/** An item's metadata as stored; an empty object when it has none. */
export function metadataOf(r: Pick<RelationRow, "attrs">): Metadata {
  const m = attrsOf<{ metadata?: unknown }>(r as RelationRow).metadata;
  return isObject(m) ? m : {};
}

/**
 * An item's attrs with the note, tags, and source it carries, or null when it
 * carries nothing. Undefined leaves a field as it is; null clears it.
 */
function memberAttrs(base: Record<string, unknown>, note: string | null | undefined, tags: string[] | null | undefined, source?: ItemSource | null, image?: string | null, link?: string | null, metadata?: Metadata | null): string | null {
  const attrs = { ...base };
  if (metadata !== undefined) {
    if (metadata && Object.keys(metadata).length) attrs.metadata = metadata;
    else delete attrs.metadata;
  }
  // The item's own picture and its chosen link are one slot (plans/65): setting either clears the other.
  if (image !== undefined) {
    if (image) {
      attrs.image = image;
      delete attrs.link;
    } else delete attrs.image;
  }
  if (link !== undefined) {
    if (link) {
      attrs.link = link;
      delete attrs.image;
    } else delete attrs.link;
  }
  if (source !== undefined) {
    if (source) attrs.source = source;
    else delete attrs.source;
  }
  if (note !== undefined) {
    if (note) attrs.note = note;
    else delete attrs.note;
  }
  if (tags !== undefined) {
    const t = normalizeTags(tags);
    if (t.length) attrs.tags = t;
    else delete attrs.tags;
  }
  return Object.keys(attrs).length ? JSON.stringify(attrs) : null;
}

export interface AddOptions {
  /** Ranked collections: new items wait unslotted (null position) for comparisons. */
  unranked?: boolean;
  /** The section column the new members join (plans/30); null is the default. Ignored after an anchor item, whose section wins. */
  section?: string | null;
}

/** Inserts members that are not already present; returns the new rows in order. */
export async function addMembers(env: Env, viewer: Viewer, collectionId: string, items: NewMember[], after?: string | null, opts: AddOptions = {}): Promise<{ added: RelationRow[]; skipped: string[]; existing: Map<string, string> }> {
  // A thing named twice is added once, as the first naming has it: its note, its tags, its place.
  const wanted: NewMember[] = [];
  const seen = new Set<string>();
  for (const i of items) {
    if (seen.has(i.entityId)) continue;
    seen.add(i.entityId);
    wanted.push(i);
  }
  // The things already here, with the item each one is.
  const existing = new Map<string, string>();
  // The collection id is bound ahead of each list, so each list has room for one less.
  for (const batch of chunked(wanted, 2)) {
    const rows = await env.DB.prepare(`SELECT id, to_id FROM relation WHERE kind = 'member' AND from_id = ? AND to_id IN (${batch.map(() => "?").join(", ")})`)
      .bind(collectionId, ...batch.map((b) => b.entityId))
      .all<{ id: string; to_id: string }>();
    for (const r of rows.results) existing.set(r.to_id, r.id);
  }
  const fresh = wanted.filter((w) => !existing.has(w.entityId));
  if (fresh.length === 0) return { added: [], skipped: [...existing.keys()], existing };
  const anchor = after ? await memberById(env, collectionId, after) : null;
  if (after && !anchor) throw new Error("anchor_not_found");
  const section = anchor ? anchor.section : (opts.section ?? null);
  const positions = opts.unranked ? fresh.map(() => null) : await positionsAfter(env, collectionId, after, fresh.length, section);
  const now = nowIso();
  const rows: RelationRow[] = fresh.map((w, i) => ({
    id: ulid(),
    kind: "member",
    from_id: collectionId,
    to_id: w.entityId,
    to_kind: "entity",
    author_id: viewer.personId,
    via_client_id: viaOf(viewer),
    section,
    position: positions[i] ?? null,
    // The agent rides in attrs as its name when it was added (plans/37), so the item keeps saying who helped.
    attrs: memberAttrs(viewer.agent ? { agent: viewer.agent } : {}, w.note ?? null, w.tags ?? null, w.source ?? null, w.image ?? null, w.link ?? null, w.metadata ?? null),
    visibility: "inherit",
    created_at: now,
    updated_at: now,
  }));
  const COLS = 13;
  for (const batch of chunked(rows, COLS)) {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO relation (id, kind, from_id, to_id, to_kind, author_id, via_client_id, section, position, attrs, visibility, created_at, updated_at) VALUES ${placeholders(batch.length, COLS)}`,
    )
      .bind(...batch.flatMap((r) => [r.id, r.kind, r.from_id, r.to_id, r.to_kind, r.author_id, r.via_client_id, r.section, r.position, r.attrs, r.visibility, r.created_at, r.updated_at]))
      .run();
  }
  await touch(env, collectionId);
  return { added: rows, skipped: [...existing.keys()], existing };
}

/** Changes an item's note, its tags, or both; a field left undefined stays as it is. */
export async function updateMember(env: Env, item: RelationRow, change: { note?: string | null; tags?: string[] | null; source?: ItemSource | null; image?: string | null; link?: string | null; metadata?: Metadata | null }): Promise<RelationRow> {
  await env.DB.prepare("UPDATE relation SET attrs = ?, updated_at = ? WHERE id = ?").bind(memberAttrs(attrsOf(item), change.note, change.tags, change.source, change.image, change.link, change.metadata), nowIso(), item.id).run();
  return (await env.DB.prepare("SELECT * FROM relation WHERE id = ?").bind(item.id).first<RelationRow>())!;
}

/**
 * Points an item at a different entity, keeping its note, status, and
 * position (plans/13, Edit); `carry` (entities/carry.ts) runs in the same
 * batch, so the edges come along with the repoint or not at all (#229).
 */
export async function replaceEntity(env: Env, item: RelationRow, entityId: string, carry: D1PreparedStatement[] = []): Promise<RelationRow> {
  await env.DB.batch([env.DB.prepare("UPDATE relation SET to_id = ?, updated_at = ? WHERE id = ?").bind(entityId, nowIso(), item.id), ...carry]);
  return (await env.DB.prepare("SELECT * FROM relation WHERE id = ?").bind(item.id).first<RelationRow>())!;
}

/**
 * One row: the moved item's new fractional position (plans/02), and its
 * section (plans/30). After an anchor, it joins the anchor's section; to the
 * start, it joins `section` (undefined: stays where it is).
 */
export async function moveMember(env: Env, collectionId: string, itemId: string, afterItemId: string | null, section?: string | null): Promise<RelationRow> {
  const item = await memberById(env, collectionId, itemId);
  if (!item) throw new Error("item_not_found");
  if (afterItemId === itemId) return item;
  let lo: number;
  let hi: number;
  let target: string | null;
  if (afterItemId === null) {
    target = section === undefined ? item.section : section;
    const first = await env.DB.prepare(`SELECT min(position) AS p FROM relation WHERE kind = 'member' AND from_id = ? AND ${sectionCond(target)} AND id <> ?`).bind(collectionId, ...sectionBinds(target), itemId).first<{ p: number | null }>();
    hi = first?.p ?? 1;
    lo = hi - 2;
  } else {
    const anchor = await memberById(env, collectionId, afterItemId);
    if (!anchor) throw new Error("anchor_not_found");
    target = anchor.section;
    lo = anchor.position ?? 0;
    const next = await env.DB.prepare(`SELECT min(position) AS p FROM relation WHERE kind = 'member' AND from_id = ? AND ${sectionCond(target)} AND position > ? AND id <> ?`).bind(collectionId, ...sectionBinds(target), lo, itemId).first<{ p: number | null }>();
    hi = next?.p ?? lo + 2;
  }
  const position = (lo + hi) / 2;
  await env.DB.prepare("UPDATE relation SET position = ?, section = ?, updated_at = ? WHERE id = ?").bind(position, target, nowIso(), itemId).run();
  await touch(env, collectionId);
  return { ...item, position, section: target };
}

/** A collection's members by id, for the bulk changes; ids not in it are left out. */
async function membersByIds(env: Env, collectionId: string, itemIds: string[]): Promise<Map<string, RelationRow>> {
  const out = new Map<string, RelationRow>();
  // 99 ids a statement: the collection id is bound ahead of them, under D1's 100.
  const ids = [...new Set(itemIds)];
  for (let i = 0; i < ids.length; i += 99) {
    const batch = ids.slice(i, i + 99);
    const res = await env.DB.prepare(`SELECT * FROM relation WHERE kind = 'member' AND from_id = ? AND id IN (${batch.map(() => "?").join(", ")})`).bind(collectionId, ...batch).all<RelationRow>();
    for (const row of res.results) out.set(row.id, row);
  }
  return out;
}

/**
 * The same note or tags change on many members (plans/06, bulk tools):
 * `tags` replaces each one's tags; `add` and `remove` change them and keep
 * the rest. One statement per member, sent in batches.
 */
export async function updateMembers(env: Env, collectionId: string, itemIds: string[], change: { note?: string | null; tags?: string[]; add?: string[]; remove?: string[]; source?: ItemSource | null; metadata?: Metadata | null; mergeMetadata?: Metadata }): Promise<{ updated: number; skipped: string[]; problem?: string }> {
  const rows = await membersByIds(env, collectionId, itemIds);
  const skipped = itemIds.filter((id) => !rows.has(id));
  const add = normalizeTags(change.add);
  const remove = normalizeTags(change.remove);
  const now = nowIso();
  // Each item's metadata after the change, checked whole before anything is written (plans/72).
  const metadata = new Map<string, Metadata | null | undefined>();
  for (const row of rows.values()) {
    const m = change.mergeMetadata ? (mergePatch(metadataOf(row), change.mergeMetadata) as Metadata) : change.metadata;
    const problem = metadataProblem(m);
    if (problem) return { updated: 0, skipped, problem };
    metadata.set(row.id, m);
  }
  const stmts = [...rows.values()].map((row) => {
    const attrs = attrsOf(row);
    const current = normalizeTags(Array.isArray(attrs.tags) ? (attrs.tags as string[]) : []);
    const tags = change.tags !== undefined ? change.tags : change.add || change.remove ? [...current.filter((t) => !remove.includes(t)), ...add] : undefined;
    return env.DB.prepare("UPDATE relation SET attrs = ?, updated_at = ? WHERE id = ?").bind(memberAttrs(attrs, change.note, tags, change.source, undefined, undefined, metadata.get(row.id)), now, row.id);
  });
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  if (stmts.length) await touch(env, collectionId);
  return { updated: stmts.length, skipped };
}

/**
 * Puts members first in their section, in the order given; the members not
 * named keep their order after them. With `section` they move into it and
 * start it; without, each starts its own section (plans/30).
 */
export async function orderMembers(env: Env, collectionId: string, itemIds: string[], section?: string | null): Promise<{ ordered: number; skipped: string[] }> {
  const rows = await membersByIds(env, collectionId, itemIds);
  const skipped = itemIds.filter((id) => !rows.has(id));
  const groups = new Map<string | null, string[]>();
  for (const id of itemIds) {
    const row = rows.get(id);
    if (!row) continue;
    const target = section === undefined ? row.section : section;
    groups.set(target, [...(groups.get(target) ?? []), id]);
  }
  const now = nowIso();
  const stmts: D1PreparedStatement[] = [];
  for (const [target, ids] of groups) {
    // Below every position in the section, so they come first whatever they were before.
    const first = await env.DB.prepare(`SELECT min(position) AS p FROM relation WHERE kind = 'member' AND from_id = ? AND ${sectionCond(target)}`).bind(collectionId, ...sectionBinds(target)).first<{ p: number | null }>();
    const base = (first?.p ?? 0) - ids.length - 1;
    ids.forEach((id, i) => stmts.push(env.DB.prepare("UPDATE relation SET position = ?, section = ?, updated_at = ? WHERE id = ?").bind(base + i + 1, target, now, id)));
  }
  for (let i = 0; i < stmts.length; i += 50) await env.DB.batch(stmts.slice(i, i + 50));
  if (stmts.length) await touch(env, collectionId);
  return { ordered: stmts.length, skipped };
}

/** Puts members at the end of a section, in the order given (plans/30). */
export async function appendToSection(env: Env, collectionId: string, itemIds: string[], section: string | null): Promise<RelationRow[]> {
  const last = await lastPosition(env, collectionId, section);
  const now = nowIso();
  const out: RelationRow[] = [];
  for (const [i, id] of itemIds.entries()) {
    const item = await memberById(env, collectionId, id);
    if (!item) continue;
    await env.DB.prepare("UPDATE relation SET section = ?, position = ?, updated_at = ? WHERE id = ?").bind(section, last + i + 1, now, id).run();
    out.push({ ...item, section, position: last + i + 1 });
  }
  if (out.length) await touch(env, collectionId);
  return out;
}

/** Puts the members of one section into another, at its end, keeping their order; for removing a section (plans/30). */
export async function moveSectionMembers(env: Env, collectionId: string, from: string | null, to: string | null): Promise<number> {
  const last = await lastPosition(env, collectionId, to);
  const rows = await env.DB.prepare(`SELECT id FROM relation WHERE kind = 'member' AND from_id = ? AND ${sectionCond(from)} ORDER BY position IS NULL, position, id`).bind(collectionId, ...sectionBinds(from)).all<{ id: string }>();
  const now = nowIso();
  let i = 0;
  for (const r of rows.results) {
    i += 1;
    await env.DB.prepare("UPDATE relation SET section = ?, position = ?, updated_at = ? WHERE id = ?").bind(to, last + i, now, r.id).run();
  }
  if (i) await touch(env, collectionId);
  return i;
}

/** Removes the members of a section; for removing a section with its things (plans/30). */
export async function removeSectionMembers(env: Env, collectionId: string, section: string | null): Promise<number> {
  // Counted from RETURNING: D1's meta.changes includes the search index's trigger writes (migration 0030).
  const r = await env.DB.prepare(`DELETE FROM relation WHERE kind = 'member' AND from_id = ? AND ${sectionCond(section)} RETURNING id`).bind(collectionId, ...sectionBinds(section)).all();
  const n = r.results.length;
  if (n) await touch(env, collectionId);
  return n;
}

/** The ids of a section's members; removing a section with its things moves them to Recently deleted (plans/30, plans/62). */
export async function sectionMemberIds(env: Env, collectionId: string, section: string | null): Promise<string[]> {
  const r = await env.DB.prepare(`SELECT id FROM relation WHERE kind = 'member' AND from_id = ? AND ${sectionCond(section)}`).bind(collectionId, ...sectionBinds(section)).all<{ id: string }>();
  return r.results.map((x) => x.id);
}

/** Removes many items of one collection in one batch, for good; returns how many went. Moving uses it; removing goes to Recently deleted. */
export async function removeMembers(env: Env, collectionId: string, itemIds: string[]): Promise<number> {
  if (itemIds.length === 0) return 0;
  let removed = 0;
  // The collection id is bound ahead of each list.
  for (const batch of chunked(itemIds, 2)) {
    const marks = batch.map(() => "?").join(", ");
    const res = await env.DB.batch([
      env.DB.prepare(`DELETE FROM relation WHERE to_kind = 'relation' AND to_id IN (SELECT id FROM relation WHERE kind = 'member' AND from_id = ? AND id IN (${marks}))`).bind(collectionId, ...batch),
      env.DB.prepare(`DELETE FROM relation WHERE kind = 'member' AND from_id = ? AND id IN (${marks}) RETURNING id`).bind(collectionId, ...batch),
    ]);
    // Counted from RETURNING: D1's meta.changes includes the search index's trigger writes (migration 0030).
    removed += res[1]?.results.length ?? 0;
  }
  await touch(env, collectionId);
  return removed;
}

// ---------------------------------------------------------------- statuses, notes, follows

/** The viewer's status on an entity lives on their Saved collection. */
/** The viewer's private note on an entity, visibility me. */
export async function setPrivateNote(env: Env, viewer: Viewer, entityId: string, body: string | null): Promise<void> {
  const saved = await savedFor(env, viewer);
  const existing = await env.DB.prepare("SELECT id FROM relation WHERE kind = 'note' AND from_id = ? AND to_id = ?").bind(saved.id, entityId).first<{ id: string }>();
  const now = nowIso();
  if (!body) {
    if (existing) await env.DB.prepare("DELETE FROM relation WHERE id = ?").bind(existing.id).run();
    return;
  }
  if (existing) {
    await env.DB.prepare("UPDATE relation SET attrs = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify({ body }), now, existing.id).run();
    return;
  }
  await env.DB.prepare(
    "INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, via_client_id, attrs, visibility, created_at, updated_at) VALUES (?, 'note', ?, ?, 'entity', ?, ?, ?, 'me', ?, ?)",
  )
    .bind(ulid(), saved.id, entityId, viewer.personId, viaOf(viewer), JSON.stringify({ body }), now, now)
    .run();
}

export async function privateNote(env: Env, viewer: Viewer, entityId: string): Promise<string | null> {
  const saved = await env.DB.prepare("SELECT id FROM entity WHERE media_type = ? AND subtype = 'saved' AND owner_id = ?").bind(LIST_MEDIA_TYPE, viewer.personId).first<{ id: string }>();
  if (!saved) return null;
  const r = await env.DB.prepare("SELECT attrs FROM relation WHERE kind = 'note' AND from_id = ? AND to_id = ?").bind(saved.id, entityId).first<{ attrs: string }>();
  return r ? (JSON.parse(r.attrs) as { body: string }).body : null;
}

/** Following a collection is a `follows` relation from the follower's Saved to it. */
export async function setFollow(env: Env, viewer: Viewer, collectionId: string, follow: boolean): Promise<boolean> {
  const saved = await savedFor(env, viewer);
  const existing = await env.DB.prepare("SELECT id FROM relation WHERE kind = 'follows' AND from_id = ? AND to_id = ?").bind(saved.id, collectionId).first<{ id: string }>();
  if (!follow) {
    if (existing) await env.DB.prepare("DELETE FROM relation WHERE id = ?").bind(existing.id).run();
    return existing !== null;
  }
  if (existing) return false;
  const now = nowIso();
  await env.DB.prepare(
    "INSERT INTO relation (id, kind, from_id, to_id, to_kind, author_id, via_client_id, visibility, created_at, updated_at) VALUES (?, 'follows', ?, ?, 'entity', ?, ?, 'me', ?, ?)",
  )
    .bind(ulid(), saved.id, collectionId, viewer.personId, viaOf(viewer), now, now)
    .run();
  return true;
}

export async function followedCollections(env: Env, viewer: Viewer): Promise<string[]> {
  const saved = await env.DB.prepare("SELECT id FROM entity WHERE media_type = ? AND subtype = 'saved' AND owner_id = ?").bind(LIST_MEDIA_TYPE, viewer.personId).first<{ id: string }>();
  if (!saved) return [];
  const rows = await env.DB.prepare("SELECT to_id FROM relation WHERE kind = 'follows' AND from_id = ? ORDER BY created_at DESC").bind(saved.id).all<{ to_id: string }>();
  return rows.results.map((r) => r.to_id!);
}

export async function derivedFrom(env: Env, collectionId: string): Promise<string | null> {
  const r = await env.DB.prepare("SELECT to_id FROM relation WHERE kind = 'derived_from' AND from_id = ?").bind(collectionId).first<{ to_id: string }>();
  return r?.to_id ?? null;
}

// ---------------------------------------------------------------- grants and links

export interface GrantRow {
  principal_kind: "person" | "group" | "friends" | "link" | "public";
  principal_id: string;
  role: Role;
  granted_by: string;
  created_at: string;
}

export async function grantsFor(env: Env, collectionId: string): Promise<GrantRow[]> {
  const rows = await env.DB.prepare("SELECT principal_kind, principal_id, role, granted_by, created_at FROM access_grant WHERE resource_kind = 'entity' AND resource_id = ? ORDER BY created_at")
    .bind(collectionId)
    .all<GrantRow>();
  return rows.results;
}

export async function putGrant(env: Env, viewer: Viewer, collectionId: string, kind: GrantRow["principal_kind"], principalId: string, role: Role): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO access_grant (resource_kind, resource_id, principal_kind, principal_id, role, granted_by, created_at) VALUES ('entity', ?, ?, ?, ?, ?, ?)
     ON CONFLICT (resource_kind, resource_id, principal_kind, principal_id) DO UPDATE SET role = excluded.role, granted_by = excluded.granted_by`,
  )
    .bind(collectionId, kind, principalId, role, viewer.personId, nowIso())
    .run();
}

export async function dropGrant(env: Env, collectionId: string, kind: string, principalId: string): Promise<number> {
  const r = await env.DB.prepare("DELETE FROM access_grant WHERE resource_kind = 'entity' AND resource_id = ? AND principal_kind = ? AND principal_id = ?").bind(collectionId, kind, principalId).run();
  return r.meta.changes;
}

export async function dropAllGrants(env: Env, collectionId: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM access_grant WHERE resource_kind = 'entity' AND resource_id = ?").bind(collectionId),
    env.DB.prepare("DELETE FROM link_token WHERE resource_kind = 'entity' AND resource_id = ?").bind(collectionId),
    env.DB.prepare("DELETE FROM invite_link WHERE resource_kind = 'entity' AND resource_id = ?").bind(collectionId),
  ]);
}

/** The collection's link key, for its admins; kept hashed and sealed, never in clear (#226). */
export async function linkTokenFor(env: Env, collectionId: string): Promise<string | null> {
  return readLinkToken(env, "entity", collectionId);
}

/** Creates or regenerates the link token and writes the (link, role) grant. */
export async function ensureLink(env: Env, viewer: Viewer, collectionId: string, role: Role, regenerate: boolean): Promise<string> {
  const existing = await linkTokenFor(env, collectionId);
  let token = existing;
  if (!token || regenerate) {
    token = secret(18);
    await storeLinkToken(env, "entity", collectionId, token);
  }
  await putGrant(env, viewer, collectionId, "link", "", role);
  return token;
}

/** The shareable form: the collection's readable URL with the key, which the product exchanges once for a cookie (plans/10, plans/68). The permanent form when the owner is gone. */
export async function linkUrl(env: Env, row: CollectionRow, token: string): Promise<string> {
  const owner = await getPerson(env, row.owner_id);
  const path = owner ? `/@${owner.handle}/${await ensureSlug(env, row)}` : collectionIdPath({ id: row.id, title: parseBody(row).title });
  return `${env.PUBLIC_ORIGIN}${path}?key=${token}`;
}

/** Writes the grants a visibility preset means (plans/03, Access). */
export async function applyPreset(env: Env, viewer: Viewer, collectionId: string, preset: "private" | "link" | "friends" | "public"): Promise<void> {
  switch (preset) {
    case "private":
      return;
    case "link":
      await ensureLink(env, viewer, collectionId, "view", false);
      return;
    case "friends":
      await putGrant(env, viewer, collectionId, "friends", "", "view");
      return;
    case "public":
      await putGrant(env, viewer, collectionId, "public", "", "view");
      return;
  }
}

// ---------------------------------------------------------------- access

export async function collectionRole(env: Env, viewer: Viewer | null, row: CollectionRow, linkToken?: string | null): Promise<Role | null> {
  return roleFor(env, viewer, { kind: "entity", id: row.id, ownerId: row.owner_id }, { linkToken });
}

/**
 * SQL: whether member row `r`, in a collection owned by `owner`, counts for
 * thing `t` (plans/62, 1.4). A shared record or a collection counts wherever
 * it sits. A personal-scope thing (a note, a contact, a marble) counts only in
 * a collection its owner owns or where its owner added it, so a reference
 * someone else wrote to it, in a collection of theirs, opens nothing.
 */
export function referenceHolds(r: string, t: string, owner: string): string {
  return `(${t}.scope = '' OR ${t}.scope <> ${t}.owner_id OR ${t}.owner_id = ${owner} OR ${t}.owner_id = ${r}.author_id)`;
}

/**
 * True when the viewer can view a collection that contains the entity, in
 * one query however many collections hold it (plans/62, 2.5). The grants are
 * roleFor's, read in SQL: the owner; then, unless a block stands between
 * viewer and owner, public, the person, their groups, friends of the owner,
 * and a link whose token the request carries (`linkTokens`: the lk_ cookies
 * and ?token=; each opens only its own collection, plans/62, 2.4). A Saved
 * collection opens only to its owner.
 */
export async function visibleThroughCollection(env: Env, viewer: Viewer | null, entityId: string, opts: { linkTokens?: string[] } = {}): Promise<boolean> {
  const personId = viewer?.personId ?? null;
  // Link keys are kept hashed (0024, #226): the presented keys are hashed and
  // compared with token_hash. A row from before 0024 that the Worker has not
  // yet rewritten still holds its clear key, and only such a row is compared
  // in clear, as linkTokenMatches does.
  const given = opts.linkTokens ?? [];
  const tokens = JSON.stringify(given);
  const hashes = JSON.stringify(await Promise.all(given.map((k) => sha256Hex(k))));
  const row = await env.DB.prepare(
    `SELECT 1 AS x FROM relation r
     JOIN entity c ON c.id = r.from_id
     JOIN entity t ON t.id = r.to_id
     WHERE r.kind = 'member' AND r.to_id = ?1 AND c.media_type = ?2 AND c.deleted_at IS NULL
       AND ${referenceHolds("r", "t", "c.owner_id")}
       AND (c.owner_id = ?3 OR (
         coalesce(c.subtype, '') <> 'saved'
         AND NOT EXISTS (SELECT 1 FROM edge b WHERE b.kind = 'block' AND ((b.from_id = ?3 AND b.to_id = c.owner_id) OR (b.from_id = c.owner_id AND b.to_id = ?3)))
         AND EXISTS (SELECT 1 FROM access_grant g WHERE g.resource_kind = 'entity' AND g.resource_id = c.id AND (
           g.principal_kind = 'public'
           OR (g.principal_kind = 'person' AND g.principal_id = ?3)
           OR (g.principal_kind = 'group' AND g.principal_id IN (SELECT group_id FROM group_member WHERE person_id = ?3))
           OR (g.principal_kind = 'friends' AND EXISTS (SELECT 1 FROM edge f WHERE f.kind = 'friend' AND f.from_id = c.owner_id AND f.to_id = ?3))
           OR (g.principal_kind = 'link' AND EXISTS (SELECT 1 FROM link_token lt WHERE lt.resource_kind = 'entity' AND lt.resource_id = c.id AND (lt.token_hash IN (SELECT value FROM json_each(?5)) OR (lt.token_hash IS NULL AND lt.token IN (SELECT value FROM json_each(?4))))))
         ))
       ))
     LIMIT 1`,
  )
    .bind(entityId, LIST_MEDIA_TYPE, personId, tokens, hashes)
    .first();
  return row !== null;
}
