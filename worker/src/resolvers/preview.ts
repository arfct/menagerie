import type { Env } from "../../workers/env";
import { LD_JSON } from "../entities/types";
import { previewSnapshot, usable, type PageSnapshot } from "../pages/snapshot";
import { colorsResolver } from "./colors";
import { expandGoogleLink, isGoogleShortLink } from "./google";
import { ldResolver } from "./ld";
import { linkCandidateFromSnapshot, linkResolver } from "./link";
import { parseMapsUrl } from "./places";
import { productsResolver } from "./products";
import { recipesResolver } from "./recipes";
import { trailsResolver } from "./trails";
import type { Candidate, Hint, Resolver } from "./types";

// The signed-out paste (plans/62, decision 5; #126): what pasted text or a
// link would be saved as, for someone who has not signed in yet. Narrower
// than resolveHint on purpose:
//
// - It never reads the store. Nothing anyone saved is searched or matched,
//   so a preview says nothing about what people keep.
// - It spends nothing paid. No Google Places, no Knowledge Graph, no outside
//   catalog: a Maps link becomes a place from the link's own words and
//   point, and an address from its words. The place is looked up properly
//   when it is saved, signed in.
// - It writes nothing: the page is fetched by the Worker itself, without
//   the page cache or the relay, and no resolver here writes.

/** The resolvers that read only the page itself, in resolveHint's order. */
const PAGE_RESOLVERS: Resolver[] = [recipesResolver, productsResolver, trailsResolver, ldResolver, linkResolver];

const STREET = /\b(st|street|ave|avenue|rd|road|blvd|boulevard|ln|lane|dr|drive|way|pl|place|ct|court|sq|square|hwy|highway|pkwy|parkway|ter|terrace|straße|strasse|rue|via|calle)\b\.?/i;
const POSTCODE = /\b(\d{5}(-\d{4})?|[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2})\b/;

/** Words that read as a street address: a number and a street word, or a postcode after a comma. */
export function looksLikeAddress(text: string): boolean {
  const t = text.trim();
  if (t.length > 200 || t.split("\n").length > 3 || /^https?:/i.test(t)) return false;
  return (/^\d+[a-z]?\s/i.test(t) && STREET.test(t)) || (t.includes(",") && POSTCODE.test(t) && /\d/.test(t.split(",")[0]!));
}

const COLOR = String.raw`(#[0-9a-f]{3}|#[0-9a-f]{6}|#[0-9a-f]{8}|rgba?\([^)]*\)|hsla?\([^)]*\))`;
const ONLY_COLORS = new RegExp(String.raw`^\s*${COLOR}([\s,;]+${COLOR})*\s*$`, "i");

function place(name: string, extra: Record<string, unknown>, subtitle?: string): Candidate {
  const body = { "@context": "https://schema.org", "@type": "Place", name, ...extra };
  return { media_type: LD_JSON, subtype: "Place", title: name, ...(subtitle ? { subtitle } : {}), confidence: 0.6, entity_input: { media_type: LD_JSON, subtype: "Place", title: name, body: JSON.stringify(body) } };
}

function note(text: string): Candidate {
  const title = text.split("\n")[0]!.replace(/^#+\s*/, "").slice(0, 80);
  return { media_type: "text/markdown", title, subtitle: "Note", confidence: 1, entity_input: { media_type: "text/markdown", title, body: text } };
}

/** A candidate as the preview answers it: no stored id, and no picture to hotlink from the page. */
function bare(c: Candidate): Candidate {
  const { entity_id: _id, page: _page, ...rest } = c;
  if (!rest.entity_input) return rest;
  const { image: _image, ...input } = rest.entity_input;
  return { ...rest, entity_input: input };
}

/** At most one candidate for what was pasted; see the comment at the top. */
export async function previewPaste(env: Env, input: string, fetcher: typeof fetch = fetch): Promise<Candidate[]> {
  const text = input.trim();
  if (!text) return [];

  if (/^https?:\/\/\S+$/i.test(text)) {
    // A Maps link names its place and often its point: that is the preview. A short link is expanded from its redirects alone.
    const long = isGoogleShortLink(text) ? await expandGoogleLink(text, fetcher).catch(() => null) : null;
    const maps = parseMapsUrl(long ?? text);
    if (maps?.name) {
      const geo = maps.lat !== undefined && maps.lng !== undefined ? { geo: { "@type": "GeoCoordinates", latitude: maps.lat, longitude: maps.lng } } : {};
      return [bare(place(maps.name, { ...geo, sameAs: text }))];
    }
    let snap: Promise<PageSnapshot | null> | null = null;
    const snapshot = () => (snap ??= previewSnapshot(text, fetcher).then((s) => (usable(s) ? s : null)));
    const hint: Hint = { url: text };
    for (const r of PAGE_RESOLVERS) {
      if (!r.accepts(LD_JSON, null, hint)) continue;
      try {
        const found = await r.resolve({ env, viewer: null, fetcher, snapshot, wanted: null }, hint);
        if (found[0]) return [bare(found[0])];
      } catch (err) {
        console.warn("preview", r.key, (err as Error).message);
      }
    }
    return [bare(linkCandidateFromSnapshot(text, null))];
  }

  if (text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text) as { name?: unknown; "@type"?: unknown };
      const t = Array.isArray(parsed["@type"]) ? parsed["@type"][0] : parsed["@type"];
      const subtype = typeof t === "string" ? t : undefined;
      const title = typeof parsed.name === "string" ? parsed.name : "Pasted data";
      return [{ media_type: LD_JSON, ...(subtype ? { subtype } : {}), title, confidence: 1, entity_input: { media_type: LD_JSON, ...(subtype ? { subtype } : {}), title, body: text } }];
    } catch {
      return [note(text)];
    }
  }

  if (ONLY_COLORS.test(text)) {
    const found = await colorsResolver.resolve({ env, viewer: null, fetcher, snapshot: async () => null, wanted: null }, { text });
    if (found[0]) return [bare(found[0])];
  }

  if (looksLikeAddress(text)) return [place(text.split("\n").join(", "), { address: text.split("\n").join(", ") }, "Address")];

  return [note(text)];
}
