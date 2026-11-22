import type { Env } from "../../workers/env";
import type { Viewer } from "../auth/viewer";
import type { PageHint, PageSnapshot } from "../pages/snapshot";

// A resolver turns messy input into candidates (plans/02, Resolvers). It
// never writes; add_items or create_entity store the chosen candidate's
// entity_input. Confidence is the resolver's own estimate in [0, 1].

export interface Hint {
  text?: string;
  url?: string;
  uri?: string;
  body?: string;
  near?: { lat: number; lng: number };
  /** A place's street address, when the caller has it apart from the name (plans/32): searched with the name and checked against each hit's address. */
  address?: string;
  /** A neighborhood or town, when that is all the caller has (plans/32): searched with the name. */
  neighborhood?: string;
  /** What the caller already has of the page at `url` (plans/10, step 3): the extension, the share sheet, an agent. */
  page?: PageHint;
  /** The type the caller expects, such as its collection's (plans/50): a link that doesn't say what it is (a Knowledge Graph link) is kept as this. Unlike the requested subtype, it stops no other resolver. */
  expect?: { subtype: string };
  /** Several links to one thing (plans/68): joined through Wikidata, or by a source's id and the title, into one candidate with `anchors`. */
  urls?: string[];
}

export interface EntityInput {
  media_type: string;
  subtype?: string;
  body: string;
  title?: string;
  aliases?: string[];
  /** An image to copy as the preview after the save; never stored as a hotlink. */
  image?: string;
}

export interface Candidate {
  entity_id?: string;
  media_type: string;
  subtype?: string;
  title?: string;
  subtitle?: string;
  aliases?: string[];
  confidence: number;
  /** How many hits share this display name (plans/32): branches of one place a name alone cannot tell apart. */
  same_name?: number;
  /** The thing's link preview (plans/38): its canonical page, that page's domain and site, the rating it gives, and whether it may be framed (plans/42). */
  page?: { url: string; domain: string; site_name: string | null; rating: number | null; rating_count: number | null; embeddable: boolean | null };
  entity_input?: EntityInput;
  /** For links joined into one thing (plans/68, decision 7): what became of each link. */
  anchors?: LinkReport[];
  /** The thing's name the links' titles were checked against (plans/68, decision 11). */
  name?: string;
}

/** What one link given with others came to (plans/68, decision 7). */
export type LinkState = "joined" | "unrecognized" | "conflict" | "title_mismatch" | "title_unread";

export interface LinkReport {
  /** The link as it would be kept: a source's canonical form, else as given. */
  url: string;
  state: LinkState;
  /** The Wikidata item the link names, `wikidata:Q…`, or null. */
  item: string | null;
  /** The source's name, or the link's host for a link no source recognizes. */
  site: string;
  /** The title read from the link's page for the title check; null when not read. */
  title: string | null;
}

export interface ResolveContext {
  env: Env;
  viewer: Viewer | null;
  fetcher: typeof fetch;
  /** The page at hint.url, fetched once per resolve and shared by every resolver; null without a URL or a usable page. */
  snapshot(): Promise<PageSnapshot | null>;
  /** The JSON-LD type the caller asked for, sniffed when not given. */
  wanted: string | null;
}

export interface Resolver {
  key: string;
  /** Does this resolver want the hint, given the requested type? */
  accepts(type: string, subtype: string | null, hint: Hint): boolean;
  resolve(ctx: ResolveContext, hint: Hint): Promise<Candidate[]>;
}

export const FETCH_TIMEOUT_MS = 8000;

export async function fetchWithTimeout(fetcher: typeof fetch, url: string, init: RequestInit = {}): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetcher(url, { ...init, signal: ctl.signal, redirect: "follow" });
  } finally {
    clearTimeout(t);
  }
}

/** Canonical URL after redirects and parameter stripping, as an alias. */
export function canonicalUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, "www.");
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|mc_|ref$|ref_|igshid|_ga|yclid|msclkid|si$|feature$)/i.test(k)) u.searchParams.delete(k);
    u.searchParams.sort();
    let s = u.toString();
    if (u.pathname !== "/" && s.endsWith("/") && !u.search) s = s.slice(0, -1);
    return s;
  } catch {
    return null;
  }
}
