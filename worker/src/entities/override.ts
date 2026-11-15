import type { Env } from "../../workers/env";
import type { Viewer } from "../auth/viewer";
import { chunked } from "../db/d1";
import { nowIso } from "../db/ids";
import { foldMarks, marksQuery, type Marks } from "../marks/store";

// Corrections to a shared record (#228). A place, film, or book is one row
// everyone who saved it sees, so a wrong title is corrected in two ways: a
// person's own override, which changes what that person sees and no one
// else (this file, on the entity_override table from migration 0001, which
// gained its title column in 0028), and the operator route
// PATCH /admin/entities/{id}, which corrects the row itself. An override row
// with split_to equal to entity_id overrides fields and splits nothing.

/** The statements reading one person's overrides on a list of things; batch them with the page's other reads. */
export function overridesQuery(env: Env, personId: string, entityIds: string[]): D1PreparedStatement[] {
  return chunked(entityIds, 2).map((c) =>
    env.DB.prepare(`SELECT entity_id, title FROM entity_override WHERE person_id = ? AND title IS NOT NULL AND entity_id IN (${c.map(() => "?").join(", ")})`).bind(personId, ...c),
  );
}

export function foldOverrides(rows: { entity_id: string; title: string }[]): Map<string, string> {
  return new Map(rows.map((r) => [r.entity_id, r.title]));
}

/** One person's title overrides on a set of things, keyed by entity id. */
export async function overridesFor(env: Env, viewer: Viewer | null, entityIds: string[]): Promise<Map<string, string>> {
  if (!viewer || entityIds.length === 0) return new Map();
  const res = await env.DB.batch<{ entity_id: string; title: string }>(overridesQuery(env, viewer.personId, [...new Set(entityIds)]));
  return foldOverrides(res.flatMap((r) => r.results));
}

/**
 * The viewer's marks and title overrides on a page of things in one batch,
 * so the override costs the item lists no trip of its own (plans/17).
 */
export async function marksAndOverrides(env: Env, viewer: Viewer | null, entityIds: string[]): Promise<[Map<string, Marks>, Map<string, string>]> {
  if (!viewer || entityIds.length === 0) return [new Map(), new Map()];
  const ids = [...new Set(entityIds)];
  const marks = marksQuery(env, viewer.personId, ids);
  const res = await env.DB.batch<Record<string, unknown>>([...marks, ...overridesQuery(env, viewer.personId, ids)]);
  return [
    foldMarks(res.slice(0, marks.length).flatMap((r) => r.results) as unknown as Parameters<typeof foldMarks>[0]),
    foldOverrides(res.slice(marks.length).flatMap((r) => r.results) as { entity_id: string; title: string }[]),
  ];
}

/** Sets or clears (null) one person's title for a shared record. */
export async function setOverride(env: Env, personId: string, entityId: string, title: string | null): Promise<void> {
  if (title === null) {
    await env.DB.prepare("DELETE FROM entity_override WHERE person_id = ? AND entity_id = ? AND split_to = entity_id").bind(personId, entityId).run();
    return;
  }
  await env.DB.prepare(
    `INSERT INTO entity_override (person_id, entity_id, split_to, title, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (person_id, entity_id) DO UPDATE SET title = excluded.title`,
  )
    .bind(personId, entityId, entityId, title, nowIso())
    .run();
}
