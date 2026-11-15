import { checkAlias, resolve as resolveType } from "@menagerie/spec/catalog";
import type { Env } from "../../workers/env";
import { chunked, isUniqueViolation, placeholders } from "../db/d1";
import { nowIso, sha256Hex, ulid } from "../db/ids";
import { LD_JSON, isJsonMediaType, typeFor, type EntityType } from "./types";
import { classOf, convertFormer, defaultTitle, formerClass, normalizeArtifact } from "../vocab/convert";

// The entity store (plans/02, Storage). PUT is idempotent on
// (media_type, content_hash, scope): identical bytes are one row. Bodies
// under the threshold sit in the row; larger bytes go to R2 under
// bytes/{id}. Nothing in R2 is authoritative.

export interface EntityRow {
  id: string;
  media_type: string;
  subtype: string | null;
  content_hash: string;
  scope: string;
  body: string | null;
  r2_key: string | null;
  size: number;
  title: string | null;
  preview_key: string | null;
  /** The https source a fetched preview loads from (plans/29). */
  preview_src?: string | null;
  /** The preview's ThumbHash, base64. */
  preview_hash?: string | null;
  preview_width?: number | null;
  preview_height?: number | null;
  /** Where the picture came from (plans/38): data, page, site, client, or drawn. */
  preview_origin?: string | null;
  /** The canonical page the thing's link preview comes from, and what it says that changes (plans/38). */
  page_url?: string | null;
  page_site?: string | null;
  page_rating?: number | null;
  page_rating_count?: number | null;
  page_fetched_at?: string | null;
  /** Whether the page lets another site frame it (plans/42): 1, 0, or null for not read. */
  page_frame?: number | null;
  owner_id: string;
  shard: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface PutInput {
  mediaType: string;
  subtype?: string | null;
  bytes: Uint8Array;
  title?: string | null;
  aliases?: string[];
  ownerId: string;
  /** Reads Wikidata and Wikipedia to fill pictures on save; the global fetch by default. */
  fetcher?: typeof fetch;
  /**
   * The aliases come from the server's own resolvers (a Wikidata read, a
   * resolve_entity candidate), not from what a caller sent. Only these are
   * added to a shared row that already exists (#228).
   */
  serverAliases?: boolean;
}

export interface PutResult {
  entity: EntityRow;
  created: boolean;
  /** Aliases that already named a different entity and were left alone. */
  aliasConflicts: string[];
  /** Aliases the caller sent that a shared row someone else defined did not take (#228). */
  aliasesNotAdded: string[];
}

export class EntityTooLarge extends Error {
  constructor(public size: number, public limit: number) {
    super(`Entity is ${size} bytes; the limit is ${limit}`);
  }
}

/** Bytes that do not fit their type, such as a marble without a seed. */
export class InvalidEntity extends Error {}

/** D1's row limit is 2,000,000 bytes; R2 objects may be far larger, but v1 caps uploads here. */
export const MAX_ENTITY_BYTES = 25 * 1024 * 1024;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Stable key order so semantically identical JSON hashes identically. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const keys = Object.keys(value as Record<string, unknown>).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** The bytes as stored: canonical JSON for JSON types, palettes and marbles in their normal form, untouched otherwise. */
export function normalizeBytes(mediaType: string, bytes: Uint8Array, subtype?: string | null): Uint8Array {
  if (!isJsonMediaType(mediaType)) return bytes;
  let parsed: unknown;
  try {
    parsed = JSON.parse(decoder.decode(bytes));
  } catch {
    throw new InvalidEntity("Body is not JSON");
  }
  if (mediaType === LD_JSON) parsed = normalizeArtifact(subtype ?? classOf(parsed), parsed);
  return encoder.encode(canonicalJson(parsed));
}

/**
 * What a write stores: its type and normal bytes. A former media type
 * (a palette list, a marble record, a prompt with front matter) becomes
 * its JSON-LD class first (plans/43), so older clients keep working.
 */
export function storedForm(mediaType: string, subtype: string | null | undefined, bytes: Uint8Array): { type: EntityType; subtype: string | null; bytes: Uint8Array } {
  // Only a former media type's bytes are read as text here; a photo is not decoded to find that out.
  const converted = formerClass(mediaType) ? convertFormer(mediaType, decoder.decode(bytes)) : null;
  if (converted && "error" in converted) throw new InvalidEntity(converted.error);
  if (converted) {
    const type = typeFor(converted.mediaType, converted.subtype);
    return { type, subtype: converted.subtype, bytes: normalizeBytes(type.mediaType, encoder.encode(JSON.stringify(converted.body)), converted.subtype) };
  }
  const type = typeFor(mediaType, subtype);
  return { type, subtype: subtype ?? type.subtype ?? null, bytes: normalizeBytes(type.mediaType, bytes, subtype) };
}

const PERSON_ID = /^(wikidata:Q\d+|imdb:nm\d{7,8})$/;

/**
 * A Person is a public figure (plans/58, decision 1): written only with a
 * Wikidata or IMDb id, as an alias or as the body's `sameAs`. Returns the
 * aliases with the body's ids added; refuses a Person with neither, pointing
 * at Contact for someone the writer knows. Profiles are written by
 * ensureProfile, not here.
 */
export function publicPersonIds(bytes: Uint8Array, aliases: string[]): string[] {
  let same: unknown = null;
  try {
    same = (JSON.parse(decoder.decode(bytes)) as { sameAs?: unknown }).sameAs;
  } catch {
    /* normalizeBytes already refused bodies that are not JSON */
  }
  const fromBody = (Array.isArray(same) ? same : [same]).filter((s): s is string => typeof s === "string" && PERSON_ID.test(s));
  const all = [...new Set([...aliases, ...fromBody])];
  if (!all.some((a) => PERSON_ID.test(a))) {
    throw new InvalidEntity("A Person is a public figure, found by a wikidata: or imdb: id (resolve_entity finds one by name). For someone you know, save a Contact (subtype Contact) instead.");
  }
  return all;
}

/**
 * The owner of a shared record the server wrote on its own, with no person
 * behind it: the Person rows the credits read finds or makes (#228). No
 * person has this id, so no one's account owns or deletes the row.
 */
export const SYSTEM_OWNER = "system";

export function scopeFor(type: EntityType, ownerId: string, id: string): string {
  switch (type.mode) {
    case "global":
    case "global_override":
      return "";
    case "personal":
      return ownerId;
    case "unique":
      return id;
  }
}

/** The bytes as text when they are valid UTF-8, else null. */
function asText(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return null;
  }
}

export function bodyThreshold(env: Env): number {
  const n = Number(env.BODY_THRESHOLD_BYTES);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 1_000_000) : 65536;
}

export async function putEntity(env: Env, input: PutInput): Promise<PutResult> {
  if (input.bytes.byteLength > MAX_ENTITY_BYTES) throw new EntityTooLarge(input.bytes.byteLength, MAX_ENTITY_BYTES);
  // An alias must be one of the identifiers the type declares (plans/18); the refusal names them.
  for (const uri of input.aliases ?? []) {
    const problem = checkAlias({ media_type: input.mediaType, subtype: input.subtype ?? null }, uri);
    if (problem) throw new InvalidEntity(problem);
  }
  const form = storedForm(input.mediaType, input.subtype, input.bytes);
  const { type, subtype } = form;
  let { bytes } = form;
  // A body naming people by id gets their missing pictures before it is stored (plans/58, decision 7, write-time fill).
  const { FILL_TYPES, fillImages } = await import("./fill");
  if (type.mediaType === LD_JSON && subtype && FILL_TYPES.has(subtype)) bytes = normalizeBytes(type.mediaType, await fillImages(env, bytes, input.fetcher), subtype);
  if (type.key === "person") input = { ...input, aliases: publicPersonIds(bytes, input.aliases ?? []) };
  const hash = await sha256Hex(bytes);
  const id = ulid();
  const scope = scopeFor(type, input.ownerId, id);

  const existing = await env.DB.prepare(
    "SELECT * FROM entity WHERE media_type = ? AND content_hash = ? AND scope = ? AND deleted_at IS NULL",
  )
    .bind(type.mediaType, hash, scope)
    .first<EntityRow>();
  if (existing) return { entity: existing, created: false, ...(await joinAliases(env, existing, input)) };
  // An identifier names the thing (plans/18): the same product code or place
  // id already stored, in this scope and of this type, is the same record,
  // whatever the bytes say. Canonical URLs are not identifiers for this.
  for (const uri of input.aliases ?? []) {
    if (/^https?:\/\//i.test(uri)) continue;
    const named = (await findByAlias(env, uri, [scope])).find((r) => r.media_type === type.mediaType);
    if (named) return { entity: named, created: false, ...(await joinAliases(env, named, input)) };
  }

  // Small bytes live in the row's text column only when they are text: a
  // strict UTF-8 decode (keeping any byte-order mark) round-trips exactly.
  // Anything else, such as an image, goes to R2 whatever its size.
  const text = bytes.byteLength <= bodyThreshold(env) ? asText(bytes) : null;
  const inline = text !== null;
  const r2Key = inline ? null : `bytes/${id}`;
  if (r2Key) await env.BYTES.put(r2Key, bytes as BufferSource, { httpMetadata: { contentType: type.mediaType } });
  const now = nowIso();
  const row: EntityRow = {
    id,
    media_type: type.mediaType,
    subtype,
    content_hash: hash,
    scope,
    body: text,
    r2_key: r2Key,
    size: bytes.byteLength,
    title: input.title ?? (text !== null ? defaultTitle(type.mediaType, subtype, text) : null),
    preview_key: null,
    owner_id: input.ownerId,
    shard: "main",
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
  try {
    await env.DB.prepare(
      `INSERT INTO entity (id, media_type, subtype, content_hash, scope, body, r2_key, size, title, preview_key, owner_id, shard, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(row.id, row.media_type, row.subtype, row.content_hash, row.scope, row.body, row.r2_key, row.size, row.title, row.preview_key, row.owner_id, row.shard, row.created_at, row.updated_at)
      .run();
  } catch (err) {
    // Two writers stored the same bytes at once; the first one wins.
    if (!isUniqueViolation(err)) throw err;
    if (r2Key) await env.BYTES.delete(r2Key);
    const winner = await env.DB.prepare("SELECT * FROM entity WHERE media_type = ? AND content_hash = ? AND scope = ?")
      .bind(type.mediaType, hash, scope)
      .first<EntityRow>();
    if (!winner) throw err;
    return { entity: winner, created: false, ...(await joinAliases(env, winner, input)) };
  }
  const aliasConflicts = await addAliases(env, id, scope, input.aliases ?? []);
  return { entity: row, created: true, aliasConflicts, aliasesNotAdded: [] };
}

/**
 * A later writer's aliases on a row that already exists (#228). A shared
 * row (scope '') is defined by its first writer and by the server's own
 * resolvers: aliases a caller sends are not added to it, and come back as
 * not added, so one person cannot change what a public record answers to
 * for everyone. A row in the writer's own scope takes them as before.
 */
async function joinAliases(env: Env, row: EntityRow, input: PutInput): Promise<{ aliasConflicts: string[]; aliasesNotAdded: string[] }> {
  const sent = input.aliases ?? [];
  if (row.scope !== "" || input.serverAliases) return { aliasConflicts: await addAliases(env, row.id, row.scope, sent), aliasesNotAdded: [] };
  const uris = [...new Set(sent.map(normalizeAlias).filter(Boolean))] as string[];
  if (uris.length === 0) return { aliasConflicts: [], aliasesNotAdded: [] };
  const held = await env.DB.prepare(`SELECT uri, entity_id FROM entity_alias WHERE scope = '' AND uri IN (${uris.map(() => "?").join(", ")})`)
    .bind(...uris)
    .all<{ uri: string; entity_id: string }>();
  const owner = new Map(held.results.map((r) => [r.uri, r.entity_id]));
  return {
    aliasConflicts: uris.filter((u) => owner.has(u) && owner.get(u) !== row.id),
    aliasesNotAdded: uris.filter((u) => !owner.has(u)),
  };
}

/** A note for the client when a thing of a type with identifiers arrives without one (plans/18). */
export function identityWarning(mediaType: string, subtype: string | null, aliases: string[]): string | null {
  const r = resolveType({ media_type: mediaType, subtype });
  if (r.identity.length === 0 || aliases.some((a) => !/^https?:\/\//i.test(a))) return null;
  return `${r.label} saved without an identifier; ${r.identity.map((i) => `${i.scheme}:`).join(", ")} would let another save of it become the same record (GET /types).`;
}

/** Adds aliases; an alias already naming another entity in the same scope is reported, not moved. */
export async function addAliases(env: Env, entityId: string, scope: string, aliases: string[]): Promise<string[]> {
  const uris = [...new Set(aliases.map(normalizeAlias).filter(Boolean))] as string[];
  if (uris.length === 0) return [];
  const now = nowIso();
  for (const batch of chunked(uris, 4)) {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO entity_alias (entity_id, uri, scope, created_at) VALUES ${placeholders(batch.length, 4)}`,
    )
      .bind(...batch.flatMap((u) => [entityId, u, scope, now]))
      .run();
  }
  const rows = await env.DB.prepare(
    `SELECT uri, entity_id FROM entity_alias WHERE scope = ? AND uri IN (${uris.map(() => "?").join(", ")})`,
  )
    .bind(scope, ...uris)
    .all<{ uri: string; entity_id: string }>();
  return rows.results.filter((r) => r.entity_id !== entityId).map((r) => r.uri);
}

/** Lowercases the scheme, strips URL tracking parameters and fragments. */
export function normalizeAlias(uri: string): string | null {
  const s = uri.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      u.hash = "";
      u.hostname = u.hostname.toLowerCase();
      for (const k of [...u.searchParams.keys()]) {
        if (/^(utm_|fbclid|gclid|mc_|ref$|ref_|igshid)/i.test(k)) u.searchParams.delete(k);
      }
      u.searchParams.sort();
      let out = u.toString();
      if (u.pathname !== "/" && out.endsWith("/") && !u.search) out = out.slice(0, -1);
      return out;
    } catch {
      return null;
    }
  }
  const m = /^([a-z][a-z0-9+.-]*):(.+)$/i.exec(s);
  if (!m) return null;
  return `${m[1]!.toLowerCase()}:${m[2]!.trim()}`;
}

export async function getEntity(env: Env, id: string): Promise<EntityRow | null> {
  return env.DB.prepare("SELECT * FROM entity WHERE id = ? AND deleted_at IS NULL").bind(id).first<EntityRow>();
}

/** Aliases for many entities in one statement, keyed by entity id. */
export async function getAliasesFor(env: Env, entityIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  for (const batch of chunked(entityIds, 1)) {
    if (batch.length === 0) continue;
    const rows = await env.DB.prepare(`SELECT entity_id, uri FROM entity_alias WHERE entity_id IN (${placeholders(batch.length, 1)}) ORDER BY created_at`).bind(...batch).all<{ entity_id: string; uri: string }>();
    for (const r of rows.results) out.set(r.entity_id, [...(out.get(r.entity_id) ?? []), r.uri]);
  }
  return out;
}

export async function getAliases(env: Env, entityId: string): Promise<string[]> {
  const rows = await env.DB.prepare("SELECT uri FROM entity_alias WHERE entity_id = ? ORDER BY created_at").bind(entityId).all<{ uri: string }>();
  return rows.results.map((r) => r.uri);
}

export async function readBytes(env: Env, row: EntityRow): Promise<Uint8Array | null> {
  if (row.body !== null) return encoder.encode(row.body);
  if (!row.r2_key) return null;
  const obj = await env.BYTES.get(row.r2_key);
  if (!obj) return null;
  return new Uint8Array(await obj.arrayBuffer());
}

export async function findByAlias(env: Env, uri: string, scopes: string[]): Promise<EntityRow[]> {
  const norm = normalizeAlias(uri);
  if (!norm) return [];
  const rows = await env.DB.prepare(
    `SELECT e.* FROM entity_alias a JOIN entity e ON e.id = a.entity_id
     WHERE a.uri = ? AND a.scope IN (${scopes.map(() => "?").join(", ")}) AND e.deleted_at IS NULL`,
  )
    .bind(norm, ...scopes)
    .all<EntityRow>();
  return rows.results;
}

export async function findByHash(env: Env, mediaType: string, bytes: Uint8Array, scopes: string[]): Promise<EntityRow | null> {
  const { type, bytes: stored } = storedForm(mediaType, null, bytes);
  const hash = await sha256Hex(stored);
  return env.DB.prepare(
    `SELECT * FROM entity WHERE media_type = ? AND content_hash = ? AND scope IN (${scopes.map(() => "?").join(", ")}) AND deleted_at IS NULL LIMIT 1`,
  )
    .bind(type.mediaType, hash, ...scopes)
    .first<EntityRow>();
}

/** Prefix match on title plus exact match on alias, within what the viewer may see (plans/02, No upkeep). */
export async function searchEntities(
  env: Env,
  q: string,
  opts: { mediaType?: string; visible: { sql: string; binds: unknown[] }; aliasScopes: string[]; limit: number; after?: string },
): Promise<EntityRow[]> {
  const byAlias = await findByAlias(env, q, opts.aliasScopes);
  const like = `${q.replace(/[%_\\]/g, (ch) => `\\${ch}`)}%`;
  const conds = [`title LIKE ? ESCAPE '\\' COLLATE NOCASE`, opts.visible.sql, "deleted_at IS NULL"];
  const binds: unknown[] = [like, ...opts.visible.binds];
  if (opts.mediaType) {
    conds.push("media_type = ?");
    binds.push(opts.mediaType);
  }
  if (opts.after) {
    conds.push("id > ?");
    binds.push(opts.after);
  }
  binds.push(opts.limit);
  const rows = await env.DB.prepare(`SELECT * FROM entity WHERE ${conds.join(" AND ")} ORDER BY id LIMIT ?`).bind(...binds).all<EntityRow>();
  const seen = new Set(byAlias.map((r) => r.id));
  return [...byAlias, ...rows.results.filter((r) => !seen.has(r.id))];
}
