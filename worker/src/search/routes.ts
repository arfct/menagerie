import { Hono } from "hono";
import type { ApiEnv } from "../api";
import { validated } from "../api/spec";
import { roleFor, type Role } from "../access/roleFor";
import { requireScope } from "../auth/viewer";
import { summarize } from "../collections/serialize";
import type { CollectionRow } from "../collections/store";
import { serializeEntity } from "../entities/routes";
import type { EntityRow } from "../entities/store";
import { searchReach, type ThingHit } from "./store";

// GET /api/search (issue #120): sections of what the viewer keeps that match
// q. Without `in`, each section carries its first five and its total, so a
// page can show five and link to the rest (plans/09, Search); with `in` (a
// type key, or "collections") one section comes back a page at a time.
// Sign-in is required: an anonymous caller reaches nothing to search.

export const search = new Hono<ApiEnv>();

const FIRST = 5;
const PAGE = 50;

search.get("/", requireScope("read"), validated("search"), async (c) => {
  const { q, in: only, cursor } = c.var.validated.query as { q: string; in?: string; cursor?: string };
  const viewer = c.var.viewer!;
  const offset = only && cursor && /^\d{1,6}$/.test(cursor) ? Number(cursor) : 0;
  const size = only ? PAGE : FIRST;
  const { things, collections } = await searchReach(c.env, viewer, q);

  // Collections: roleFor checks each one shown, as every listing does.
  let lists: { items: unknown[]; total: number; next: string | null } | null = null;
  if (!only || only === "collections") {
    const slice = collections.slice(offset, offset + size);
    const roles = await Promise.all(slice.map((h) => roleFor(c.env, viewer, { kind: "entity", id: h.row.id, ownerId: h.row.owner_id })));
    const shown = slice.flatMap((h, i) => (roles[i] ? [{ row: h.row as unknown as CollectionRow, role: roles[i] as Role }] : []));
    const items = await summarize(c.env, shown.map((x) => x.row), shown.map((x) => x.role));
    lists = { items, total: collections.length, next: only && offset + size < collections.length ? String(offset + size) : null };
  }

  // Things, grouped by type in the order of each type's best hit.
  const groups = new Map<string, ThingHit[]>();
  if (only !== "collections") {
    for (const h of things) {
      if (only && h.type !== only) continue;
      const g = groups.get(h.type);
      if (g) g.push(h);
      else groups.set(h.type, [h]);
    }
  }
  const pages = [...groups.entries()].map(([type, hits]) => ({ type, hits, page: hits.slice(offset, offset + size) }));
  const ids = [...new Set(pages.flatMap((p) => p.page.map((h) => h.id)))];
  const rows = new Map<string, EntityRow>();
  for (let i = 0; i < ids.length; i += 90) {
    const chunk = ids.slice(i, i + 90);
    const res = await c.env.DB.prepare(`SELECT * FROM entity WHERE id IN (${chunk.map(() => "?").join(", ")})`).bind(...chunk).all<EntityRow>();
    for (const r of res.results) rows.set(r.id, r);
  }
  const sections = await Promise.all(
    pages.map(async (p) => ({
      type: p.type,
      total: p.hits.length,
      next: only && offset + size < p.hits.length ? String(offset + size) : null,
      items: await Promise.all(
        p.page.filter((h) => rows.has(h.id)).map(async (h) => ({ entity: await serializeEntity(c.env, rows.get(h.id)!), note: h.note, collection_id: h.collection_id })),
      ),
    })),
  );
  return c.json({ q, collections: lists, sections });
});
