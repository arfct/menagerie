import { isKnown } from "@menagerie/spec/catalog";
import type { Candidate, EntityInput } from "./types";

/** The schema.org types the site has a renderer for; anything else goes through the server. */
// The types the product knows, by the catalog (plans/18): an entry or an ancestor with one.
export const isHandledType = (t: string) => isKnown(t);

type Node = Record<string, unknown>;

function handledType(node: Node): string | null {
  const t = node["@type"];
  const list = Array.isArray(t) ? t : [t];
  return list.find((x): x is string => typeof x === "string" && isHandledType(x)) ?? null;
}

/** Document order through arrays, @graph, and mainEntity; the first handled node wins. */
function* walk(value: unknown): Generator<Node> {
  if (Array.isArray(value)) {
    for (const v of value) yield* walk(v);
    return;
  }
  if (!value || typeof value !== "object") return;
  const node = value as Node;
  yield node;
  yield* walk(node["@graph"]);
  yield* walk(node["mainEntity"]);
}

export function linkTitle(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 80);
}

/**
 * A candidate from the page's own JSON-LD, built the way the web Add flow
 * builds one from pasted JSON, so no server fetch is needed.
 */
export function jsonLdCandidate(blocks: string[], page: { url: string; title?: string }): Candidate | null {
  for (const text of blocks) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      continue;
    }
    const context = !Array.isArray(parsed) && parsed && typeof parsed === "object" ? (parsed as Node)["@context"] : undefined;
    for (const node of walk(parsed)) {
      const subtype = handledType(node);
      if (!subtype) continue;
      const name = typeof node.name === "string" && node.name.trim() ? node.name.trim() : undefined;
      const title = name ?? page.title?.trim() ?? "";
      // A node lifted out of a @graph keeps the document's context.
      const body = node["@context"] ? node : { "@context": context ?? "https://schema.org", ...node };
      const entity_input: EntityInput = { media_type: "application/ld+json", subtype, body: JSON.stringify(body), title: title || linkTitle(page.url), aliases: [page.url] };
      return { media_type: "application/ld+json", confidence: 1, title: entity_input.title, entity_input };
    }
  }
  return null;
}

/** No resolver claimed the URL: it stores as a link. */
export function linkCandidate(url: string): Candidate {
  const title = linkTitle(url);
  return { media_type: "text/uri-list", confidence: 1, title, subtitle: "Saved as a link", entity_input: { media_type: "text/uri-list", body: url, title, aliases: [url] } };
}

/** One candidate, or a top one at ≥0.9 that leads the next by 0.1. */
export function isClear(candidates: Candidate[]): boolean {
  const [a, b] = candidates;
  if (!a) return false;
  return candidates.length === 1 || (a.confidence >= 0.9 && (b?.confidence ?? 0) < a.confidence - 0.1);
}

const MEDIA_LABELS: Record<string, string> = { "text/uri-list": "Link", "text/markdown": "Note", "application/ld+json": "Data" };

/** A type's name for people: the schema.org subtype spaced out, or the media type's plain name. */
export function mediaLabel(mediaType: string, subtype?: string | null): string {
  // A collection kept in a collection; its subtype is the kind (list, ranked), not a schema.org type.
  if (mediaType === "application/vnd.menagerie+json") return "Collection";
  if (subtype) return subtype.replace(/([a-z])([A-Z])/g, "$1 $2");
  if (mediaType.startsWith("image/")) return "Image";
  return MEDIA_LABELS[mediaType] ?? mediaType;
}

export function typeLabel(c: Candidate): string {
  return mediaLabel(c.media_type, c.entity_input?.subtype);
}
