import { Hono } from "hono";
import type { Env } from "../../workers/env";
import { sha256Hex } from "../db/ids";
import { backfillAnchors } from "../entities/backfill";
import { backfillRecastPeople } from "../entities/backfill-recast-people";
import { backfillLinkTokens } from "../access/linkToken";
import { getAliases, normalizeAlias } from "../entities/store";
import { deleteSource, putSource, readSources, sourceProblems, type LinkSource } from "../entities/link-sources";

// Operator routes, outside the API and its spec: not for people or agents,
// so no OpenAPI operation and no MCP tool. Each answers only a bearer equal
// to the ADMIN_TOKEN secret; unset, or any other caller, sees a plain 404,
// as if the path did not exist.

export const ADMIN_PREFIX = "/admin/";

/** Whether the request carries the operator token; compared as digests, so the comparison takes the same time for any guess. */
async function isOperator(env: Env, auth: string | undefined): Promise<boolean> {
  const want = env.ADMIN_TOKEN;
  if (!want || want.length < 32 || !auth || !/^Bearer\s+/i.test(auth)) return false;
  const [a, b] = await Promise.all([sha256Hex(auth.replace(/^Bearer\s+/i, "").trim()), sha256Hex(want)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function adminApp() {
  const app = new Hono<{ Bindings: Env }>().basePath("/admin");
  app.use("*", async (c, next) => {
    if (!(await isOperator(c.env, c.req.header("authorization")))) return c.json({ error: "not_found" }, 404);
    await next();
    c.header("cache-control", "no-store");
  });

  /**
   * POST /admin/backfill/anchors?cursor=&limit=&dry=1: one batch of the
   * anchors backfill (plans/55). Returns {scanned, processed, failed,
   * remaining, cursor}; call again with the cursor until it is null.
   * worker/scripts/backfill-anchors.mjs runs the loop.
   */
  app.post("/backfill/anchors", async (c) => {
    const q = c.req.query();
    const limit = q.limit ? Number(q.limit) : undefined;
    if (limit !== undefined && !(Number.isInteger(limit) && limit > 0)) return c.json({ error: "invalid", message: "limit is a positive integer" }, 400);
    const cursor = q.cursor || null;
    if (cursor && !/^[0-9A-Za-z_-]{1,64}$/.test(cursor)) return c.json({ error: "invalid", message: "cursor is an entity id" }, 400);
    return c.json(await backfillAnchors(c.env, { cursor, limit, dry: q.dry === "1" }));
  });

  /**
   * POST /admin/backfill/recast-people?cursor=&limit=&dry=1: one batch of the
   * Recast people backfill (plans/60): the shared Person records for people
   * named in Recasts stored before the save made them. Returns {scanned,
   * processed, failed, remaining, cursor, unrecorded, created}; `unrecorded`
   * counts Person ids in Recast bodies with no record, so a finished run
   * reads 0. worker/scripts/backfill-recast-people.mjs runs the loop.
   */
  app.post("/backfill/recast-people", async (c) => {
    const q = c.req.query();
    const limit = q.limit ? Number(q.limit) : undefined;
    if (limit !== undefined && !(Number.isInteger(limit) && limit > 0)) return c.json({ error: "invalid", message: "limit is a positive integer" }, 400);
    const cursor = q.cursor || null;
    if (cursor && !/^[0-9A-Za-z_-]{1,64}$/.test(cursor)) return c.json({ error: "invalid", message: "cursor is an entity id" }, 400);
    return c.json(await backfillRecastPeople(c.env, { cursor, limit, dry: q.dry === "1" }));
  });

  /**
   * POST /admin/backfill/link-tokens?limit=: one batch of the link key
   * rewrite (migration 0024, #226). Keys stored before 0024 are hashed and
   * sealed, and their clear value dropped; links keep working. Returns
   * {processed, remaining}; call again until remaining is 0.
   */
  app.post("/backfill/link-tokens", async (c) => {
    const limit = c.req.query("limit") ? Number(c.req.query("limit")) : undefined;
    if (limit !== undefined && !(Number.isInteger(limit) && limit > 0 && limit <= 1000)) return c.json({ error: "invalid", message: "limit is an integer from 1 to 1000" }, 400);
    return c.json(await backfillLinkTokens(c.env, limit));
  });

  /**
   * The link sources (plans/56): which sites' links an anchor keeps in a
   * canonical form, and how. GET lists them; PUT /admin/link-sources/:kind
   * writes one (the body is the source without its kind) after checking its
   * patterns and templates; DELETE takes one off. Links already kept stay
   * as they are; links no source recognized are upgraded when their thing
   * is next opened, or by POST /admin/backfill/anchors.
   */
  app.get("/link-sources", async (c) => c.json({ sources: await readSources(c.env) }));

  app.put("/link-sources/:kind", async (c) => {
    const body = (await c.req.json().catch(() => null)) as Partial<LinkSource> | null;
    if (!body || typeof body !== "object" || Array.isArray(body)) return c.json({ error: "invalid", message: "The body is a link source" }, 400);
    const source: LinkSource = {
      kind: c.req.param("kind"),
      site: body.site as string,
      rules: body.rules as LinkSource["rules"],
      types: body.types ?? null,
      read: body.read ?? {},
      rating_scale: body.rating_scale ?? 5,
      about_rank: body.about_rank ?? null,
      position: body.position ?? 100,
      wikidata_property: body.wikidata_property ?? null,
      title_pattern: body.title_pattern ?? null,
    };
    const problems = sourceProblems(source);
    if (problems.length) return c.json({ error: "invalid", message: problems.join("; "), problems }, 400);
    await putSource(c.env, source);
    return c.json(source);
  });

  app.delete("/link-sources/:kind", async (c) => ((await deleteSource(c.env, c.req.param("kind"))) ? c.body(null, 204) : c.json({ error: "not_found" }, 404)));

  /**
   * PATCH /admin/entities/:id {title?, remove_aliases?}: corrects a shared
   * record itself (#228), for everyone who sees it: its title, and aliases
   * that name something else. A person's own correction is
   * PUT /api/entities/{id}/override, which changes only what they see.
   */
  app.patch("/entities/:id", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { title?: unknown; remove_aliases?: unknown } | null;
    if (!body || typeof body !== "object" || Array.isArray(body)) return c.json({ error: "invalid", message: "The body is {title?, remove_aliases?}" }, 400);
    const title = body.title === undefined ? undefined : typeof body.title === "string" && body.title.trim() && body.title.length <= 300 ? body.title.trim() : null;
    const remove = body.remove_aliases === undefined ? [] : Array.isArray(body.remove_aliases) && body.remove_aliases.every((a) => typeof a === "string") ? (body.remove_aliases as string[]) : null;
    if (title === null || remove === null) return c.json({ error: "invalid", message: "title is a string of up to 300 characters; remove_aliases a list of aliases" }, 400);
    const row = await c.env.DB.prepare("SELECT id, scope FROM entity WHERE id = ? AND deleted_at IS NULL").bind(c.req.param("id")).first<{ id: string; scope: string }>();
    if (!row) return c.json({ error: "not_found" }, 404);
    if (row.scope !== "") return c.json({ error: "invalid", message: "Not a shared record" }, 400);
    const stmts: D1PreparedStatement[] = [];
    if (title !== undefined) stmts.push(c.env.DB.prepare("UPDATE entity SET title = ?, updated_at = ? WHERE id = ?").bind(title, new Date().toISOString(), row.id));
    for (const uri of remove) {
      const norm = normalizeAlias(uri);
      if (norm) stmts.push(c.env.DB.prepare("DELETE FROM entity_alias WHERE entity_id = ? AND uri = ?").bind(row.id, norm));
    }
    if (stmts.length) await c.env.DB.batch(stmts);
    const after = await c.env.DB.prepare("SELECT title FROM entity WHERE id = ?").bind(row.id).first<{ title: string | null }>();
    return c.json({ id: row.id, title: after?.title ?? null, aliases: await getAliases(c.env, row.id) });
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  return app;
}
