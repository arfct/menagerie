import type { Env } from "../../workers/env";
import { findByAlias } from "./store";
import { getItems, itemByStatement, cached, type WikidataItem } from "../wikidata/client";
import { imagesForItems } from "../wikidata/portraits";
import { fetchSnapshot } from "../pages/snapshot";

// Fill on save (plans/58, decision 7, the write-time half): a JSON-LD body
// that names a public person (`sameAs` wikidata:Q… or imdb:nm…) or a work
// (wikidata:Q… or imdb:tt…) with no `image` gets the picture the shared
// record has, or Wikidata and English Wikipedia give, before it is stored.
// A picture the body already has is never touched. One pass per save, one
// batched Wikidata read and one batched Wikipedia read; any failure leaves
// the body as it was.

const PERSON_REF = /^(wikidata:Q\d+|imdb:nm\d{7,8})$/;
const WORK_REF = /^(wikidata:Q\d+|imdb:tt\d{7,8})$/;
const WORK_TYPES = new Set(["Movie", "TVSeries"]);
/** Bodies of these types are filled; others are stored as given until the cost of reading for every save is weighed. */
export const FILL_TYPES = new Set(["DreamCast"]);
/** The most ids looked up by their IMDb id (one search each) in a save. */
const MAX_IMDB_LOOKUPS = 10;
const IMDB_TTL_MS = 30 * 86_400_000;

type Node = Record<string, unknown>;
interface Want {
  node: Node;
  ref: string;
  work: boolean;
}

const isNode = (v: unknown): v is Node => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const typesOf = (n: Node): string[] => [n["@type"]].flat().filter((t): t is string => typeof t === "string");

/** The nodes below the root that name a person or work by id and carry no image. */
export function wanted(root: Node): Want[] {
  const out: Want[] = [];
  const visit = (v: unknown, top: boolean): void => {
    if (Array.isArray(v)) return v.forEach((x) => visit(x, false));
    if (!isNode(v)) return;
    if (!top && !(typeof v.image === "string" ? v.image : "") && !isNode(v.image) && !Array.isArray(v.image)) {
      const types = typesOf(v);
      const person = types.includes("Person");
      const work = types.some((t) => WORK_TYPES.has(t));
      const ref = [v.sameAs].flat().find((s): s is string => typeof s === "string" && (person ? PERSON_REF : work ? WORK_REF : /$^/).test(s));
      if (ref) out.push({ node: v, ref, work });
    }
    for (const x of Object.values(v)) visit(x, false);
  };
  visit(root, true);
  return out;
}

/** A shared record's picture by id, from the row stored under it in scope ''. */
async function recordImage(env: Env, ref: string, work: boolean): Promise<string | null> {
  const types = work ? WORK_TYPES : new Set(["Person"]);
  const row = (await findByAlias(env, ref, [""])).find((r) => r.subtype && types.has(r.subtype) && r.body);
  if (!row) return null;
  let image: unknown = null;
  try {
    image = (JSON.parse(row.body!) as { image?: unknown }).image;
  } catch {
    image = null;
  }
  if (typeof image === "string" && image) return image;
  // A stored film's poster is often only its preview's source (an image.tmdb.org or store artwork URL), not in its body.
  return work && row.preview_src && /^https:\/\//.test(row.preview_src) ? row.preview_src : null;
}

/** Pictures by ref (`wikidata:…` or `imdb:…`) for the ids asked. */
export async function portraitsFor(env: Env, fetcher: typeof fetch, refs: { ref: string; work: boolean }[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const workOf = new Map(refs.map((r) => [r.ref, r.work]));
  const open: string[] = [];
  for (const ref of workOf.keys()) {
    const image = await recordImage(env, ref, workOf.get(ref)!);
    if (image) out.set(ref, image);
    else open.push(ref);
  }
  // Which Wikidata item each remaining ref names; an IMDb id is searched, within a cap.
  const itemOf = new Map<string, string>();
  let searches = 0;
  for (const ref of open) {
    if (ref.startsWith("wikidata:")) itemOf.set(ref, ref.slice("wikidata:".length));
    else if (searches++ < MAX_IMDB_LOOKUPS) {
      const id = await cached<{ id: string }>(env, "imdb-item", `imdb-item/v1/${ref}`, IMDB_TTL_MS, async () => {
        const found = await itemByStatement(fetcher, "P345", ref.slice("imdb:".length));
        return found ? { id: found } : null;
      });
      if (id) itemOf.set(ref, id.id);
    }
  }
  if (!itemOf.size) return out;
  const items: WikidataItem[] = await getItems(fetcher, [...itemOf.values()], "claims|sitelinks");
  const images = await imagesForItems(env, fetcher, items, (item) => [...itemOf].some(([ref, id]) => id === item.id && workOf.get(ref)));
  for (const [ref, id] of itemOf) {
    const image = images.get(id);
    if (image) out.set(ref, image);
  }
  return out;
}

/**
 * The work's poster from the link its `about.url` holds (plans/59): the
 * page's preview image (og:image, twitter:image, JSON-LD image), or the link
 * itself when it is an image. A link someone gave outranks any record's picture.
 */
export async function posterFromLink(env: Env, url: string, fetcher: typeof fetch): Promise<string | null> {
  if (!/^https?:\/\/\S+$/i.test(url)) return null;
  const snap = await fetchSnapshot(env, url, fetcher).catch(() => null);
  return snap?.images.find((i) => /^https:\/\//.test(i)) ?? null;
}

/** The body's bytes with the missing pictures filled, or the same bytes when nothing was missing or anything failed. */
export async function fillImages(env: Env, bytes: Uint8Array, fetcher: typeof fetch = fetch): Promise<Uint8Array> {
  try {
    const root = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    if (!isNode(root)) return bytes;
    let changed = false;
    const about = root.about;
    if (isNode(about) && !about.image && typeof about.url === "string") {
      const poster = await posterFromLink(env, about.url, fetcher);
      if (poster) {
        about.image = poster;
        changed = true;
      }
    }
    const wants = wanted(root);
    if (!wants.length) return changed ? new TextEncoder().encode(JSON.stringify(root)) : bytes;
    const refs = [...new Map(wants.map((w) => [w.ref, w])).values()];
    const found = await portraitsFor(env, fetcher, refs);
    for (const w of wants) {
      const image = found.get(w.ref);
      if (image && !w.node.image) {
        w.node.image = image;
        changed = true;
      }
    }
    return changed ? new TextEncoder().encode(JSON.stringify(root)) : bytes;
  } catch {
    return bytes;
  }
}
