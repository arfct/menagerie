import { resolve as resolveType } from "@menagerie/spec/catalog";
import type { Env } from "../../workers/env";
import { REACH } from "../access/reach";
import type { Viewer } from "../auth/viewer";
import type { EntityRow } from "../entities/store";
import { LIST_MEDIA_TYPE } from "../entities/types";

// Search over what a person keeps (issue #120, plan 62 item 4.3): the things
// in the collections they can reach, the notes on those items, and the
// collections' own titles and headers. The words come from two FTS5 indexes
// kept by triggers (migration 0030); who may see a row is decided here, by
// joining back to the collections the viewer reaches. Public collections of
// people the viewer does not follow, and link-only collections, are outside
// the search even though a link or a profile can open them.

/** At most this many words of a query are searched, each as a prefix. */
const MAX_TERMS = 8;
/** Hits read per index before ranking; plenty for one person's things. */
const HIT_CAP = 1000;

/**
 * The words of a query as an FTS5 expression: every word must appear, each
 * as a prefix, so "brook cof" finds "Brooklyn coffee". Quoting each word keeps
 * FTS5's own syntax (AND, NEAR, column filters, quotes) out of a person's
 * query. Null when the query has no words.
 */
export function ftsQuery(q: string): string | null {
  const words = q.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)?.slice(0, MAX_TERMS) ?? [];
  return words.length ? words.map((w) => `"${w}"*`).join(" ") : null;
}

export interface ThingHit {
  id: string;
  /** The catalog type the thing groups under (place, book, ...). */
  type: string;
  /** The viewer's best-matching note on the thing, when a note matched. */
  note: string | null;
  /** The collection the matched note is on, else one that holds the thing. */
  collection_id: string;
  rank: [number, number];
}

export interface CollectionHit {
  row: EntityRow;
  rank: [number, number];
}

/**
 * Ranking: a title equal to the query first, then a title that starts with
 * it, then the rest by FTS5's bm25 (title weighted ten times the body; a
 * note counts as a title). Ties keep a stable order by id.
 */
function rankOf(title: string | null, q: string, score: number): [number, number] {
  const t = (title ?? "").normalize("NFKC").toLowerCase().trim();
  const n = q.normalize("NFKC").toLowerCase().trim();
  const tier = t === n ? 0 : t.startsWith(n) ? 1 : 2;
  return [tier, score];
}

export function byRank(a: { rank: [number, number]; id?: string }, b: { rank: [number, number]; id?: string }) {
  return a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || (a.id ?? "").localeCompare(b.id ?? "");
}

/** Every thing and collection the viewer reaches that matches q, ranked. */
export async function searchReach(env: Env, viewer: Viewer, q: string): Promise<{ things: ThingHit[]; collections: CollectionHit[] }> {
  const match = ftsQuery(q);
  if (!match) return { things: [], collections: [] };
  const binds = [viewer.personId, LIST_MEDIA_TYPE, match];
  const [things, notes, lists] = await env.DB.batch([
    env.DB.prepare(
      `WITH ${REACH}
       SELECT e.id, e.media_type, e.subtype, e.title, bm25(entity_text, 10.0, 1.0) AS score,
              (SELECT m.from_id FROM relation m WHERE m.kind = 'member' AND m.to_id = e.id AND m.from_id IN reach LIMIT 1) AS collection_id
         FROM entity_text JOIN entity e ON e.rowid = entity_text.rowid
        WHERE entity_text MATCH ?3 AND e.deleted_at IS NULL AND e.media_type <> ?2
          AND EXISTS (SELECT 1 FROM relation m WHERE m.kind = 'member' AND m.to_id = e.id AND m.from_id IN reach)
        LIMIT ${HIT_CAP}`,
    ).bind(...binds),
    env.DB.prepare(
      `WITH ${REACH}
       SELECT e.id, e.media_type, e.subtype, e.title, m.from_id AS collection_id, json_extract(m.attrs, '$.note') AS note,
              bm25(note_text) * 10.0 AS score
         FROM note_text JOIN relation m ON m.rowid = note_text.rowid JOIN entity e ON e.id = m.to_id
        WHERE note_text MATCH ?3 AND m.kind = 'member' AND m.from_id IN reach
          AND (m.visibility = 'inherit' OR m.author_id = ?1) AND e.deleted_at IS NULL
        LIMIT ${HIT_CAP}`,
    ).bind(...binds),
    env.DB.prepare(
      `WITH ${REACH}
       SELECT c.*, bm25(entity_text, 10.0, 1.0) AS score
         FROM entity_text JOIN entity c ON c.rowid = entity_text.rowid
        WHERE entity_text MATCH ?3 AND c.id IN reach
        LIMIT ${HIT_CAP}`,
    ).bind(...binds),
  ]);

  type Row = { id: string; media_type: string; subtype: string | null; title: string | null; score: number; collection_id: string; note?: string | null };
  const best = new Map<string, ThingHit>();
  const consider = (r: Row, note: string | null) => {
    const hit: ThingHit = {
      id: r.id,
      type: resolveType({ media_type: r.media_type, subtype: r.subtype }).key,
      note,
      collection_id: r.collection_id,
      rank: note ? [2, r.score] : rankOf(r.title, q, r.score),
    };
    const had = best.get(r.id);
    if (!had) best.set(r.id, hit);
    else if (byRank(hit, had) < 0) best.set(r.id, { ...hit, note: hit.note ?? had.note });
    else if (!had.note && note) had.note = note;
  };
  for (const r of things!.results as Row[]) consider(r, null);
  for (const r of notes!.results as Row[]) consider(r, r.note ?? null);

  const collections = (lists!.results as (EntityRow & { score: number })[]).map((r) => ({ row: r, rank: rankOf(r.title, q, r.score) }));
  return {
    things: [...best.values()].sort(byRank),
    collections: collections.sort((a, b) => byRank({ ...a, id: a.row.id }, { ...b, id: b.row.id })),
  };
}
