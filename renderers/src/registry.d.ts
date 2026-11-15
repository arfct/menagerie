export type Mode = "one" | "many" | "preview" | "edit";
/** A frame-trusted entry's page-trusted modules for `edit` and `preview` (plans/42, sites). */
export interface ModeScripts {
  edit?: string;
  preview?: string;
}
/** An entry as written in renderers.json, before defaults. */
export interface RawEntry {
  script: string;
  scripts?: ModeScripts;
  style?: string;
  source?: string;
  modes?: string[];
  trust?: string;
  label?: string;
  make?: string;
  many?: { label: string; icon: string };
  inline?: boolean;
  /** The drawing shows the thing's own name, so a stack draws no caption under it. */
  titled?: boolean;
  /** The drawing is its own surface: drawn in `one` mode (a stack, its own page) it has no card behind it, whatever a collection's frame setting. */
  bare?: boolean;
  /** The script exports `toText(body)`, the type's plain-text export, served as `format=text` (src/text-export.js). */
  text?: boolean;
}
export interface Entry {
  script: string;
  scripts?: ModeScripts;
  style?: string;
  /** Set on a classic itty-bitty script vendored from that project: not a module, loaded by script tag in the frame. */
  source?: string;
  modes: Mode[];
  trust: "page" | "frame";
  label?: string;
  make?: string;
  many?: { label: string; icon: string };
  inline?: boolean;
  /** The drawing shows the thing's own name, so a stack draws no caption under it. */
  titled?: boolean;
  /** The drawing is its own surface: drawn in `one` mode (a stack, its own page) it has no card behind it, whatever a collection's frame setting. */
  bare?: boolean;
  /** The script exports `toText(body)`, the type's plain-text export, served as `format=text` (src/text-export.js). */
  text?: boolean;
}
export interface Registry {
  renderers: Record<string, RawEntry>;
}
export function normalize(entry: RawEntry): Entry;
export function normalize(entry: null | undefined): null;
/** The entry that answers, with `matched`: the registry key it came from (the type's own, or a fallback such as `text/plain` or the any-type entry). */
export function lookup(registry: Registry, mediaType: string, subtype?: string | null): Entry & { matched: string };
/** The script that draws a mode: the page-trusted one `scripts` names for `edit` or `preview`, else the entry's own. */
export function scriptFor(entry: Entry, mode: Mode): string;
/** Where a mode runs: a frame-trusted entry's `edit` and `preview` run in the page when `scripts` names a module for them. */
export function trustFor(entry: Entry, mode: Mode): "page" | "frame";
export function makers(registry: Registry): { key: string; media_type: string; subtype: string | null; entry: Entry }[];
