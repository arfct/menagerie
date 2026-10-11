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
  next?: string | null;
  /** Where the renderer's own assets live: the render origin. */
  base: string;
  /** True inside the render origin's frame. */
  frame?: boolean;
  /** Preview mode: also post a PNG of the drawing. */
  image?: boolean;
  /** The viewer may not change anything. */
  readonly?: boolean;
  /** Where the drawing sits: `inline`, a box on a page that has its own header and chrome (the product's item view), or `full`, the whole page (an ephemeral link, a standalone frame). Absent means full. */
  display?: "inline" | "full";
}

export interface Draft {
  body: string;
  title?: string | null;
  subtype?: string | null;
}

export interface RendererMessage {
  rendered?: true;
  resize?: number;
  select?: string;
  more?: true;
  draft?: Draft;
  reorder?: string[];
  image?: Blob;
}

export interface Port {
  post(message: RendererMessage): void;
}

export interface Handle {
  update(params: RenderParams): void;
  unmount(): void;
  /** Many mode: bring one item into view, as when the reader points at it in the list beside; null lets go. Optional. */
  focus?(id: string | null): void;
}

export type Mount = (host: HTMLElement, params: RenderParams, port: Port) => Handle;

export const RENDERERS: Record<string, () => Promise<{ default: Mount }>>;
