// Types for spec/catalog/schema.js (plans/43).
import type { Identity, Resolved, TypeRef } from "./index.d.ts";

export interface Options {
  /** Whether the product draws a media type and subtype as the type today; what to write is the first form it draws. */
  drawable?: (mediaType: string, subtype: string | null) => boolean;
}

export interface FoundType {
  /** The class, prefixed (`schema:Recipe`, `artifact:Palette`); null for a media type the vocabulary has not placed. */
  class: string | null;
  /** The class's bare name, or the media type when there is no class. */
  name: string;
  /** What to write for a thing of the type now. */
  write: { media_type: string; subtype: string | null } | null;
  /** Media types things of the type are stored as; `application/ld+json` for JSON-LD types. */
  media_types: string[];
  /** Media types still read but no longer written. */
  former_media_types: string[];
}

export interface PropertySchema {
  name: string;
  id: string | null;
  label: string;
  comment: string;
  /** The classes or data types a value may be, without the schema: prefix. */
  range: string[];
  /** For a property whose values are an enumeration, the members' names. */
  members: string[];
  source: "schema.org" | "artifact";
  url: string | null;
  required: boolean;
  recommended: boolean;
  ordered: boolean;
}

export interface TypeSchema {
  class: string | null;
  name: string;
  label: string;
  comment: string;
  source: "schema.org" | "artifact" | null;
  schema_url: string | null;
  write: FoundType["write"];
  media_types: string[];
  former_media_types: string[];
  /** The class and its ancestors, nearest first, bare names. */
  chain: string[];
  identity: Identity[];
  card: string[];
  /** Whether the type has an Artifact shape a body is checked against. */
  shaped: boolean;
  properties: PropertySchema[];
  json_schema: Record<string, unknown> | null;
  example: unknown;
  context: string | null;
  /** Anything an agent should know before writing: a type mid-move to JSON-LD says what to write until it lands. */
  note: string | null;
}

export interface Problem {
  /** JSON Pointer into the body; empty for the body itself. */
  path: string;
  expected: string;
  found: string;
  type: string;
  schema_url: string | null;
  message: string;
}

export interface CatalogTypeSummary extends Resolved {
  class: string | null;
  schema_url: string | null;
  write: FoundType["write"];
  media_types: string[];
  former_media_types: string[];
  shape: string | null;
}

export const JSON_SCHEMA_DIALECT: string;
export function findType(name: string, options?: Options): FoundType | null;
export function typeSchema(name: string, options?: Options): TypeSchema | null;
export function shapeLine(name: string): string | null;
export function checkBody(name: string, body: unknown): Problem[];
export function catalogTypes(options?: Options): CatalogTypeSummary[];
export function validateAgainstVocabulary(): string[];
export type { TypeRef };
