import type { Env } from "../../workers/env";
import type { Viewer } from "../auth/viewer";
import { aliasScopes, canSeeEntity, visibleWhere, type MemberCheck } from "../entities/access";
import { findByAlias, findByHash, getAliases, searchEntities, type EntityRow } from "../entities/store";
import { LD_JSON } from "../entities/types";
import { colorsResolver } from "./colors";
import { placesResolver, parseMapsUrl } from "./places";
import { productsResolver } from "./products";
import { recipesResolver } from "./recipes";
import type { Candidate, Hint, Resolver } from "./types";

// resolve_entity: exact identity first (alias URI, URL, bytes) against what
// is stored, then the type's resolver for anything new, then a title search.
// Candidates that match a stored entity by alias carry its entity_id, so a
// caller can add without creating a duplicate (plans/02, Resolvers).

export const RESOLVERS: Resolver[] = [placesResolver, recipesResolver, productsResolver, colorsResolver];

export interface ResolveRequest {
  type: string;
  subtype?: string | null;
  hint: Hint;
}

export interface ResolveOptions {
  fetcher?: typeof fetch;
  memberCheck?: MemberCheck;
  limit?: number;
}

/** Sniffs a JSON-LD sub-type from the hint when none is given. */
export function sniffSubtype(type: string, subtype: string | null | undefined, hint: Hint): string | null {
  if (subtype) return subtype;
  if (type !== LD_JSON) return null;
  if (hint.uri?.startsWith("google-place:") || hint.uri?.startsWith("osm:")) return "Place";
  if (hint.uri?.startsWith("gtin:") || hint.uri?.startsWith("asin:")) return "Product";
  if (hint.uri?.startsWith("isbn:") || hint.uri?.startsWith("olwork:")) return "Book";
  if (hint.uri?.startsWith("imdb:")) return "Movie";
  if (hint.url && parseMapsUrl(hint.url)) return "Place";
  if (hint.body) {
    try {
      const t = (JSON.parse(hint.body) as { "@type"?: string })["@type"];
      if (typeof t === "string") return t;
    } catch {
      /* not JSON */
    }
  }
  if (hint.near) return "Place";
  return null;
}

export async function resolveHint(env: Env, viewer: Viewer | null, req: ResolveRequest, opts: ResolveOptions = {}): Promise<Candidate[]> {
  const fetcher = opts.fetcher ?? fetch;
  const memberCheck = opts.memberCheck ?? (async () => false);
  const limit = opts.limit ?? 10;
  const subtype = sniffSubtype(req.type, req.subtype, req.hint);
  const scopes = aliasScopes(viewer);
  const out: Candidate[] = [];
  const seen = new Set<string>();

  const fromRow = async (row: EntityRow, confidence: number, proven = false) => {
    // A caller who sent the exact bytes already has them; the hash match proves it.
    if (seen.has(row.id) || (!proven && !(await canSeeEntity(viewer, row, memberCheck)))) return;
    seen.add(row.id);
    out.push({ entity_id: row.id, media_type: row.media_type, subtype: row.subtype ?? undefined, title: row.title ?? undefined, aliases: await getAliases(env, row.id), confidence });
  };

  // 1. Exact identity against the store.
  for (const uri of [req.hint.uri, req.hint.url]) if (uri) for (const row of await findByAlias(env, uri, scopes)) await fromRow(row, 1);
  if (req.hint.body) {
    const byHash = await findByHash(env, req.type, new TextEncoder().encode(req.hint.body), scopes);
    if (byHash) await fromRow(byHash, 1, true);
  }
  if (out.some((c) => c.confidence === 1)) return out.slice(0, limit);

  // 2. The type's resolvers, for things not stored yet.
  for (const r of RESOLVERS) {
    if (!r.accepts(req.type, subtype, req.hint)) continue;
    let candidates: Candidate[] = [];
    try {
      candidates = await r.resolve({ env, viewer, fetcher }, req.hint);
    } catch (err) {
      console.warn("resolver", r.key, (err as Error).message);
    }
    for (const c of candidates) {
      // A resolver hit that is already stored under one of its aliases points at the stored row.
      let matched = false;
      for (const alias of c.aliases ?? []) {
        const rows = await findByAlias(env, alias, scopes);
        if (rows.length) {
          await fromRow(rows[0]!, Math.max(c.confidence, 0.95));
          matched = true;
          break;
        }
      }
      if (!matched) out.push(c);
    }
    if (out.length) break;
  }
  if (out.length) return out.sort((a, b) => b.confidence - a.confidence).slice(0, limit);

  // 3. Title search over what the viewer may see.
  if (req.hint.text) {
    const rows = await searchEntities(env, req.hint.text, { mediaType: req.type, visible: visibleWhere(viewer), aliasScopes: scopes, limit });
    for (const row of rows) {
      if (subtype && row.subtype && row.subtype !== subtype) continue;
      await fromRow(row, row.title?.toLowerCase() === req.hint.text.toLowerCase() ? 0.9 : 0.5);
    }
  }
  return out.slice(0, limit);
}
