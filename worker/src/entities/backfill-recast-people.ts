import type { Env } from "../../workers/env";
import { BACKFILL_BUDGET_MS, BACKFILL_DEFAULT_LIMIT, BACKFILL_MAX_LIMIT, type BackfillOptions, type BackfillResult } from "./backfill";
import { ensurePeople, namedPeople, recordsFor } from "./recast-people";
import { readBytes, type EntityRow } from "./store";

// The Recast people backfill (plans/60, step 4): Recasts stored before their
// people were made shared records get the records, and the pictures get
// hashed, with the same ensurePeople a save runs. A Recast whose people all
// have a record with a picture costs two D1 reads and nothing outside, so a
// run started again from the beginning is safe; the cursor makes it
// resumable. Operator route: POST /admin/backfill/recast-people.

/** Recasts examined per D1 page. */
const PAGE = 25;
/** Recasts a dry run looks at per call: D1 only. */
const DRY_SCAN = 1000;
const RECAST = `e.subtype = 'DreamCast' AND e.media_type = 'application/ld+json' AND e.deleted_at IS NULL`;

/**
 * The count the plan's exit is stated in: distinct Person ids named in Recast
 * bodies (an original or recast actor, or a director) with no shared Person
 * record. `wrangler d1 execute collections --remote --json --command "<this>"`.
 */
export const UNRECORDED_PEOPLE_SQL = `SELECT count(DISTINCT j.value) AS n FROM entity e, json_tree(e.body) j
WHERE e.subtype = 'DreamCast' AND e.media_type = 'application/ld+json' AND e.deleted_at IS NULL AND e.body IS NOT NULL
AND j.key = 'sameAs' AND j.type = 'text' AND (j.value LIKE 'wikidata:Q%' OR j.value LIKE 'imdb:nm%')
AND (j.path LIKE '%.originalActor' OR j.path LIKE '%.actor' OR j.path LIKE '%.director' OR j.path LIKE '%.director[%]')
AND NOT EXISTS (SELECT 1 FROM entity_alias a JOIN entity p ON p.id = a.entity_id WHERE a.uri = j.value AND a.scope = '' AND p.subtype = 'Person' AND p.deleted_at IS NULL)`;

export async function countUnrecorded(env: Pick<Env, "DB">): Promise<number> {
  return (await env.DB.prepare(UNRECORDED_PEOPLE_SQL).first<{ n: number }>())?.n ?? 0;
}

export interface RecastPeopleResult extends BackfillResult {
  /** Person ids named in Recast bodies with no shared record, over all Recasts, as of the end of this call (UNRECORDED_PEOPLE_SQL). */
  unrecorded: number;
  /** Records made in this call. */
  created: number;
}

/** One batch of the Recast people backfill: idempotent, and resumable from the cursor it returns. */
export async function backfillRecastPeople(env: Env, opts: BackfillOptions = {}): Promise<RecastPeopleResult> {
  const limit = Math.max(1, Math.min(BACKFILL_MAX_LIMIT, Math.floor(opts.limit ?? BACKFILL_DEFAULT_LIMIT)));
  const now = opts.now ?? Date.now;
  const started = now();
  const budget = opts.budgetMs ?? BACKFILL_BUDGET_MS;
  const dry = Boolean(opts.dry);
  let cursor = opts.cursor ?? "";
  let scanned = 0;
  let processed = 0;
  let failed = 0;
  let created = 0;
  let exhausted = false;
  const behind: string[] = [];

  outer: while (true) {
    const page = await env.DB.prepare(`SELECT e.* FROM entity e WHERE e.id > ? AND ${RECAST} ORDER BY e.id LIMIT ${PAGE}`).bind(cursor).all<EntityRow>();
    const rows = page.results;
    if (!rows.length) {
      exhausted = true;
      break;
    }
    for (const row of rows) {
      const body = row.body ?? (await readBytes(env, row).then((b) => (b ? new TextDecoder().decode(b) : null)));
      const people = namedPeople(body);
      const have = people.length ? await recordsFor(env, people.map((p) => p.ref)) : {};
      // Behind: a person with no record, or a record with no picture kept though the Recast carries one.
      const due = people.filter((p) => !have[p.ref] || (p.image && !have[p.ref]!.preview));
      if (due.length && !dry) {
        if (processed >= limit || now() - started >= budget) break outer;
        try {
          const result = await ensurePeople(env, row.owner_id, due, opts.fetcher);
          await result.hashing;
          created += result.created;
          if (result.skipped.length) failed++;
        } catch (err) {
          failed++;
          console.warn("backfill recast people", row.id, (err as Error).message);
        }
        processed++;
      } else if (due.length) {
        behind.push(row.id);
      }
      scanned++;
      cursor = row.id;
    }
    if (rows.length < PAGE) {
      exhausted = true;
      break;
    }
    if (now() - started >= budget || (dry && scanned >= DRY_SCAN)) break;
  }

  const remaining = exhausted ? 0 : ((await env.DB.prepare(`SELECT count(*) AS n FROM entity e WHERE e.id > ? AND ${RECAST}`).bind(cursor).first<{ n: number }>())?.n ?? 0);
  const result: RecastPeopleResult = { scanned, processed, failed, remaining, cursor: exhausted || remaining === 0 ? null : cursor, unrecorded: await countUnrecorded(env), created };
  if (dry) result.behind = behind;
  return result;
}
