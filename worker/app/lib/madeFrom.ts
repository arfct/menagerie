import { entries, madeFrom } from "@menagerie/spec/catalog";
import realRegistry from "@menagerie/renderers/renderers.json";
import { makers } from "@menagerie/renderers/registry";
import type { Credit, FromRequest, MadeFrom } from "@menagerie/renderers/index";
import type { Entity } from "./types";

// Types made from things (plans/58, decision 5). A catalog entry with
// `from: { classes, with }` is offered as "New <label>" on every thing whose
// type reaches one of the classes, when its renderer has an edit mode.
// Choosing it opens /add?make=<renderer key>&from=<thing id>, where the new
// type's renderer mounts in edit mode with no body and `params.from`.

const LD_JSON = "application/ld+json";

export interface MakeFrom {
  /** The new type, as the catalog names it. */
  type: string;
  /** "New <label>". */
  label: string;
  /** The reads to run before mounting: `credits`. */
  with: string[];
  /** The renderer registry key the Add flow opens: `application/ld+json;<type>`. */
  make: string;
}

/** The types this thing can make, each with a renderer that edits (plans/58). Nothing for a thing that isn't JSON-LD. */
export function makesFrom(e: Pick<Entity, "media_type" | "subtype">, registry: Parameters<typeof makers>[0] = realRegistry): MakeFrom[] {
  if (e.media_type !== LD_JSON || !e.subtype) return [];
  const editors = new Set(makers(registry).map((m) => m.key));
  return madeFrom(e.subtype)
    .map((m) => ({ type: m.type, label: `New ${m.label}`, with: m.with, make: `${LD_JSON};${m.type}` }))
    .filter((m) => editors.has(m.make));
}

/** Where choosing "New <label>" goes. */
export function makeFromPath(m: MakeFrom, entityId: string): string {
  return `/add?${new URLSearchParams({ make: m.make, from: entityId })}`;
}

/**
 * What the new type's editor gets as `params.from`: the thing, with its body
 * when it has text, and its credits when the type's `from.with` asks for
 * them (fetched before the editor mounts). Null when the thing can't be read.
 */
export async function loadFrom(entityId: string, reads: string[], fetcher: typeof fetch = fetch): Promise<MadeFrom | null> {
  const got = await fetcher(`/api/entities/${encodeURIComponent(entityId)}`, { credentials: "same-origin" });
  if (!got.ok) return null;
  const e = (await got.json()) as Entity & { body?: string | null; aliases?: string[] };
  let body = e.body ?? null;
  if (body == null && e.media_type === LD_JSON) {
    const bytes = await fetcher(`/api/entities/${encodeURIComponent(entityId)}/bytes`, { credentials: "same-origin" });
    body = bytes.ok ? await bytes.text() : null;
  }
  const from: MadeFrom = { entity: { id: e.id, media_type: e.media_type, subtype: e.subtype ?? null, title: e.title ?? null, body, aliases: e.aliases ?? [], preview_url: e.preview_url ?? null } };
  if (reads.includes("credits")) {
    const res = await fetcher(`/api/entities/${encodeURIComponent(entityId)}/credits`, { credentials: "same-origin" });
    from.credits = res.ok ? ((await res.json()) as Credit[]) : [];
  }
  return from;
}

/** Answers a renderer's lookup (plans/58, decision 6) from GET /lookup. */
export async function answerLookup(req: { class: string; q: string }, fetcher: typeof fetch = fetch): Promise<{ q: string; class: string; results: { name: string; sameAs: string; image: string | null; description: string | null }[] }> {
  const res = await fetcher(`/api/lookup?${new URLSearchParams({ class: req.class, q: req.q })}`, { credentials: "same-origin" });
  if (!res.ok) return { q: req.q, class: req.class, results: [] };
  const got = (await res.json()) as { results?: { name: string; sameAs: string; image: string | null; description: string | null }[] };
  return { q: req.q, class: req.class, results: got.results ?? [] };
}

/**
 * Answers an editor that chose what its thing is made from (plans/59): the
 * shared record a lookup returned is found, or made from its id, and loaded
 * as `params.from` with the reads the made type's `from.with` names. Null
 * when the class isn't one the type is made from, or the record can't be had.
 */
export async function answerFrom(req: FromRequest, made: string | null | undefined, fetcher: typeof fetch = fetch): Promise<MadeFrom | null> {
  const from = made ? (entries as Record<string, { from?: { classes: string[]; with: string[] } }>)[made]?.from : undefined;
  if (!from || !from.classes.includes(req.class) || !/^wikidata:Q\d+$/.test(req.sameAs)) return null;
  const json = { credentials: "same-origin" as const, headers: { "content-type": "application/json" } };
  const resolved = await fetcher("/api/entities/resolve", { ...json, method: "POST", body: JSON.stringify({ type: LD_JSON, subtype: req.class, hint: { uri: req.sameAs } }) });
  if (!resolved.ok) return null;
  const [best] = ((await resolved.json()) as { candidates?: { entity_id?: string; entity_input?: unknown }[] }).candidates ?? [];
  let id = best?.entity_id ?? null;
  if (!id && best?.entity_input) {
    const made = await fetcher("/api/entities", { ...json, method: "POST", body: JSON.stringify(best.entity_input) });
    id = made.ok ? ((await made.json()) as { id?: string }).id ?? null : null;
  }
  return id ? loadFrom(id, from.with, fetcher) : null;
}
