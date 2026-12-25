import type { Env } from "../../workers/env";
import { REACH } from "../access/reach";
import type { Viewer } from "../auth/viewer";
import { LIST_MEDIA_TYPE } from "../entities/types";

// What changed since a cursor across the collections a person reaches
// (plans/76), for a client that keeps its own copy. The cursor is an
// activity seq. Pages go by each collection's latest seq, so one that
// changes again while a client pages moves to the end: it is never skipped,
// and comes back only when it did change again. Losing access or a deletion
// is never reported: the collection is only missing from the full list,
// which also covers the changes of access that write no activity row (a
// group joined or left, Friends, a block).

export interface Changes {
  changed: string[];
  collections: string[] | null;
  cursor: string;
  more: boolean;
}

export async function changesSince(env: Env, viewer: Viewer, cursor: number | null, limit: number): Promise<Changes> {
  // One batch, so the newest seq and the collections are read at the same moment.
  const [newest, reached] = await env.DB.batch([
    env.DB.prepare("SELECT max(seq) AS seq FROM activity"),
    env.DB.prepare(
      `WITH ${REACH}
       SELECT id, (SELECT max(seq) FROM activity WHERE resource_kind = 'entity' AND resource_id = reach.id AND seq > ?3) AS seq
         FROM reach ORDER BY seq, id`,
    ).bind(viewer.personId, LIST_MEDIA_TYPE, cursor ?? Number.MAX_SAFE_INTEGER),
  ]);
  const rows = reached!.results as { id: string; seq: number | null }[];
  const due = rows.filter((r): r is { id: string; seq: number } => r.seq !== null);
  const page = due.slice(0, limit);
  const more = due.length > page.length;
  // Account deletion drops activity rows, so the newest seq can be below a cursor already given; seq itself never repeats.
  const end = Math.max(cursor ?? 0, (newest!.results[0] as { seq: number | null } | undefined)?.seq ?? 0);
  return { changed: page.map((r) => r.id), collections: more ? null : rows.map((r) => r.id), cursor: String(more ? page[page.length - 1]!.seq : end), more };
}
