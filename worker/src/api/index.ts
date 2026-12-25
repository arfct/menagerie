import { Hono } from "hono";
import { etag } from "hono/etag";
import { lookup, lookupClasses } from "../wikidata/lookup";
import { wikidataClasses } from "@menagerie/spec/catalog";
import type { Env } from "../../workers/env";
import { schemaFor, typesForAgents } from "../vocab";
import { authRoutes } from "../auth/routes";
import { rateLimitWrites } from "../auth/ratelimit";
import { sharedLog } from "./sharedlog";
import { withRequestContext } from "./context";
import { authenticate } from "../auth/viewer";
import { me } from "../me/routes";
import { people } from "../people/routes";
import { groups } from "../groups/routes";
import { comments, itemLikes, reactions } from "../comments/routes";
import { hearts } from "../hearts/routes";
import { feed, notifications, reports } from "../feed/routes";
import { webhooks } from "../webhooks";
import { bySlug, collections, saved } from "../collections/routes";
import { entities } from "../entities/routes";
import { search } from "../search/routes";
import { imports } from "../imports/routes";
import { ranking } from "../ranking/routes";
import { invites, sharing } from "../sharing/routes";
import { unsubscribe } from "../email/unsubscribe";
import { deleted } from "../trash/routes";
import { validated } from "./spec";
import { ulid } from "../db/ids";
import { renderersFor } from "../renderers";

// The API. Every route is one operation in spec/openapi.yaml and, where the
// spec tags it, one MCP tool (plans/01, plans/06). Routes mount
// validated("<operationId>") so the spec is the validator; tests/spec.test.ts
// holds the two in step.
export type ApiEnv = { Bindings: Env };

export const api = new Hono<ApiEnv>().basePath("/api");

api.use("*", withRequestContext);
api.use("*", authenticate);
api.use("*", rateLimitWrites);
api.use("*", sharedLog);

api.get("/health", validated("health"), async (c) => {
  const row = await c.env.DB.prepare(
    "SELECT count(*) AS tables FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'",
  ).first<{ tables: number }>();
  return c.json({ ok: true, tables: row?.tables ?? 0 });
});

// Both registries carry an ETag of their body, so a client that keeps a copy asks again for nothing (plans/76).
api.get("/renderers", etag(), validated("getRenderers"), (c) => c.json(renderersFor(c.env.RENDER_ORIGIN)));
// The type catalog (plans/18, plans/43), public and cacheable: every type by both of its names, and one type's schema, read before writing it.
api.get("/types", etag(), validated("listTypeCatalog"), (c) => {
  c.header("cache-control", "public, max-age=300");
  return c.json({ types: typesForAgents() });
});
api.get("/types/:type", validated("getTypeSchema"), (c) => {
  const name = c.var.validated.params.type!;
  const schema = schemaFor(name);
  if (!schema) return c.json({ error: "not_found", message: `No type is named "${name}". Name a class (Recipe, Palette, artifact:Palette), a media type (text/markdown), or application/ld+json;<Class>; list_types lists them all.` }, 404);
  c.header("cache-control", "public, max-age=300");
  return c.json(schema);
});
// Shared records of a class by name, for an editor's suggestions (plans/58, decision 6).
api.get("/lookup", validated("lookupRecords"), async (c) => {
  const { class: type, q } = c.var.validated.query as { class: string; q: string };
  if (!lookupClasses(type)) return c.json({ error: "invalid", message: `The catalog lists no Wikidata classes for "${type}"; lookup knows ${wikidataClasses().map((w) => w.type).filter((t, i, a) => a.indexOf(t) === i).join(", ")}.` }, 400);
  c.header("cache-control", "private, max-age=3600");
  return c.json({ q, results: await lookup(fetch, type, q, 10, c.env) });
});
api.route("/auth", authRoutes());
api.route("/me", me);
api.route("/me/saved", saved);
api.route("/me/deleted", deleted);
api.route("/entities", entities);
api.route("/search", search);
api.route("/people", people);
api.route("/people", bySlug);
api.route("/groups", groups);
api.route("/comments", comments);
api.route("/collections", itemLikes);
api.route("/reactions", reactions);
api.route("/hearts", hearts);
api.route("/me/feed", feed);
api.route("/me/notifications", notifications);
api.route("/reports", reports);
api.route("/webhooks", webhooks);
api.route("/collections", ranking);
api.route("/collections", sharing);
api.route("/invites", invites);
api.route("/unsubscribe", unsubscribe);
api.route("/collections", collections);
api.route("/imports", imports);

api.notFound((c) => c.json({ error: "not_found" }, 404));
// A 500 says nothing about the cause (#226): the message and stack go to
// the log under an id, and the caller gets the id to quote.
api.onError((err, c) => {
  const id = ulid();
  console.error(JSON.stringify({ kind: "error", id, method: c.req.method, path: new URL(c.req.url).pathname, name: err.name, message: err.message, stack: err.stack }));
  return c.json({ error: "internal", message: `Something went wrong. If it keeps happening, quote ${id}.`, id }, 500);
});
