export type Mode = "one" | "many" | "preview" | "edit";
/** An entry as written in renderers.json, before defaults. */
export interface RawEntry {
  script: string;
  style?: string;
  source?: string;
  modes?: string[];
  trust?: string;
  label?: string;
  make?: string;
  many?: { label: string; icon: string };
  inline?: boolean;
}
export interface Entry {
  script: string;
  style?: string;
  /** Set on a classic itty-bitty script vendored from that project: not a module, loaded by script tag in the frame. */
  source?: string;
  modes: Mode[];
  trust: "page" | "frame";
  label?: string;
  make?: string;
  many?: { label: string; icon: string };
  inline?: boolean;
}
export interface Registry {
  renderers: Record<string, RawEntry>;
}
export function normalize(entry: RawEntry): Entry;
export function normalize(entry: null | undefined): null;
/** The entry that answers, with `matched`: the registry key it came from (the type's own, or a fallback such as `text/plain` or the any-type entry). */
export function lookup(registry: Registry, mediaType: string, subtype?: string | null): Entry & { matched: string };
export function makers(registry: Registry): { key: string; media_type: string; subtype: string | null; entry: Entry }[];
