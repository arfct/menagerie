export interface Identity {
  scheme: string;
  label: string;
  pattern?: string;
  example: string;
}

export interface Entry {
  parent?: string;
  /** A root whose descendants are collected, not the root itself: Thing, CreativeWork. */
  abstract?: boolean;
  key?: string;
  label?: string;
  plural?: string;
  icon?: string;
  about?: string;
  statuses?: string[];
  card?: string[];
  ranked?: boolean;
  identity?: Identity[];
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
  statuses: string[];
  card: string[];
  ranked: boolean;
  /** Identifiers the type may carry, nearest declared first. */
  identity: Identity[];
  /** The type and its ancestors, nearest first. */
  chain: string[];
  /** Whether the product knows the type beyond the root. */
  known: boolean;
}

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
export function validate(): string[];
