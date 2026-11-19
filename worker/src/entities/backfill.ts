import type { Env } from "../../workers/env";
import { anchorsBehind, hasAnchors, pictureBehind, syncAnchors, upgradable, type AnchorRow } from "./anchors";
import { loadSources } from "./link-sources";
import { getAliasesFor, type EntityRow } from "./store";

// The anchors backfill (plans/55): things stored before anchors were synced
// on every save have none, and fill in only when someone opens them. This
// walks every stored thing in id order, one bounded batch per call, and
// syncs the ones whose data names anchors (hasAnchors) that are missing or
// a week stale (anchorsBehind), with the same syncAnchors an open runs. A
// thing already up to date costs two D1 reads and nothing outside, so a run
// started again from the beginning is safe; the cursor makes it resumable.

/** Things examined per D1 page. Small enough that a page of bodies stays well under the Worker's memory. */
const PAGE = 50;
/** Things synced per call by default, and at most: each sync reads up to a handful of pages and a picture. */
export const BACKFILL_DEFAULT_LIMIT = 10;
export const BACKFILL_MAX_LIMIT = 25;
/** Wall time a call spends before it stops starting new syncs, inside the request's own limits. */
export const BACKFILL_BUDGET_MS = 20_000;
/** Things a dry run looks at per call: it reads D1 only, so a call covers more of the walk. */
const DRY_SCAN = 1000;

/**
 * The things that could name an anchor: a JSON body (its canonical page,
 * sameAs, its own url) or a link among its aliases; and things holding a
 * link no source recognized, which a source added since may upgrade
 * (plans/56); and things with a link whose picture was never hashed
 * (plans/64). hasAnchors, anchorsBehind and pictureBehind decide the rest.
 */
const CANDIDATE = `e.deleted_at IS NULL AND ((e.body IS NOT NULL AND e.media_type LIKE '%json%')
  OR EXISTS (SELECT 1 FROM entity_alias a WHERE a.entity_id = e.id AND a.uri LIKE 'http%')
  OR EXISTS (SELECT 1 FROM entity_anchor x WHERE x.entity_id = e.id AND x.canonical = 0)
  OR EXISTS (SELECT 1 FROM entity_anchor x WHERE x.entity_id = e.id AND x.image_src IS NOT NULL AND x.image_hash IS NULL))`;

export interface BackfillResult {
  /** Things looked at in this call. */
  scanned: number;
  /** Things whose anchors were behind and were synced. */
  processed: number;
  /** Of those, the ones whose sync threw (logged; the next run tries again). */
  failed: number;
  /** Things after the cursor still to look at; 0 when the walk is done. */
  remaining: number;
  /** Where the next call starts; null when the walk is done. */
  cursor: string | null;
  /** In a dry run, the ids that would be synced. */
  behind?: string[];
}

export interface BackfillOptions {
  /** Start after this id; omitted starts at the beginning. */
  cursor?: string | null;
  /** Most things to sync in this call. */
  limit?: number;
  /** Count and list what is behind without fetching anything or writing. */
  dry?: boolean;
  budgetMs?: number;
  fetcher?: typeof fetch;
  now?: () => number;
}

/** One batch of the anchors backfill: idempotent, and resumable from the cursor it returns. */
export async function backfillAnchors(env: Env, opts: BackfillOptions = {}): Promise<BackfillResult> {
  const limit = Math.max(1, Math.min(BACKFILL_MAX_LIMIT, Math.floor(opts.limit ?? BACKFILL_DEFAULT_LIMIT)));
  const now = opts.now ?? Date.now;
  const started = now();
  const budget = opts.budgetMs ?? BACKFILL_BUDGET_MS;
  const dry = Boolean(opts.dry);
  let cursor = opts.cursor ?? "";
  let scanned = 0;
  let processed = 0;
  let failed = 0;
  let exhausted = false;
  const behind: string[] = [];
  await loadSources(env);

  outer: while (true) {
    const page = await env.DB.prepare(`SELECT e.* FROM entity e WHERE e.id > ? AND ${CANDIDATE} ORDER BY e.id LIMIT ${PAGE}`).bind(cursor).all<EntityRow>();
    const rows = page.results;
    if (!rows.length) {
      exhausted = true;
      break;
    }
    const ids = JSON.stringify(rows.map((r) => r.id));
    const [aliasMap, keptRows] = await Promise.all([
      getAliasesFor(env, rows.map((r) => r.id)),
      env.DB.prepare("SELECT entity_id, url, fetched_at, canonical, image_src, image_hash FROM entity_anchor WHERE entity_id IN (SELECT value FROM json_each(?)) ORDER BY entity_id, position, created_at")
        .bind(ids)
        .all<Pick<AnchorRow, "entity_id" | "url" | "fetched_at" | "canonical" | "image_src" | "image_hash">>(),
    ]);
    const kept = new Map<string, Pick<AnchorRow, "url" | "fetched_at" | "canonical" | "image_src" | "image_hash">[]>();
    for (const k of keptRows.results) kept.set(k.entity_id, [...(kept.get(k.entity_id) ?? []), k]);
    for (const row of rows) {
      const aliases = aliasMap.get(row.id) ?? [];
      const mine = kept.get(row.id) ?? [];
      // Behind by its data, holding a link a source now recognizes (plans/56), or blank or unblurred while a link has a picture (plans/64).
      const due = (hasAnchors(row, aliases) && anchorsBehind(row, aliases, mine)) || mine.some((k) => upgradable(k, row.subtype)) || pictureBehind(row, mine);
      if (due && !dry) {
        // Stop before a sync that would start past the budget or the limit; this row is the next call's first.
        if (processed >= limit || now() - started >= budget) break outer;
        try {
          await syncAnchors(env, row, aliases, opts.fetcher);
        } catch (err) {
          failed++;
          console.warn("backfill anchors", row.id, (err as Error).message);
        }
        processed++;
      } else if (due) {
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

  const remaining = exhausted ? 0 : ((await env.DB.prepare(`SELECT count(*) AS n FROM entity e WHERE e.id > ? AND ${CANDIDATE}`).bind(cursor).first<{ n: number }>())?.n ?? 0);
  const result: BackfillResult = { scanned, processed, failed, remaining, cursor: exhausted || remaining === 0 ? null : cursor };
  if (dry) result.behind = behind;
  return result;
}
