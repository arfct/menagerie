import type { Env } from "../../workers/env";
import { chunked } from "../db/d1";
import { findByAlias, normalizeAlias, putEntity, readBytes, type EntityRow } from "./store";
import { LD_JSON } from "./types";
import { offerPicture, previewOf } from "./preview";

// The people a Recast names, as shared Person records (plans/60). The body
// keeps its ids and names (it exports on its own, plans/59); on save each
// Person node with a `wikidata:` or `imdb:nm…` id is found or made as the
// shared record (scope '', plans/58) and its picture offered to that record
// with origin `data`, so the preview pipeline sizes and hashes it once for
// every Recast that names the person. On read the records come back by
// alias in one query, as `people` for the renderer.

const PERSON_REF = /^(wikidata:Q\d+|imdb:nm\d{7,8})$/;
const WORK_REF = /^(wikidata:Q\d+|imdb:tt\d{7,8})$/;
/** Subtypes a body's id may name: the people, and the stored film or series for the poster. */
const RECORD_SUBTYPES = ["Person", "Movie", "TVSeries"];
/** The most people one save makes records for; a Recast is a film's cast, not a directory. */
export const MAX_PEOPLE = 80;
/** After this long a save stops making records; the rest are made on the next save or by the backfill. */
const BUDGET_MS = 6000;
/** Records made at once. */
const BATCH = 4;

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export interface NamedPerson {
  ref: string;
  name: string;
  image: string | null;
}

function imageUrl(v: unknown): string | null {
  const x = list(v)[0];
  if (typeof x === "string") return /^https?:\/\//i.test(x) ? x : null;
  return isNode(x) ? imageUrl(x.contentUrl ?? x.url) : null;
}

function bodyRoot(body: string | null): Node | null {
  if (!body) return null;
  try {
    const v = JSON.parse(body) as unknown;
    const node = Array.isArray(v) ? v[0] : v;
    return isNode(node) ? node : null;
  } catch {
    return null;
  }
}

function personOf(v: unknown): NamedPerson | null {
  if (!isNode(v)) return null;
  const ref = list(v.sameAs).map(text).find((s) => PERSON_REF.test(s));
  const name = text(v.name);
  return ref && name ? { ref, name, image: imageUrl(v.image) } : null;
}

/** Every Person node of a Recast that names an id: each role's original and recast actor, and the work's directors; one entry per id, the first with a picture winning. */
export function namedPeople(body: string | null): NamedPerson[] {
  const root = bodyRoot(body);
  if (!root) return [];
  const found: (NamedPerson | null)[] = [];
  for (const role of list(isNode(root.roles) && Array.isArray(root.roles["@list"]) ? root.roles["@list"] : root.roles)) {
    if (!isNode(role)) continue;
    found.push(personOf(list(role.originalActor)[0]), personOf(list(role.actor)[0]));
  }
  const about = list(root.about)[0];
  if (isNode(about)) for (const d of list(about.director)) found.push(personOf(d));
  const out = new Map<string, NamedPerson>();
  for (const p of found) {
    if (!p) continue;
    const had = out.get(p.ref);
    if (!had || (!had.image && p.image)) out.set(p.ref, p);
  }
  return [...out.values()];
}

/** The id of the film or series a Recast is about, when it names one. */
export function workRef(body: string | null): string | null {
  const about = list(bodyRoot(body)?.about)[0];
  return isNode(about) ? (list(about.sameAs).map(text).find((s) => WORK_REF.test(s)) ?? null) : null;
}

/** The shared Person for an id, found under either id scheme or made from what the Recast carries. Null when it can't be made. */
async function recordFor(env: Env, ownerId: string, p: NamedPerson, fetcher?: typeof fetch): Promise<{ row: EntityRow; created: boolean } | null> {
  const [found] = (await findByAlias(env, p.ref, [""])).filter((r) => r.subtype === "Person");
  if (found) return { row: found, created: false };
  const body = { "@context": "https://schema.org", "@type": "Person", sameAs: p.ref, name: p.name, ...(p.image ? { image: p.image } : {}) };
  const put = await putEntity(env, { mediaType: LD_JSON, subtype: "Person", bytes: new TextEncoder().encode(JSON.stringify(body)), title: p.name, aliases: [p.ref], ownerId, fetcher });
  return { row: put.entity, created: put.created };
}

export interface EnsureResult {
  /** People with a record after this run. */
  records: number;
  /** Records made by this run. */
  created: number;
  /** Ids left for a later run: over the cap or the time budget, or a record that could not be made. */
  skipped: string[];
  /** Pictures to hash; awaited, or handed to `waitUntil`, by the caller. */
  hashing: Promise<unknown>;
}

/**
 * Makes sure every named person has a shared record and offers each the
 * picture the Recast carries (origin `data`, plans/38: kept only where it
 * outranks what the record has). Record rows are made here, within a time
 * budget; the pictures are fetched and hashed in `hashing`, which the
 * caller puts behind the response.
 */
export async function ensurePeople(env: Env, ownerId: string, people: NamedPerson[], fetcher?: typeof fetch): Promise<EnsureResult> {
  const started = Date.now();
  const skipped: string[] = [];
  const work: Promise<unknown>[] = [];
  let records = 0;
  let created = 0;
  const wanted = people.slice(0, MAX_PEOPLE);
  skipped.push(...people.slice(MAX_PEOPLE).map((p) => p.ref));
  for (let i = 0; i < wanted.length; i += BATCH) {
    const batch = wanted.slice(i, i + BATCH);
    if (Date.now() - started > BUDGET_MS) {
      skipped.push(...batch.map((p) => p.ref));
      continue;
    }
    await Promise.all(
      batch.map(async (p) => {
        try {
          const made = await recordFor(env, ownerId, p, fetcher);
          if (!made) return void skipped.push(p.ref);
          records++;
          if (made.created) created++;
          if (p.image) work.push(offerPicture(env, made.row, p.image, "data", fetcher).catch((err) => console.warn("recast person picture", p.ref, (err as Error).message)));
        } catch (err) {
          console.warn("recast person", p.ref, (err as Error).message);
          skipped.push(p.ref);
        }
      }),
    );
  }
  return { records, created, skipped, hashing: Promise.all(work) };
}

/** After a Recast is stored: its people's records, with the pictures hashed behind the response (`ctx.waitUntil`), or awaited with no context. Never throws. */
export async function savePeople(env: Env, ctx: Pick<ExecutionContext, "waitUntil"> | undefined, row: EntityRow, ownerId: string, fetcher?: typeof fetch): Promise<EnsureResult | null> {
  if (row.subtype !== "DreamCast" || row.media_type !== LD_JSON) return null;
  try {
    const body = row.body ?? (await readBytes(env, row).then((b) => (b ? new TextDecoder().decode(b) : null)));
    const result = await ensurePeople(env, ownerId, namedPeople(body), fetcher);
    if (ctx) ctx.waitUntil(result.hashing.catch(() => undefined));
    else await result.hashing;
    return result;
  } catch (err) {
    console.warn("recast people", row.id, (err as Error).message);
    return null;
  }
}

export interface PeopleRecord {
  id: string;
  preview: { url: string; hash: string | null; width: number | null; height: number | null } | null;
}

/**
 * The shared records a body's ids name, `{ [sameAs]: { id, preview } }`, from
 * one alias query per 90 ids (the people and the film or series itself, for
 * its poster). An id with no record is absent.
 */
export async function recordsFor(env: Pick<Env, "DB" | "PUBLIC_ORIGIN">, refs: string[]): Promise<Record<string, PeopleRecord>> {
  const byNorm = new Map<string, string[]>();
  for (const ref of new Set(refs)) {
    const norm = normalizeAlias(ref);
    if (norm) byNorm.set(norm, [...(byNorm.get(norm) ?? []), ref]);
  }
  const out: Record<string, PeopleRecord> = {};
  const marks = RECORD_SUBTYPES.map(() => "?").join(", ");
  for (const group of chunked([...byNorm.keys()], 1)) {
    const rows = await env.DB.prepare(
      `SELECT a.uri AS alias_uri, e.* FROM entity_alias a JOIN entity e ON e.id = a.entity_id
       WHERE a.uri IN (${group.map(() => "?").join(", ")}) AND a.scope = '' AND e.scope = '' AND e.deleted_at IS NULL AND e.subtype IN (${marks})
       ORDER BY e.created_at`,
    )
      .bind(...group, ...RECORD_SUBTYPES)
      .all<EntityRow & { alias_uri: string }>();
    for (const row of rows.results) {
      for (const ref of byNorm.get(row.alias_uri) ?? []) {
        // Two records under one id: the one with a picture, then the older.
        if (out[ref] && !(row.preview_src && !out[ref].preview)) continue;
        const p = previewOf(env, row);
        out[ref] = { id: row.id, preview: p.preview_url ? { url: p.preview_url, hash: p.preview_hash, width: p.preview_width, height: p.preview_height } : null };
      }
    }
  }
  return out;
}

/** A Recast's `people` for the renderer: every id its body names. Empty for any other thing. */
export async function peopleOf(env: Pick<Env, "DB" | "PUBLIC_ORIGIN" | "BYTES">, row: EntityRow): Promise<Record<string, PeopleRecord>> {
  if (row.subtype !== "DreamCast" || row.media_type !== LD_JSON) return {};
  const body = row.body ?? (await readBytes(env as Env, row).then((b) => (b ? new TextDecoder().decode(b) : null)));
  const refs = namedPeople(body).map((p) => p.ref);
  const work = workRef(body);
  if (work) refs.push(work);
  return refs.length ? recordsFor(env, refs) : {};
}
