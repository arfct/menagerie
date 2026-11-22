// Types for spec/vocab/index.js (plans/43).

export interface Term {
  /** Prefixed id: `schema:Recipe`, `artifact:Palette`. */
  id: string;
  /** The id without its prefix: `Recipe`, `Palette`. */
  name: string;
  source: "schema.org" | "artifact";
  kind: "class" | "property" | "member";
  label: string;
  comment: string;
  /** The term's page: https://schema.org/Recipe, https://types.artifact.com/Palette. */
  url: string;
  /** For a class, its parent classes. */
  parents: string[];
  /** For a property, the classes it applies to. */
  domain: string[];
  /** For a property, the classes or data types its values are. */
  range: string[];
  /** For an enumeration member, the enumerations it belongs to. */
  memberOf: string[];
  /** For a class, the media types things of the class are stored as. */
  mediaTypes: string[];
  /** For a class, media types still read but no longer written. */
  formerMediaTypes: string[];
  /** For a property, whether its values are an ordered list. */
  ordered: boolean;
}

export const SCHEMA: "https://schema.org/";
export const ARTIFACT: "https://types.artifact.com/";
export const CONTEXT_URL: string;
export const SCHEMAORG_VERSION: string;

export function expand(id: string): string;
export function idOf(name: string): string | null;
export function term(name: string): Term | null;
export function allTerms(): Term[];
export function artifactTerms(): Term[];
export function classChain(name: string): string[];
export function ancestors(name: string): string[];
export function isSubclass(name: string, ancestor: string): boolean;
export function isEnumeration(name: string): boolean;
export function membersOf(name: string): Term[];
export function isDataType(name: string): boolean;
export function propertiesOf(name: string): Term[];
export function classForMediaType(mediaType: string, subtype?: string | null): string | null;
export function isFormerMediaType(mediaType: string): boolean;
export function context(): { "@context": Record<string, unknown> };
export function validate(): string[];
export function wikidataType(classes: string[]): string | null;
export function wikidataTypes(): Record<string, { type: string; label: string }>;
