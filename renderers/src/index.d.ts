import type { Mode } from "./registry";

/**
 * A thing's picture as the product keeps it (plans/29): the URL to load,
 * already sized for a card, and a ThumbHash to draw until it loads and in
 * its place if it fails. A renderer prefers it to an image named in the body.
 */
export interface RenderPreview {
  url: string;
  hash: string | null;
  width: number | null;
  height: number | null;
}

/** A shared record a body names by id (plans/60). */
export interface RenderRecord {
  id: string;
  preview?: RenderPreview;
}

/** One thing handed to a renderer in `many` mode. */
export interface RenderItem {
  id: string;
  body: string;
  title: string | null;
  media_type: string;
  subtype: string | null;
  preview?: RenderPreview;
}

/** A thing's canonical page as the product keeps it (plans/38, plans/42): where it is, the site, the rating the site gives, and whether the page's own headers let it be framed. */
export interface RenderPage {
  url: string;
  domain: string;
  site_name: string | null;
  rating: number | null;
  rating_count: number | null;
  embeddable: boolean | null;
}

export interface RenderParams {
  media_type: string;
  subtype: string | null;
  title: string | null;
  theme: "light" | "dark";
  mode: Mode;
  /** The bytes as text, in modes one, preview, and edit (absent when making a new thing), for text types: `text/*`, JSON, and XML. */
  body?: string;
  /** The bytes themselves, in modes one, preview, and edit, for every other type (a font, a FIT file): the product fetches them whole (plans/42). */
  bytes?: ArrayBuffer;
  /** The thing's picture, in modes one and preview, when it has one. */
  preview?: RenderPreview;
  /** The thing's canonical page, in modes one and preview, when it has one. */
  page?: RenderPage;
  /** The things, in collection order, in mode many. */
  items?: RenderItem[];
  /** Shared records the body names by id (`wikidata:…`, `imdb:…`), in modes one and preview (plans/60): each record's entity id and its picture. A renderer prefers `preview` to an image the body carries and links to `/e/{id}` by posting `{ open: id }`. */
  people?: Record<string, RenderRecord>;
  /** Mode one: who made a personal thing (a Recast), for a renderer to credit. */
  maker?: { name: string | null; handle: string };
  /** Mode one: the address to send someone for this item and its title (plans/59). A renderer may draw its own Share control with it, which opens the share sheet or copies the address. */
  share?: { url: string; title: string };
  next?: string | null;
  /** Where the renderer's own assets live: the render origin. */
  base: string;
  /** True inside the render origin's frame. */
  frame?: boolean;
  /** The frame page only: the product's colors by token name (`--md-surface`), set on the root for the renderers' var(). In the product's own page they are already there. */
  tokens?: Record<string, string>;
  /** Preview mode: also post a PNG of the drawing. */
  image?: boolean;
  /** The viewer may not change anything. */
  readonly?: boolean;
  /** A thing with parts shown as an item (plans/61): each part's reactions by its key, for those that have any. Present, even empty, means the renderer may draw its parts' hearts; readonly, without taps. */
  parts?: Record<string, Reactions>;
  /** Where the drawing sits: `inline`, a box on a page that has its own header and chrome (the product's item view), or `full`, the whole page (an ephemeral link, a standalone frame). Absent means full. */
  display?: "inline" | "full";
  /** Edit mode, making a type from a thing (plans/58, decision 5): the thing the person chose it from, and the reads its catalog entry's `from.with` names. No `body` comes with it. */
  from?: MadeFrom | null;
  /** Edit mode: the host's answer to the last `lookup` the renderer posted (plans/58, decision 6). The harness hands it to the drawing without redrawing. */
  lookup?: LookupAnswer;
}

/** What a type made from things gets in edit mode (plans/58): the source thing and, when the catalog's `from.with` names it, its credits. */
export interface MadeFrom {
  entity: { id: string; media_type: string; subtype: string | null; title: string | null; body?: string | null; aliases?: string[]; preview_url?: string | null };
  credits?: Credit[];
}

/** One credit on a work, as GET /entities/{id}/credits answers (plans/58, decision 4). */
export interface Credit {
  role: "actor" | "director" | "author" | "performer" | "composer";
  characterName?: string;
  person: { name: string; sameAs: string | null; image?: string | null };
  uncredited?: boolean;
  order: number;
  source: string;
}

/** A renderer's question for shared records (plans/58, decision 6): a catalog class with Wikidata classes (`Person`, `Movie`) and a name. */
export interface LookupRequest {
  class: string;
  q: string;
}

/** A shared record a lookup found. Write a chosen one into the draft as `{ "@type": class, sameAs, name }`; the record is made when the body is saved. */
export interface LookupResult {
  name: string;
  /** `wikidata:Q…` */
  sameAs: string;
  image: string | null;
  description: string | null;
}

export interface LookupAnswer {
  q: string;
  /** The class asked for, so an editor that asks for several can tell the answers apart. */
  class?: string;
  results: LookupResult[];
}

export interface Draft {
  body: string;
  title?: string | null;
  subtype?: string | null;
}

/** The reactions on one target (plans/61): how many of each emoji, ♥ for the heart, the total, and the viewer's own. */
export interface Reactions {
  counts: Record<string, number>;
  total: number;
  mine: string | null;
}

export interface RendererMessage {
  rendered?: true;
  resize?: number;
  select?: string;
  /** Open this thing's page (plans/60): the host navigates to `/e/{id}`, as a renderer has no router of its own. */
  open?: string;
  more?: true;
  /** One mode: keep the screen on while this thing is open (a recipe being cooked from, plans/27). The host decides, and lets go when the thing closes. */
  awake?: true;
  draft?: Draft;
  reorder?: string[];
  image?: Blob;
  /** Edit mode: ask the host for shared records by name (plans/58); the answer arrives as `update({ ...params, lookup })`. */
  lookup?: LookupRequest;
  /** A heart on a part (plans/61): `emoji` to set (♥ for the heart) or null to take it back; or `pick`, the button's box in the renderer's viewport, for the host to open its picker there. The host answers with the next params' `parts`. */
  heart?: { part: string; emoji?: string | null; pick?: { left: number; top: number; width: number; height: number } };
  /** Edit mode, making a type from a thing chosen in the editor (plans/59): the host finds or makes the shared record a lookup returned, reads what the type's `from.with` names, and answers `update({ ...params, from })`, or `from: null` when it can't. */
  from?: FromRequest;
}

/** The shared record an editor chose to make its thing from: a lookup result's class and id. */
export interface FromRequest {
  class: string;
  /** `wikidata:Q…` */
  sameAs: string;
}

export interface Port {
  post(message: RendererMessage): void;
  /** Under defineRenderer: posts `{ lookup: { class, q } }` and resolves with the host's results (plans/58). */
  lookup?(cls: string, q: string): Promise<LookupResult[]>;
}

export interface Handle {
  update(params: RenderParams): void;
  unmount(): void;
  /** Many mode: bring one item into view, as when the reader points at it in the list beside; null lets go. Optional. */
  focus?(id: string | null): void;
}

export type Mount = (host: HTMLElement, params: RenderParams, port: Port) => Handle;

export const RENDERERS: Record<string, () => Promise<{ default: Mount }>>;
