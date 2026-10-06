import { isA, isKnown, resolve as resolveType } from "@menagerie/spec/catalog";
import { LD_JSON } from "../entities/types";
import { pageAliases, type PageSnapshot } from "../pages/snapshot";
import { stripTags } from "./html";
import type { Candidate, Resolver } from "./types";

// Any JSON-LD type the catalog knows (plans/18), taken from the page's
// snapshot (plans/10): a film page, a book page, an event, a game. Recipes
// and products have their own resolvers ahead of this one; this is what
// makes every other described type arrive as itself instead of as a link.

const DROPPED = ["review", "reviews", "aggregateRating", "comment", "video", "potentialAction", "mainEntityOfPage", "breadcrumb", "isPartOf", "publisher.logo"];

function typeOf(node: Record<string, unknown>): string | null {
  const t = node["@type"];
  const list = Array.isArray(t) ? t : [t];
  // The most specific known type when a node names several.
  const known = list.filter((x): x is string => typeof x === "string" && isKnown(x));
  return known.sort((a, b) => resolveType({ media_type: LD_JSON, subtype: b }).chain.length - resolveType({ media_type: LD_JSON, subtype: a }).chain.length)[0] ?? null;
}

/** The thing a page is about: the known node with the most specific type, outside @graph scaffolding. */
export function primaryNode(jsonld: unknown[], wanted: string | null): { node: Record<string, unknown>; type: string } | null {
  const found: { node: Record<string, unknown>; type: string; depth: number }[] = [];
  const visit = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(visit);
    if (!n || typeof n !== "object") return;
    const o = n as Record<string, unknown>;
    const t = typeOf(o);
    if (t && (!wanted || isA(t, wanted))) found.push({ node: o, type: t, depth: resolveType({ media_type: LD_JSON, subtype: t }).chain.length });
    if (o["@graph"]) visit(o["@graph"]);
    if (o.mainEntity) visit(o.mainEntity);
  };
  visit(jsonld);
  found.sort((a, b) => b.depth - a.depth);
  return found[0] ?? null;
}

function clean(node: Record<string, unknown>, type: string, canonical: string): Record<string, unknown> {
  const out: Record<string, unknown> = { "@context": "https://schema.org", ...node, "@type": type };
  for (const k of DROPPED) delete out[k];
  if (Array.isArray(out.image)) out.image = out.image[0];
  if (out.image && typeof out.image === "object") out.image = (out.image as { url?: string }).url;
  if (typeof out.name === "string") out.name = stripTags(out.name);
  if (typeof out.description === "string") out.description = stripTags(out.description).slice(0, 2000);
  out.url = canonical;
  return out;
}

export function ldCandidateFromSnapshot(snap: PageSnapshot, wanted: string | null): Candidate | null {
  const hit = primaryNode(snap.jsonld, wanted);
  if (!hit) return null;
  const body = clean(hit.node, hit.type, snap.canonical_url);
  const title = typeof body.name === "string" ? body.name : (snap.title ?? undefined);
  const aliases = pageAliases(snap);
  const image = typeof body.image === "string" ? body.image : snap.images[0];
  return {
    media_type: LD_JSON,
    subtype: hit.type,
    title,
    subtitle: snap.site_name ?? new URL(snap.canonical_url).hostname,
    aliases,
    confidence: 0.9,
    entity_input: { media_type: LD_JSON, subtype: hit.type, body: JSON.stringify(body), title, aliases, ...(image ? { image } : {}) },
  };
}

export const ldResolver: Resolver = {
  key: "ld",
  accepts(type, _subtype, hint) {
    return type === LD_JSON && Boolean(hint.url || hint.page);
  },
  async resolve(ctx) {
    const snap = await ctx.snapshot();
    if (!snap) return [];
    const c = ldCandidateFromSnapshot(snap, null);
    return c ? [c] : [];
  },
};
