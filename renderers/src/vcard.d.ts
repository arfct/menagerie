/** The JSON-LD context an Artifact body names. */
export const CONTEXT: "https://types.artifact.com/context.jsonld";
/** The content lines of a vCard, with folded continuations joined. */
export function unfold(text: string): string[];
/** One content line as its name, its parameters, and its raw value. */
export function parseProperty(line: string): { name: string; params: Record<string, string[]>; value: string } | null;
interface Typed {
  value: string;
  types: string[];
}
export interface ParsedVCard {
  version: string | null;
  fn: string | null;
  n: { family: string; given: string; additional: string; prefix: string; suffix: string } | null;
  org: string | null;
  title: string | null;
  tels: Typed[];
  emails: Typed[];
  urls: Typed[];
  adrs: { pobox: string; ext: string; street: string; locality: string; region: string; postal: string; country: string; types: string[]; label: string | null }[];
  photo: string | null;
  note: string | null;
}
/** The first vCard in a text, or null. */
export function parseVCard(text: string): ParsedVCard | null;
/** An ADR as a schema.org PostalAddress, or its label, or null. */
export function postalAddress(a: ParsedVCard["adrs"][number]): Record<string, unknown> | string | null;
/** A vCard as an Artifact Contact body, or null when it holds no named card. */
export function contactFromVCard(text: string): Record<string, unknown> | null;
