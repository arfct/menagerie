export interface Identity {
  scheme: string;
  label: string;
  pattern?: string;
  example: string;
}

export interface Display {
  /** The view a collection of this type opens in; null follows the collection. */
  view: "list" | "grid" | "many" | "ranked" | null;
  preview: "image" | "text" | "icon" | "none";
  align: "center" | "top-left";
  frame: boolean;
  caption: "start" | "center";
  /** The shape of a card's picture, as a CSS aspect ratio (plans/24): square, portrait, landscape, wide as an OpenGraph picture, tall as a cover. */
  ratio: "1 / 1" | "4 / 5" | "3 / 2" | "1.91 / 1" | "2 / 3";
  /** How big a grid's cards are on a desktop-wide screen: three across when large, four when medium, five when small. */
  size: "small" | "medium" | "large";
  /** Where the many view (a map) stands on a wide screen: beside the list or above it (plans/53). */
  pane: "side" | "top";
  /** The page's background while the collection shows: the theme's tint, or neutral #fafafa and #111111 (plans/71). */
  surface: "tinted" | "neutral";
}

export interface Entry {
  parent?: string;
  /** A root whose descendants are collected, not the root itself: Thing, CreativeWork. */
  abstract?: boolean;
  /** False keeps a page's own JSON-LD node of this type from being taken as the thing on the page (plans/42); `isKnown` answers false, and only a resolver makes one. */
  extract?: boolean;
  key?: string;
  label?: string;
  plural?: string;
  icon?: string;
  about?: string;
  /** The words for each mark (plans/25), or null where the type doesn't have it. Merged per mark up the chain. */
  marks?: Partial<Record<"want" | "done" | "own", MarkWords | null>>;
  card?: string[];
  ranked?: boolean;
  display?: Partial<Display>;
  identity?: Identity[];
  /** What a body of the type holds (plans/43): the properties it reads, by vocabulary name, and those it must have. Bodies are checked against it and problems reported, not refused. */
  /** `notes` says, per property, what the property means in this type; an agent reads it in place of the vocabulary's general comment. */
  shape?: { required?: string[]; properties: string[]; notes?: Record<string, string> };
  /** One body that fits the shape, shown to agents. */
  example?: unknown;
  /** Wikidata classes (Q ids) whose items are things of this type (plans/58, decision 3). Not inherited. */
  wikidata?: string[];
  /** What the type is made from (plans/58, decision 5): a thing of any of `classes` (by isA) offers "New <label>"; `with` names the reads run first. Not inherited. */
  from?: MadeFrom;
  /** The parts of a body a person can heart (plans/61, decision 3): a Recast's castings. */
  parts?: PartsSpec;
}

import type { PartsSpec } from "./parts";
export type { PartsSpec } from "./parts";
export { partKey, partsOf, partValue } from "./parts";

/** A type made from things of other classes (plans/58, decision 5). */
export interface MadeFrom {
  classes: string[];
  with: string[];
}

export interface TypeRef {
  media_type: string;
  subtype?: string | null;
}

export interface Resolved {
  /** The schema.org type for JSON-LD, else the media type. */
  type: string;
  media_type: string;
  subtype: string | null;
  key: string;
  label: string;
  plural: string;
  icon: string;
  about: string | null;
  /** Derived from `marks` for one release (plans/25). */
  statuses: string[];
  /** Every mark the type has, with its words; null where it has none. */
  marks: Marks;
  card: string[];
  ranked: boolean;
  /** How items of the type show by default, every field filled (plans/20). */
  display: Display;
  /** Identifiers the type may carry, nearest declared first. */
  identity: Identity[];
  /** The parts a person can heart, when the type has them (plans/61). */
  parts: PartsSpec | null;
  /** The type and its ancestors, nearest first. */
  chain: string[];
  /** Whether the product knows the type beyond the root. */
  known: boolean;
}

/** How a type says one mark: the toggle and filter, and the past or present tense for activity ("went to", "owns"). */
export interface MarkWords {
  label: string;
  verb?: string;
  /** Want only: the label once done is on too. */
  again?: string;
}

export interface Marks {
  want: { label: string; verb: string; again: string } | null;
  done: { label: string; verb: string } | null;
  own: { label: string; verb: string } | null;
}

export const MARK_KINDS: readonly ["want", "done", "own"];
export const LD_JSON: "application/ld+json";
export const entries: Record<string, Entry>;
export const parents: Record<string, string>;
export function parentOf(type: string): string | null;
export function chain(type: string): string[];
export function isA(type: string, ancestor: string): boolean;
export function nearestEntry(type: string): string | null;
export function isKnown(type: string): boolean;
export function resolve(ref: TypeRef): Resolved;
export function sameType(a: TypeRef | null | undefined, b: TypeRef | null | undefined): boolean;
export function checkAlias(ref: TypeRef, uri: string): string | null;
export function listTypes(): Resolved[];
export const DEFAULT_DISPLAY: Display;
export function describe(entity: { media_type: string; subtype?: string | null; title?: string | null; body?: string | null }): { title: string | null; subtitle: string | null; description: string | null };
export function validate(): string[];
/** The reads a type made from things may ask for (plans/58): `credits`. */
export const FROM_READS: readonly ["credits"];
/** The types a thing of this type can make (plans/58, decision 5): JSON-LD entries whose `from.classes` the type reaches by isA. */
export function madeFrom(type: string | null | undefined): { type: string; label: string; with: string[] }[];
/** Every Wikidata class the catalog lists, with its type, most specific types first (plans/58, decision 3). */
export function wikidataClasses(): { q: string; type: string; depth: number }[];

/** The URL asking for an image about `width` pixels wide where the host allows it (plans/29); otherwise the URL as given. */
export function sizedImage(url: string, width: number): string;
